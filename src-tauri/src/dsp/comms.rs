//! Tactical VHF Walkie-Talkie & Broadcast Transceiver (`radio`).
//!
//! Combines:
//!   - 4th-order band-limiting (`lowCut` .. `highCut`),
//!   - 1650 Hz handheld transceiver speaker resonance,
//!   - fast FET voice compander + ADAA asymmetric clipping + DC blocker,
//!   - band-limited RF static (`static`), and
//!   - an automatic push-to-talk **55 ms VHF squelch tail ("kshht!")**
//!     triggered whenever speech drops below the squelch gate (`squelch > 0`).

use super::biquad::{Biquad, FilterKind};
use super::smoothing::{EnvelopeFollower, LevelMatch};
use super::Processor;
use crate::types::ProcessorKind;

pub struct RadioComms {
    sample_rate: f32,
    low_cut: f32,
    high_cut: f32,
    drive: f32,
    static_level: f32,
    squelch: f32,
    mix: f32,

    hp_a: Biquad,
    hp_b: Biquad,
    lp_a: Biquad,
    lp_b: Biquad,
    res: Biquad,
    cab: Biquad,
    noise_bp: Biquad,

    comp_env: EnvelopeFollower,
    gate_env: EnvelopeFollower,
    gate_open: bool,
    hold_samples: usize,
    tail_samples: usize,
    tail_total: usize,

    dc_x1: f32,
    dc_y1: f32,
    rng: u32,
    level: LevelMatch,
}

impl RadioComms {
    pub fn new() -> Self {
        Self {
            sample_rate: 48000.0,
            low_cut: 420.0,
            high_cut: 2900.0,
            drive: 0.55,
            static_level: 0.15,
            squelch: 0.65,
            mix: 1.0,
            hp_a: Biquad::bypass(),
            hp_b: Biquad::bypass(),
            lp_a: Biquad::bypass(),
            lp_b: Biquad::bypass(),
            res: Biquad::bypass(),
            cab: Biquad::bypass(),
            noise_bp: Biquad::bypass(),
            comp_env: EnvelopeFollower::new(48000.0, 2.0, 65.0),
            gate_env: EnvelopeFollower::new(48000.0, 2.0, 45.0),
            gate_open: false,
            hold_samples: 0,
            tail_samples: 0,
            tail_total: 2640,
            dc_x1: 0.0,
            dc_y1: 0.0,
            rng: 0xA341_316C,
            level: LevelMatch::new(48_000.0, 24.0),
        }
    }

    fn redesign(&mut self) {
        let sr = self.sample_rate;
        let lo = self.low_cut.clamp(80.0, sr * 0.4);
        let hi = self.high_cut.clamp(lo + 100.0, sr * 0.45);
        let hp = Biquad::design(FilterKind::Highpass, sr, lo, 0.707, 0.0);
        let lp = Biquad::design(FilterKind::Lowpass, sr, hi, 0.707, 0.0);
        self.hp_a = hp;
        self.hp_b = hp;
        self.lp_a = lp;
        self.lp_b = lp;
        let mid = (lo * hi).sqrt().clamp(600.0, 2400.0);
        self.res = Biquad::design(FilterKind::Peaking, sr, mid.max(1500.0), 1.6, 4.5);
        self.cab = Biquad::design(FilterKind::Lowpass, sr, (hi * 1.15).min(sr * 0.45), 0.707, 0.0);
        self.noise_bp = Biquad::design(FilterKind::Bandpass, sr, 1800.0, 0.9, 0.0);
        self.tail_total = (0.055 * sr) as usize;
    }

    #[inline]
    fn next_white(&mut self) -> f32 {
        let mut x = self.rng;
        x ^= x << 13;
        x ^= x >> 17;
        x ^= x << 5;
        self.rng = x;
        ((x >> 8) as f32 / 8_388_608.0) - 1.0
    }
}

impl Default for RadioComms {
    fn default() -> Self {
        Self::new()
    }
}

impl Processor for RadioComms {
    fn prepare(&mut self, sample_rate: f32, _max_block: usize) {
        self.sample_rate = sample_rate.max(1.0);
        self.comp_env.set_times(self.sample_rate, 2.0, 65.0);
        self.gate_env.set_times(self.sample_rate, 2.0, 45.0);
        self.level = LevelMatch::new(self.sample_rate, 24.0);
        self.redesign();
        self.reset();
    }

    fn process(&mut self, buf: &mut [f32]) {
        let g = 1.0 + self.drive * 6.0;
        let inv_norm = 1.0 / g.tanh().max(1e-4);
        // squelch 0..1 -> threshold from off to -34 dB
        let use_squelch = self.squelch > 0.02;
        let thresh_lin = 10f32.powf((-64.0 + self.squelch * 30.0) / 20.0);
        // Long enough to stay open between words, so the static does not chatter.
        let hold_len = (0.3 * self.sample_rate) as usize;

        for sample in buf.iter_mut() {
            let dry = *sample;
            let gate_level = self.gate_env.next(dry.abs());

            let active = if !use_squelch {
                true
            } else if gate_level >= thresh_lin {
                self.hold_samples = hold_len;
                self.gate_open = true;
                true
            } else if self.hold_samples > 0 {
                self.hold_samples -= 1;
                true
            } else {
                if self.gate_open {
                    self.gate_open = false;
                    self.tail_samples = self.tail_total;
                }
                false
            };

            let raw_white = self.next_white();
            let white = self.noise_bp.process_sample(raw_white);
            let mut tx = 0.0f32;

            if active {
                // Fast FET compander levels incoming voice before RF limiter/clipper
                let env = self.comp_env.next(dry.abs()).max(0.015);
                let comp = (0.18 / env).clamp(0.4, 4.5);
                let mut y = dry * comp;
                y = self.hp_a.process_sample(y);
                y = self.hp_b.process_sample(y);
                y = self.lp_a.process_sample(y);
                y = self.lp_b.process_sample(y);
                y = self.res.process_sample(y);

                // Asymmetric FET clip + DC block
                let asym = if y >= 0.0 {
                    (y * g).tanh() * inv_norm
                } else {
                    (y * g * 1.25).tanh() * inv_norm * 0.92
                };
                let dc_free = asym - self.dc_x1 + 0.996 * self.dc_y1;
                self.dc_x1 = asym;
                self.dc_y1 = dc_free;
                let voice = self.level.process(dry, self.cab.process_sample(dc_free));
                // Static sits under the voice instead of being boosted with it.
                tx = voice + white * self.static_level * 0.07;
            } else if self.tail_samples > 0 {
                // Authentic 55 ms VHF squelch-break burst ("kshht!")
                let env_t = self.tail_samples as f32 / self.tail_total.max(1) as f32;
                // Swell in over 4 ms: a burst from nothing would click.
                let played = (self.tail_total - self.tail_samples) as f32;
                let rise = (played / (0.004 * self.sample_rate)).min(1.0);
                tx = white * (0.12 * self.squelch * env_t * rise);
                self.tail_samples -= 1;
            }

            *sample = dry * (1.0 - self.mix) + tx * self.mix;
        }
    }

    fn reset(&mut self) {
        self.hp_a.reset();
        self.hp_b.reset();
        self.lp_a.reset();
        self.lp_b.reset();
        self.res.reset();
        self.cab.reset();
        self.noise_bp.reset();
        self.comp_env.reset();
        self.gate_env.reset();
        self.gate_open = false;
        self.hold_samples = 0;
        self.tail_samples = 0;
        self.dc_x1 = 0.0;
        self.dc_y1 = 0.0;
        self.level.reset();
    }

    fn set_param(&mut self, id: &str, value: f32) {
        match id {
            "lowCut" => {
                self.low_cut = value;
                self.redesign();
            }
            "highCut" => {
                self.high_cut = value;
                self.redesign();
            }
            "drive" => self.drive = value.clamp(0.0, 1.0),
            "static" => self.static_level = value.clamp(0.0, 1.0),
            "squelch" => self.squelch = value.clamp(0.0, 1.0),
            "mix" => self.mix = value.clamp(0.0, 1.0),
            _ => {}
        }
    }

    fn kind(&self) -> ProcessorKind {
        ProcessorKind::Radio
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::f32::consts::PI;

    #[test]
    fn radio_squelch_triggers_tail_after_speech() {
        let mut r = RadioComms::new();
        r.prepare(48000.0, 512);
        r.set_param("squelch", 0.7);
        r.set_param("static", 0.2);

        let mut phase = 0.0f32;
        let mut speech: Vec<f32> = (0..4096)
            .map(|_| {
                let s = (phase * 2.0 * PI).sin() * 0.4;
                phase = (phase + 1000.0 / 48000.0).fract();
                s
            })
            .collect();
        r.process(&mut speech);
        assert!(speech.iter().all(|v| v.is_finite()));

        // Followed by a second of silence: hold (0.3 s) expires and squelch tail emits finite noise, then settles to 0.
        let mut silence = vec![0.0f32; 48_000];
        r.process(&mut silence);
        assert!(silence.iter().all(|v| v.is_finite()));
        assert!(silence.iter().any(|v| v.abs() > 1e-4));
        assert!(silence[silence.len() - 1].abs() < 1e-6);
    }
}
