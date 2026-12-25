//! Channel vocoder: robot voices and whispering.
//!
//! The voice is split into 28 logarithmic bands (`110 Hz .. 10 kHz`). Their
//! loudness shapes the same bands of a synthetic carrier, so the carrier
//! "speaks" the words.
//!
//! - A saw/chord carrier gives a robot or android voice. `track` follows the
//!   pitch of the speaker and `quantize` snaps it to semitones.
//! - `noise = 1.0` replaces the carrier by breath noise: a true whisper that
//!   contains no trace of the original pitch.
//!
//! Sibilants pass through directly, which keeps the words understandable.

use super::biquad::{Biquad, FilterKind};
use super::pitch_track::PitchTracker;
use super::smoothing::{time_coeff, EnvelopeFollower, LevelMatch};
use super::whisper::Whisper;
use super::Processor;
use crate::types::ProcessorKind;

const BANDS: usize = 28;
const MIN_HZ: f32 = 110.0;
const MAX_HZ: f32 = 10_000.0;
const Q: f32 = 5.0;

#[inline]
fn poly_blep(t: f32, dt: f32) -> f32 {
    if dt <= 0.0 {
        return 0.0;
    }
    if t < dt {
        let x = t / dt;
        x + x - x * x - 1.0
    } else if t > 1.0 - dt {
        let x = (t - 1.0) / dt;
        x * x + x + x + 1.0
    } else {
        0.0
    }
}

#[inline]
fn poly_saw(phase: f32, inc: f32) -> f32 {
    (2.0 * phase - 1.0) - poly_blep(phase, inc)
}

#[derive(Clone, Copy)]
struct BandPair {
    mod_a: Biquad,
    mod_b: Biquad,
    car_a: Biquad,
    car_b: Biquad,
    env: EnvelopeFollower,
}

impl BandPair {
    fn new(sample_rate: f32, freq: f32, release_ms: f32) -> Self {
        let bp = Biquad::design(FilterKind::Bandpass, sample_rate, freq, Q, 0.0);
        Self {
            mod_a: bp,
            mod_b: bp,
            car_a: bp,
            car_b: bp,
            env: EnvelopeFollower::new(sample_rate, 2.0, release_ms),
        }
    }

    fn retune(&mut self, sample_rate: f32, freq: f32, release_ms: f32) {
        let bp = Biquad::design(FilterKind::Bandpass, sample_rate, freq, Q, 0.0);
        self.mod_a = bp;
        self.mod_b = bp;
        self.car_a = bp;
        self.car_b = bp;
        self.env.set_times(sample_rate, 2.0, release_ms);
    }

    fn reset(&mut self) {
        self.mod_a.reset();
        self.mod_b.reset();
        self.car_a.reset();
        self.car_b.reset();
        self.env.reset();
    }
}

pub struct Vocoder {
    sample_rate: f32,
    bands: Vec<BandPair>,
    band_envs: [f32; BANDS],

    // Parameters
    carrier_hz: f32,
    noise: f32,
    track: f32,
    quantize: f32,
    formant: f32,
    chord: f32,
    release_ms: f32,
    mix: f32,

    // Oscillators (fundamental, detuned unison, fifth, octave)
    phase_main: f32,
    phase_detune: f32,
    phase_fifth: f32,
    phase_sub: f32,

    tracker: PitchTracker,
    tracked_hz: f32,
    level: LevelMatch,
    whisper: Whisper,
    /// The original, delayed like the whisper, for `mix` below 1.
    dry_delay: Vec<f32>,
    dry_pos: usize,
    /// Last carrier sample, for its treble lift.
    prev_synth: f32,
    /// Second smoothing stage: removes the ripple at the speaker's own pitch,
    /// which would otherwise shine through the robot voice.
    smooth_envs: [f32; BANDS],
    smooth_coeff: f32,

    // Unvoiced consonant enhancer
    sib_hp: Biquad,
    sib_env: EnvelopeFollower,
    in_env: EnvelopeFollower,

    // Deterministic xorshift32 noise + pink/air tilt
    rng: u32,
    noise_lp: f32,
}

impl Vocoder {
    pub fn new() -> Self {
        let mut bands = Vec::with_capacity(BANDS);
        for i in 0..BANDS {
            let f = Self::band_freq(i);
            bands.push(BandPair::new(48000.0, f, 28.0));
        }
        Self {
            sample_rate: 48000.0,
            bands,
            band_envs: [0.0; BANDS],
            carrier_hz: 110.0,
            noise: 0.18,
            track: 0.0,
            quantize: 0.0,
            formant: 1.0,
            chord: 0.35,
            release_ms: 28.0,
            mix: 0.95,
            phase_main: 0.0,
            phase_detune: 0.17,
            phase_fifth: 0.33,
            phase_sub: 0.51,
            tracker: PitchTracker::new(),
            tracked_hz: 110.0,
            level: LevelMatch::new(48_000.0, 40.0),
            whisper: Whisper::new(),
            dry_delay: vec![0.0; Whisper::LATENCY],
            dry_pos: 0,
            prev_synth: 0.0,
            smooth_envs: [0.0; BANDS],
            smooth_coeff: 0.01,
            sib_hp: Biquad::bypass(),
            sib_env: EnvelopeFollower::new(48000.0, 1.5, 25.0),
            in_env: EnvelopeFollower::new(48000.0, 2.0, 40.0),
            rng: 0x6D2B_79F5,
            noise_lp: 0.0,
        }
    }

    #[inline]
    fn band_freq(index: usize) -> f32 {
        let t = index as f32 / (BANDS - 1) as f32;
        MIN_HZ * (MAX_HZ / MIN_HZ).powf(t)
    }

    #[inline]
    fn next_white(&mut self) -> f32 {
        let mut x = self.rng;
        x ^= x << 13;
        x ^= x >> 17;
        x ^= x << 5;
        self.rng = x;
        // Scale u32 -> [-1.0, 1.0]
        ((x >> 8) as f32 / 8_388_608.0) - 1.0
    }

    fn setup_filters(&mut self) {
        for (i, b) in self.bands.iter_mut().enumerate() {
            let f = Self::band_freq(i).min(self.sample_rate * 0.45);
            b.retune(self.sample_rate, f, self.release_ms);
        }
        self.tracker.prepare(self.sample_rate);
        self.level = LevelMatch::new(self.sample_rate, 40.0);
        self.smooth_coeff = 1.0 - time_coeff(self.sample_rate, 6.0);
        self.whisper.prepare(self.sample_rate);
        self.sib_hp = Biquad::design(FilterKind::Highpass, self.sample_rate, 5200.0, 0.707, 0.0);
        self.sib_env.set_times(self.sample_rate, 1.5, 25.0);
        self.in_env.set_times(self.sample_rate, 2.0, 40.0);
    }
}

impl Default for Vocoder {
    fn default() -> Self {
        Self::new()
    }
}

impl Processor for Vocoder {
    fn prepare(&mut self, sample_rate: f32, _max_block: usize) {
        self.sample_rate = sample_rate.max(1.0);
        self.setup_filters();
        self.reset();
    }

    fn process(&mut self, buf: &mut [f32]) {
        if self.bands.is_empty() {
            return;
        }
        let sr = self.sample_rate;
        let formant = self.formant.clamp(0.6, 1.5);
        // Shift modulator envelope index continuously across synthesis bands.
        let band_shift = (formant.ln() / (MAX_HZ / MIN_HZ).ln()) * (BANDS - 1) as f32;
        // Close to 1 the oscillators are off completely: a trace of pitch is
        // all it takes to spoil a whisper.
        let osc_level = ((0.95 - self.noise) / 0.95).max(0.0);
        if osc_level <= 0.0 {
            for x in buf.iter_mut() {
                let dry = std::mem::replace(&mut self.dry_delay[self.dry_pos], *x);
                self.dry_pos = (self.dry_pos + 1) % self.dry_delay.len();
                self.tracker.push(*x);
                let breath = self.whisper.process(*x, self.tracker.voiced(), formant);
                let wet = self.level.process(dry, breath).clamp(-1.5, 1.5);
                *x = dry * (1.0 - self.mix) + wet * self.mix;
            }
            return;
        }

        for sample in buf.iter_mut() {
            let dry = *sample;
            let amp = self.in_env.next(dry.abs());

            // 1) Follow the speaker's pitch, holding it through consonants
            self.tracker.push(dry);
            if self.tracker.voiced() {
                self.tracked_hz += (self.tracker.hz() - self.tracked_hz) * 0.002;
            }

            // 2) Determine synthesis carrier frequency (manual -> tracked -> quantised)
            let mut f_target = self.carrier_hz + (self.tracked_hz - self.carrier_hz) * self.track;
            if self.quantize > 0.01 {
                let midi = 69.0 + 12.0 * (f_target.max(40.0) / 440.0).log2();
                let snapped_hz = 440.0 * 2f32.powf((midi.round() - 69.0) / 12.0);
                f_target += (snapped_hz - f_target) * self.quantize;
            }
            f_target = f_target.clamp(45.0, 900.0);

            // 3) Shaped turbulent air noise + PolyBLEP sawtooth/chord carrier
            let white = self.next_white();
            self.noise_lp = self.noise_lp * 0.55 + white * 0.45;
            // Air-tilted noise gives realistic breath/whisper spectrum
            let shaped_noise = (white * 0.65 + self.noise_lp * 0.55) * 0.7;

            let synth = if osc_level > 0.0 {
                let inc_main = f_target / sr;
                let inc_detune = (f_target * 1.006) / sr;
                let inc_fifth = (f_target * 1.498) / sr;
                let inc_sub = (f_target * 0.5) / sr;

                self.phase_main = (self.phase_main + inc_main).fract();
                self.phase_detune = (self.phase_detune + inc_detune).fract();
                self.phase_fifth = (self.phase_fifth + inc_fifth).fract();
                self.phase_sub = (self.phase_sub + inc_sub).fract();

                let base = (poly_saw(self.phase_main, inc_main)
                    + poly_saw(self.phase_detune, inc_detune))
                    * 0.5;
                let chord_sig = (poly_saw(self.phase_fifth, inc_fifth)
                    + poly_saw(self.phase_sub, inc_sub))
                    * 0.5;
                (base * (1.0 - self.chord * 0.35) + chord_sig * (self.chord * 0.55)) * 0.65
            } else {
                0.0
            };

            let sib = self.sib_hp.process_sample(dry);
            let sib_energy = self.sib_env.next(sib.abs());
            // Unvoiced consonants naturally boost breath-noise articulation
            let unvoiced_boost = if amp > 1e-4 {
                (sib_energy / amp).clamp(0.0, 1.0) * 0.6
            } else {
                0.0
            };
            let noise_amt = (self.noise + unvoiced_boost * osc_level).clamp(0.0, 1.0);
            // A saw loses treble that the voice needs for clear vowels.
            let bright = (synth - 0.8 * self.prev_synth) * 2.0;
            self.prev_synth = synth;
            let carrier = bright * osc_level + shaped_noise * noise_amt;

            // 4) 20-band analysis envelope extraction
            for (i, b) in self.bands.iter_mut().enumerate() {
                let m1 = b.mod_a.process_sample(dry);
                let m2 = b.mod_b.process_sample(m1);
                let env = b.env.next(m2.abs());
                self.smooth_envs[i] += (env - self.smooth_envs[i]) * self.smooth_coeff;
                self.band_envs[i] = self.smooth_envs[i];
            }

            // 5) 20-band synthesis filterbank modulated by formant-shifted envelopes
            let mut sum = 0.0f32;
            for (i, b) in self.bands.iter_mut().enumerate() {
                let c1 = b.car_a.process_sample(carrier);
                let c2 = b.car_b.process_sample(c1);
                let src_idx = (i as f32 - band_shift).clamp(0.0, (BANDS - 1) as f32);
                let lo = src_idx.floor() as usize;
                let hi = (lo + 1).min(BANDS - 1);
                let frac = src_idx - lo as f32;
                let env_val = self.band_envs[lo] * (1.0 - frac) + self.band_envs[hi] * frac;
                sum += c2 * env_val;
            }

            // Real sibilants keep the words sharp; synthetic ones sound lispy
            let wet = self.level.process(dry, sum * 5.2) + sib * unvoiced_boost;
            let wet = wet.clamp(-1.5, 1.5);
            *sample = dry * (1.0 - self.mix) + wet * self.mix;
        }
    }

    fn reset(&mut self) {
        for b in &mut self.bands {
            b.reset();
        }
        self.band_envs = [0.0; BANDS];
        self.tracker.reset();
        self.level.reset();
        self.smooth_envs = [0.0; BANDS];
        self.whisper.reset();
        self.dry_delay.fill(0.0);
        self.dry_pos = 0;
        self.prev_synth = 0.0;
        self.sib_hp.reset();
        self.sib_env.reset();
        self.in_env.reset();
        self.tracked_hz = self.carrier_hz;
        self.noise_lp = 0.0;
    }

    fn set_param(&mut self, id: &str, value: f32) {
        match id {
            "carrier" => self.carrier_hz = value.clamp(40.0, 800.0),
            "noise" => self.noise = value.clamp(0.0, 1.0),
            "track" => self.track = value.clamp(0.0, 1.0),
            "quantize" => self.quantize = value.clamp(0.0, 1.0),
            "formant" => self.formant = value.clamp(0.6, 1.5),
            "chord" => self.chord = value.clamp(0.0, 1.0),
            "release" => {
                self.release_ms = value.clamp(5.0, 150.0);
                for b in &mut self.bands {
                    b.env.set_times(self.sample_rate, 2.0, self.release_ms);
                }
            }
            "mix" => self.mix = value.clamp(0.0, 1.0),
            _ => {}
        }
    }

    fn kind(&self) -> ProcessorKind {
        ProcessorKind::Vocoder
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::f32::consts::PI;

    #[test]
    fn robot_vocoder_produces_bounded_output() {
        let mut v = Vocoder::new();
        v.prepare(48000.0, 512);
        v.set_param("carrier", 105.0);
        v.set_param("noise", 0.18);
        let mut phase = 0.0f32;
        let mut buf: Vec<f32> = (0..8192)
            .map(|_| {
                let s = (phase * 2.0 * PI).sin() * 0.4 + (phase * 6.0 * PI).sin() * 0.2;
                phase = (phase + 160.0 / 48000.0).fract();
                s
            })
            .collect();
        v.process(&mut buf);
        assert!(buf.iter().all(|x| x.is_finite() && x.abs() <= 1.2));
        assert!(buf[4096..].iter().any(|x| x.abs() > 0.02));
    }

    #[test]
    fn whisper_vocoder_mode_produces_noisy_speech() {
        let mut v = Vocoder::new();
        v.prepare(48000.0, 512);
        v.set_param("noise", 1.0);
        let mut phase = 0.0f32;
        let mut buf: Vec<f32> = (0..8192)
            .map(|_| {
                let s = (phase * 2.0 * PI).sin() * 0.45;
                phase = (phase + 220.0 / 48000.0).fract();
                s
            })
            .collect();
        v.process(&mut buf);
        assert!(buf.iter().all(|x| x.is_finite() && x.abs() <= 1.2));
        assert!(buf[4096..].iter().any(|x| x.abs() > 0.01));
    }
}
