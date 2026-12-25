//! Jon Dattorro Figure-of-8 Modulated Plate / Hall FDN Reverb + Shimmer.
//!
//! Topology (1997 AES paper, "Effect Design Part 1"):
//!   1. Pre-allocated 550 ms pre-delay ring + 4 size-scaled early reflections.
//!   2. Input 95 Hz rumble HPF + bandwidth LPF (prevents sibilant tank splash).
//!   3. 4 series prime-length input allpass diffusers (`142, 107, 379, 277`).
//!   4. Cross-coupled Figure-of-8 tank (Tank A & Tank B) with quadrature
//!      LFO-modulated allpass diffusers (`±12` samples @ 0.67 / 0.53 Hz),
//!      size-scaled main delay lines, HF damping LPFs, tank DC blockers,
//!      denormal prevention, and physical RT60 feedback scaling.
//!   5. Optional two-tap Hann octave-up shimmer feedback (`shimmer` 0..1).

use super::biquad::{Biquad, FilterKind};
use super::smoothing::{blend_gains, EnvelopeFollower, SmoothedParam};
use super::Processor;
use crate::types::ProcessorKind;
use std::f32::consts::PI;

const DATTORRO_SR: f32 = 29761.0;

#[derive(Clone)]
struct DelayLine {
    buf: Vec<f32>,
    write: usize,
    read_samples: usize,
}

impl DelayLine {
    fn new(max_len: usize) -> Self {
        let len = max_len.max(4);
        Self {
            buf: vec![0.0; len],
            write: 0,
            read_samples: len - 1,
        }
    }

    fn set_delay(&mut self, samples: usize) {
        self.read_samples = samples.clamp(1, self.buf.len().saturating_sub(1).max(1));
    }

    #[inline]
    fn push_read(&mut self, x: f32) -> f32 {
        let len = self.buf.len();
        self.buf[self.write] = x + 1e-20;
        let r = (self.write + len - self.read_samples) % len;
        let out = self.buf[r];
        self.write = (self.write + 1) % len;
        out
    }

    #[inline]
    fn tap(&self, samples: usize) -> f32 {
        let len = self.buf.len();
        let d = samples.clamp(1, len.saturating_sub(1).max(1));
        let r = (self.write + len - d) % len;
        self.buf[r]
    }

    fn reset(&mut self) {
        self.buf.fill(0.0);
        self.write = 0;
    }
}

#[derive(Clone)]
struct FixedAllpass {
    buf: Vec<f32>,
    write: usize,
    gain: f32,
}

impl FixedAllpass {
    fn new(len: usize, gain: f32) -> Self {
        Self {
            buf: vec![0.0; len.max(2)],
            write: 0,
            gain,
        }
    }

    #[inline]
    fn process(&mut self, x: f32) -> f32 {
        let len = self.buf.len();
        let delayed = self.buf[self.write];
        let v = x - delayed * self.gain + 1e-20;
        self.buf[self.write] = v;
        self.write = (self.write + 1) % len;
        delayed + v * self.gain
    }

    fn reset(&mut self) {
        self.buf.fill(0.0);
        self.write = 0;
    }
}

#[derive(Clone)]
struct ModAllpass {
    buf: Vec<f32>,
    write: usize,
    base_delay: f32,
    gain: f32,
}

impl ModAllpass {
    fn new(base_samples: usize, max_excursion: usize, gain: f32) -> Self {
        let len = (base_samples + max_excursion * 2 + 8).max(16);
        Self {
            buf: vec![0.0; len],
            write: 0,
            base_delay: base_samples.max(4) as f32,
            gain,
        }
    }

    #[inline]
    fn process(&mut self, x: f32, mod_offset: f32) -> f32 {
        let len = self.buf.len();
        let d = (self.base_delay + mod_offset).clamp(1.0, (len - 2) as f32);
        let pos = (self.write as f32 - d).rem_euclid(len as f32);
        let i0 = pos as usize % len;
        let i1 = (i0 + 1) % len;
        let frac = pos - pos.floor();
        let delayed = self.buf[i0] * (1.0 - frac) + self.buf[i1] * frac;

        let v = x - delayed * self.gain + 1e-20;
        self.buf[self.write] = v;
        self.write = (self.write + 1) % len;
        delayed + v * self.gain
    }

    fn reset(&mut self) {
        self.buf.fill(0.0);
        self.write = 0;
    }
}

/// Lightweight two-tap octave-up pitch shifter used inside the shimmer loop.
struct ShimmerOctave {
    buf: Vec<f32>,
    hann: Vec<f32>,
    write: usize,
    phase: f32,
    window_len: usize,
    lp_state: f32,
    lp_coeff: f32,
}

impl ShimmerOctave {
    fn new() -> Self {
        Self {
            buf: Vec::new(),
            hann: Vec::new(),
            write: 0,
            phase: 0.0,
            window_len: 0,
            lp_state: 0.0,
            lp_coeff: 0.5,
        }
    }

    fn prepare(&mut self, sample_rate: f32) {
        let win = ((0.035 * sample_rate) as usize).max(64);
        self.window_len = win;
        self.buf = vec![0.0; win * 3];
        self.hann = (0..win)
            .map(|i| 0.5 - 0.5 * (2.0 * PI * i as f32 / win as f32).cos())
            .collect();
        self.write = 0;
        self.phase = 0.0;
        self.lp_state = 0.0;
        self.lp_coeff = (-2.0 * PI * 6500.0 / sample_rate.max(1.0)).exp();
    }

    #[inline]
    fn read(&self, delay: f32) -> f32 {
        let len = self.buf.len();
        let pos = (self.write as f32 - delay).rem_euclid(len as f32);
        let i0 = pos as usize % len;
        let i1 = (i0 + 1) % len;
        let frac = pos - pos.floor();
        self.buf[i0] * (1.0 - frac) + self.buf[i1] * frac
    }

    #[inline]
    fn process_sample(&mut self, x: f32) -> f32 {
        if self.buf.is_empty() || self.window_len == 0 {
            return 0.0;
        }
        self.buf[self.write] = x;
        self.write = (self.write + 1) % self.buf.len();

        let l = self.window_len as f32;
        let p0 = self.phase.rem_euclid(1.0);
        let p1 = (self.phase + 0.5).rem_euclid(1.0);
        let g0 = self.hann[(p0 * l) as usize % self.window_len];
        let y = self.read(p0 * l) * g0 + self.read(p1 * l) * (1.0 - g0);
        // Octave up: ratio = 2.0 -> phase -= 1.0 / L
        self.phase -= 1.0 / l;
        if self.phase < 0.0 {
            self.phase += 1.0;
        }

        self.lp_state = y * (1.0 - self.lp_coeff) + self.lp_state * self.lp_coeff;
        self.lp_state
    }

    fn reset(&mut self) {
        self.buf.fill(0.0);
        self.write = 0;
        self.phase = 0.0;
        self.lp_state = 0.0;
    }
}

pub struct Reverb {
    sample_rate: f32,
    size: f32,
    decay_s: f32,
    damping: f32,
    predelay_ms: f32,
    shimmer: f32,
    er: f32,
    duck: f32,
    mix: f32,

    predelay: Vec<f32>,
    predelay_index: usize,
    predelay_samples: usize,
    duck_env: EnvelopeFollower,
    duck_gain: SmoothedParam,

    in_hp: Biquad,
    in_lp_state: f32,
    in_lp_coeff: f32,
    in_ap: [FixedAllpass; 4],

    // Figure-of-8 tank A & B
    mod_ap_a: ModAllpass,
    mod_ap_b: ModAllpass,
    delay_a1: DelayLine,
    delay_a2: DelayLine,
    delay_b1: DelayLine,
    delay_b2: DelayLine,
    decay_ap_a: FixedAllpass,
    decay_ap_b: FixedAllpass,
    damp_a: f32,
    damp_b: f32,
    damp_coeff: f32,
    decay_gain: f32,
    tank_a_out: f32,
    tank_b_out: f32,
    dc_a_x: f32,
    dc_a_y: f32,
    dc_b_x: f32,
    dc_b_y: f32,

    lfo_a: f32,
    lfo_b: f32,
    shimmer_oct: ShimmerOctave,
    shimmer_fb: f32,
}

impl Reverb {
    pub fn new() -> Self {
        Self {
            sample_rate: 48000.0,
            size: 0.5,
            decay_s: 2.0,
            damping: 0.4,
            predelay_ms: 20.0,
            shimmer: 0.0,
            er: 0.35,
            duck: 0.0,
            mix: 0.3,

            predelay: Vec::new(),
            predelay_index: 0,
            predelay_samples: 1,
            duck_env: EnvelopeFollower::new(48000.0, 8.0, 220.0),
            duck_gain: SmoothedParam::new(48000.0, 10.0, 1.0),

            in_hp: Biquad::bypass(),
            in_lp_state: 0.0,
            in_lp_coeff: 0.3,
            in_ap: [
                FixedAllpass::new(16, 0.75),
                FixedAllpass::new(16, 0.75),
                FixedAllpass::new(16, 0.625),
                FixedAllpass::new(16, 0.625),
            ],

            mod_ap_a: ModAllpass::new(32, 16, 0.7),
            mod_ap_b: ModAllpass::new(32, 16, 0.7),
            delay_a1: DelayLine::new(64),
            delay_a2: DelayLine::new(64),
            delay_b1: DelayLine::new(64),
            delay_b2: DelayLine::new(64),
            decay_ap_a: FixedAllpass::new(32, 0.5),
            decay_ap_b: FixedAllpass::new(32, 0.5),
            damp_a: 0.0,
            damp_b: 0.0,
            damp_coeff: 0.4,
            decay_gain: 0.5,
            tank_a_out: 0.0,
            tank_b_out: 0.0,
            dc_a_x: 0.0,
            dc_a_y: 0.0,
            dc_b_x: 0.0,
            dc_b_y: 0.0,
            lfo_a: 0.0,
            lfo_b: 0.25,
            shimmer_oct: ShimmerOctave::new(),
            shimmer_fb: 0.0,
        }
    }

    #[inline]
    fn scale_len(&self, dattorro_samples: usize) -> usize {
        ((dattorro_samples as f32 * self.sample_rate / DATTORRO_SR).round() as usize).max(2)
    }

    fn update_predelay_samples(&mut self) {
        if self.predelay.is_empty() {
            self.predelay_samples = 1;
            return;
        }
        let s = ((self.predelay_ms / 1000.0) * self.sample_rate).round() as usize;
        self.predelay_samples = s.clamp(1, self.predelay.len().saturating_sub(1).max(1));
    }

    fn apply_params(&mut self) {
        let size_scale = 0.45 + 0.70 * self.size.clamp(0.0, 1.0);
        let a1 = ((4453.0 * size_scale) * self.sample_rate / DATTORRO_SR).round() as usize;
        let a2 = ((3720.0 * size_scale) * self.sample_rate / DATTORRO_SR).round() as usize;
        let b1 = ((4217.0 * size_scale) * self.sample_rate / DATTORRO_SR).round() as usize;
        let b2 = ((3163.0 * size_scale) * self.sample_rate / DATTORRO_SR).round() as usize;
        self.delay_a1.set_delay(a1);
        self.delay_a2.set_delay(a2);
        self.delay_b1.set_delay(b1);
        self.delay_b2.set_delay(b2);

        // Physical RT60 gain: 10^(-3 * loop_sec / decay_s)
        let avg_loop_samples = (a1 + a2 + b1 + b2) as f32 * 0.5
            + (self.decay_ap_a.buf.len() + self.decay_ap_b.buf.len()) as f32 * 0.5;
        let loop_sec = avg_loop_samples / self.sample_rate.max(1.0);
        self.decay_gain = 10f32.powf(-3.0 * loop_sec / self.decay_s.max(0.08)).clamp(0.05, 0.93);

        let d = self.damping.clamp(0.0, 1.0);
        // Tank HF damping + input bandwidth LPF
        let tank_fc = (2200.0 + (1.0 - d) * 10500.0).min(self.sample_rate * 0.45);
        self.damp_coeff = (-2.0 * PI * tank_fc / self.sample_rate.max(1.0)).exp();
        let bw_fc = (5500.0 + (1.0 - d) * 8500.0).min(self.sample_rate * 0.45);
        self.in_lp_coeff = (-2.0 * PI * bw_fc / self.sample_rate.max(1.0)).exp();
    }
}

impl Default for Reverb {
    fn default() -> Self {
        Self::new()
    }
}

impl Processor for Reverb {
    fn prepare(&mut self, sample_rate: f32, _max_block: usize) {
        self.sample_rate = sample_rate.max(1.0);
        let max_pre = ((0.65 * self.sample_rate) as usize).max(2);
        self.predelay = vec![0.0; max_pre];
        self.predelay_index = 0;
        self.update_predelay_samples();
        self.duck_env.set_times(self.sample_rate, 8.0, 220.0);
        self.duck_gain.set_time(self.sample_rate, 10.0);

        // 175 Hz wet HPF keeps chamber reflections & hall tail articulate and chest-free
        self.in_hp = Biquad::design(FilterKind::Highpass, self.sample_rate, 175.0, 0.707, 0.0);
        self.in_ap = [
            FixedAllpass::new(self.scale_len(142), 0.75),
            FixedAllpass::new(self.scale_len(107), 0.75),
            FixedAllpass::new(self.scale_len(379), 0.625),
            FixedAllpass::new(self.scale_len(277), 0.625),
        ];

        let exc = self.scale_len(14);
        self.mod_ap_a = ModAllpass::new(self.scale_len(672), exc, 0.7);
        self.mod_ap_b = ModAllpass::new(self.scale_len(908), exc, 0.7);

        self.delay_a1 = DelayLine::new(self.scale_len(5400));
        self.delay_a2 = DelayLine::new(self.scale_len(4600));
        self.delay_b1 = DelayLine::new(self.scale_len(5200));
        self.delay_b2 = DelayLine::new(self.scale_len(4000));
        self.decay_ap_a = FixedAllpass::new(self.scale_len(1800), 0.5);
        self.decay_ap_b = FixedAllpass::new(self.scale_len(2656), 0.5);

        self.shimmer_oct.prepare(self.sample_rate);
        self.reset();
        self.apply_params();
    }

    fn process(&mut self, buf: &mut [f32]) {
        if self.predelay.is_empty() {
            return;
        }
        let pre_len = self.predelay.len();
        let size_scale = 0.5 + self.size * 0.9;
        let er_taps = [
            ((0.007 * size_scale * self.sample_rate) as usize).min(pre_len - 1),
            ((0.013 * size_scale * self.sample_rate) as usize).min(pre_len - 1),
            ((0.021 * size_scale * self.sample_rate) as usize).min(pre_len - 1),
            ((0.033 * size_scale * self.sample_rate) as usize).min(pre_len - 1),
            ((0.051 * size_scale * self.sample_rate) as usize).min(pre_len - 1),
            ((0.074 * size_scale * self.sample_rate) as usize).min(pre_len - 1),
        ];
        let er_gains = [0.36f32, 0.25, 0.18, 0.12, 0.08, 0.05];

        let tap_a1 = self.scale_len((266.0 * (0.45 + 0.7 * self.size)) as usize);
        let tap_a2 = self.scale_len((2974.0 * (0.45 + 0.7 * self.size)) as usize);
        let tap_b1 = self.scale_len((353.0 * (0.45 + 0.7 * self.size)) as usize);
        let tap_b2 = self.scale_len((2111.0 * (0.45 + 0.7 * self.size)) as usize);

        let exc = (12.0 * self.sample_rate / DATTORRO_SR).max(1.0);
        let inc_a = 0.67 / self.sample_rate;
        let inc_b = 0.53 / self.sample_rate;
        let use_shimmer = self.shimmer > 1e-4;

        let (dry_gain, wet_gain) = blend_gains(self.mix);
        for x in buf.iter_mut() {
            let dry = *x;

            // Pre-delay + early reflections
            self.predelay[self.predelay_index] = dry;
            let pre_idx = (self.predelay_index + pre_len - self.predelay_samples) % pre_len;
            let pre_raw = self.predelay[pre_idx];

            let mut early = 0.0f32;
            for i in 0..er_taps.len() {
                let d = (self.predelay_samples + er_taps[i]).min(pre_len - 1);
                let idx = (self.predelay_index + pre_len - d) % pre_len;
                early += self.predelay[idx] * er_gains[i];
            }
            self.predelay_index = (self.predelay_index + 1) % pre_len;

            // Input conditioning + 4-stage series allpass diffusion
            let hp = self.in_hp.process_sample(pre_raw + self.shimmer_fb);
            self.in_lp_state =
                hp * (1.0 - self.in_lp_coeff) + self.in_lp_state * self.in_lp_coeff;
            let mut diffused = self.in_lp_state;
        for ap in &mut self.in_ap {
                diffused = ap.process(diffused);
            }

            // Quadrature LFO modulation inside the Figure-of-8 tank
            let mod_a = (self.lfo_a * 2.0 * PI).sin() * exc;
            let mod_b = (self.lfo_b * 2.0 * PI).cos() * exc;
            self.lfo_a = (self.lfo_a + inc_a).fract();
            self.lfo_b = (self.lfo_b + inc_b).fract();

            // Tank A
            let in_a = diffused + self.tank_b_out * self.decay_gain;
            let a_mod = self.mod_ap_a.process(in_a, mod_a);
            let a_d1 = self.delay_a1.push_read(a_mod);
            self.damp_a = a_d1 * (1.0 - self.damp_coeff) + self.damp_a * self.damp_coeff;
            let a_ap = self.decay_ap_a.process(self.damp_a * self.decay_gain);
            let a_d2 = self.delay_a2.push_read(a_ap);
            let dc_a = a_d2 - self.dc_a_x + 0.997 * self.dc_a_y;
            self.dc_a_x = a_d2;
            self.dc_a_y = dc_a;
            self.tank_a_out = dc_a;

            // Tank B
            let in_b = diffused + self.tank_a_out * self.decay_gain;
            let b_mod = self.mod_ap_b.process(in_b, mod_b);
            let b_d1 = self.delay_b1.push_read(b_mod);
            self.damp_b = b_d1 * (1.0 - self.damp_coeff) + self.damp_b * self.damp_coeff;
            let b_ap = self.decay_ap_b.process(self.damp_b * self.decay_gain);
            let b_d2 = self.delay_b2.push_read(b_ap);
            let dc_b = b_d2 - self.dc_b_x + 0.997 * self.dc_b_y;
            self.dc_b_x = b_d2;
            self.dc_b_y = dc_b;
            self.tank_b_out = dc_b;

            // Multi-tap tank summation
            let tank_sum = (self.delay_a1.tap(tap_a1)
                + self.delay_a1.tap(tap_a2)
                + self.delay_b1.tap(tap_b1)
                + self.delay_b1.tap(tap_b2)
                - self.delay_a2.tap(tap_a1) * 0.5
                - self.delay_b2.tap(tap_b1) * 0.5)
                * 0.32;

            if use_shimmer {
                let oct = self.shimmer_oct.process_sample(tank_sum);
                self.shimmer_fb = (oct * self.shimmer * 0.42).tanh();
            } else {
                self.shimmer_fb = 0.0;
            }

            // Speech-keyed wet ducking: keep upfront voice authoritative, let hall bloom in pauses
            let dry_env = self.duck_env.next(dry.abs());
            let target_duck = if self.duck > 1e-4 {
                (1.0 / (1.0 + dry_env * 8.0 * self.duck)).clamp(0.22, 1.0)
            } else {
                1.0
            };
            self.duck_gain.set_target(target_duck);
            let duck_mult = self.duck_gain.next();

            let wet = (tank_sum * 0.85 + early * (0.18 + self.er * 0.62)) * duck_mult;
            *x = dry * dry_gain + wet * wet_gain;
        }
    }

    fn reset(&mut self) {
        self.predelay.fill(0.0);
        self.duck_env.reset();
        self.duck_gain.snap(1.0);
        self.in_hp.reset();
        self.in_lp_state = 0.0;
        for ap in &mut self.in_ap {
            ap.reset();
        }
        self.mod_ap_a.reset();
        self.mod_ap_b.reset();
        self.delay_a1.reset();
        self.delay_a2.reset();
        self.delay_b1.reset();
        self.delay_b2.reset();
        self.decay_ap_a.reset();
        self.decay_ap_b.reset();
        self.damp_a = 0.0;
        self.damp_b = 0.0;
        self.tank_a_out = 0.0;
        self.tank_b_out = 0.0;
        self.dc_a_x = 0.0;
        self.dc_a_y = 0.0;
        self.dc_b_x = 0.0;
        self.dc_b_y = 0.0;
        self.lfo_a = 0.0;
        self.lfo_b = 0.25;
        self.shimmer_oct.reset();
        self.shimmer_fb = 0.0;
    }

    fn set_param(&mut self, id: &str, value: f32) {
        match id {
            "size" => self.size = value.clamp(0.0, 1.0),
            "decay" => self.decay_s = value.clamp(0.05, 12.0),
            "damping" => self.damping = value.clamp(0.0, 1.0),
            "predelay" | "predelayMs" => {
                self.predelay_ms = value.clamp(0.0, 500.0);
                self.update_predelay_samples();
            }
            "shimmer" => self.shimmer = value.clamp(0.0, 1.0),
            "er" => self.er = value.clamp(0.0, 1.0),
            "duck" => self.duck = value.clamp(0.0, 1.0),
            "mix" => self.mix = value.clamp(0.0, 1.0),
            _ => return,
        }
        self.apply_params();
    }

    fn kind(&self) -> ProcessorKind {
        ProcessorKind::Reverb
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reverb_tail_decays() {
        let mut r = Reverb::new();
        r.prepare(48000.0, 512);
        r.set_param("decay", 2.0);
        r.set_param("mix", 1.0);
        r.set_param("predelay", 0.0);
        // impulse
        let mut buf = vec![0.0f32; 48000];
        buf[0] = 1.0;
        r.process(&mut buf);
        let early: f32 = buf[2000..6000].iter().map(|v| v.abs()).sum();
        let late: f32 = buf[38000..42000].iter().map(|v| v.abs()).sum();
        assert!(early > 0.0, "no onset energy");
        assert!(early > late, "early {early} late {late}");
        assert!(buf.iter().all(|v| v.is_finite()));
    }

    #[test]
    fn reverb_shimmer_produces_bounded_tail() {
        let mut r = Reverb::new();
        r.prepare(48000.0, 512);
        r.set_param("decay", 4.0);
        r.set_param("shimmer", 0.65);
        r.set_param("mix", 1.0);
        let mut buf = vec![0.0f32; 48000];
        buf[0] = 0.8;
        r.process(&mut buf);
        assert!(buf.iter().all(|v| v.is_finite() && v.abs() <= 2.0));
        assert!(buf[12000..24000].iter().any(|v| v.abs() > 1e-4));
    }

    #[test]
    fn reverb_ducking_reduces_wet_under_speech() {
        let speech: Vec<f32> = (0..16000)
            .map(|i| 0.5 * (2.0 * PI * 220.0 * i as f32 / 48000.0).sin())
            .collect();

        let mut dry_verb = Reverb::new();
        dry_verb.prepare(48000.0, 512);
        dry_verb.set_param("mix", 1.0);
        dry_verb.set_param("duck", 0.0);
        let mut out_unducked = speech.clone();
        dry_verb.process(&mut out_unducked);

        let mut ducked_verb = Reverb::new();
        ducked_verb.prepare(48000.0, 512);
        ducked_verb.set_param("mix", 1.0);
        ducked_verb.set_param("duck", 0.85);
        let mut out_ducked = speech;
        ducked_verb.process(&mut out_ducked);

        let rms_unducked =
            (out_unducked[8000..].iter().map(|v| v * v).sum::<f32>() / 8000.0).sqrt();
        let rms_ducked = (out_ducked[8000..].iter().map(|v| v * v).sum::<f32>() / 8000.0).sqrt();
        assert!(
            rms_ducked < rms_unducked * 0.55,
            "expected ducking to attenuate wet tail during speech: unducked={rms_unducked} ducked={rms_ducked}"
        );
    }
}
