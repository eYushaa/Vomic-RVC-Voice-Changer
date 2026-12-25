//! Dynamics processors: compressor, look-ahead limiter, de-esser, AGC.
//!
//! All are feed-forward, log-domain designs. The limiter uses a short
//! look-ahead delay line so it can catch transients before they clip, then a
//! smoothed gain ramp drives them down without distortion.

use super::biquad::{Biquad, FilterKind};
use super::smoothing::{time_coeff, EnvelopeFollower, SmoothedParam};
use super::{db_to_gain, gain_to_db, Processor};
use crate::types::ProcessorKind;

/* ---------------------------------------------------------- compressor -- */

pub struct Compressor {
    sample_rate: f32,
    threshold_db: f32,
    ratio: f32,
    attack_ms: f32,
    release_ms: f32,
    makeup_db: f32,
    knee_db: f32,
    sidechain_hp: Biquad,
    detector: EnvelopeFollower,
    rms_detector: EnvelopeFollower,
    gain_smoother: SmoothedParam,
    last_gain_db: f32,
}

impl Compressor {
    pub fn new() -> Self {
        Self {
            sample_rate: 48000.0,
            threshold_db: -20.0,
            ratio: 3.0,
            attack_ms: 8.0,
            release_ms: 120.0,
            makeup_db: 3.0,
            knee_db: 8.0,
            sidechain_hp: Biquad::bypass(),
            detector: EnvelopeFollower::new(48000.0, 8.0, 120.0),
            rms_detector: EnvelopeFollower::new(48000.0, 35.0, 260.0),
            gain_smoother: SmoothedParam::new(48000.0, 2.0, 1.0),
            last_gain_db: 0.0,
        }
    }

    /// Current static gain reduction (dB, negative = reducing).
    pub fn gain_reduction_db(&self) -> f32 {
        self.last_gain_db
    }

    /// The gain-computer: soft-knee static curve in the log domain.
    fn compute_gain_db(&self, level_db: f32) -> f32 {
        let over = level_db - self.threshold_db;
        let knee = self.knee_db * 0.5;
        if over <= -knee {
            0.0
        } else if over < knee {
            // quadratic knee
            let x = over + knee;
            (1.0 / self.ratio - 1.0) * x * x / (4.0 * knee.max(1e-3))
        } else {
            (1.0 / self.ratio - 1.0) * over
        }
    }
}

impl Default for Compressor {
    fn default() -> Self {
        Self::new()
    }
}

impl Processor for Compressor {
    fn prepare(&mut self, sample_rate: f32, _max_block: usize) {
        self.sample_rate = sample_rate;
        self.sidechain_hp = Biquad::design(FilterKind::Highpass, sample_rate, 95.0, 0.707, 0.0);
        self.detector
            .set_times(sample_rate, self.attack_ms, self.release_ms);
        self.rms_detector.set_times(sample_rate, 35.0, 260.0);
        self.gain_smoother = SmoothedParam::new(sample_rate, 2.5, 1.0);
    }

    fn process(&mut self, buf: &mut [f32]) {
        let makeup = db_to_gain(self.makeup_db);
        for x in buf.iter_mut() {
            // Sidechain 95 Hz HPF stops vocal plosives/rumble from pumping speech
            let sc = self.sidechain_hp.process_sample(*x).abs();
            let peak_env = self.detector.next(sc);
            let rms_env = self.rms_detector.next(sc);
            // Program-dependent dual-stage level: fast peak catches spikes while slow RMS
            // holds vowel sustain smoothly without pumping.
            let crest_blend = peak_env * 0.65 + rms_env * 0.35;
            let gain_db = self.compute_gain_db(gain_to_db(crest_blend));
            self.last_gain_db = gain_db;
            self.gain_smoother.set_target(db_to_gain(gain_db) * makeup);
            let g = self.gain_smoother.next();
            *x *= g;
        }
    }

    fn reset(&mut self) {
        self.sidechain_hp.reset();
        self.detector.reset();
        self.rms_detector.reset();
        self.gain_smoother.snap(1.0);
        self.last_gain_db = 0.0;
    }

    fn set_param(&mut self, id: &str, value: f32) {
        match id {
            "threshold" => self.threshold_db = value,
            "ratio" => self.ratio = value.max(1.0),
            "attack" => {
                self.attack_ms = value.max(0.05);
                self.detector.set_times(self.sample_rate, self.attack_ms, self.release_ms);
            }
            "release" => {
                self.release_ms = value.max(1.0);
                self.detector.set_times(self.sample_rate, self.attack_ms, self.release_ms);
            }
            "makeup" => self.makeup_db = value,
            "knee" => self.knee_db = value.max(0.0),
            _ => {}
        }
    }

    fn kind(&self) -> ProcessorKind {
        ProcessorKind::Compressor
    }
}

/* ------------------------------------------------------------- limiter -- */

/// Look-ahead brick-wall limiter.
pub struct Limiter {
    sample_rate: f32,
    ceiling_db: f32,
    release_ms: f32,
    lookahead: usize,
    delay: Vec<f32>,
    write: usize,
    envelope: f32,
    release_coeff: f32,
    smoothed_gain: f32,
    gain_coeff: f32,
}

impl Limiter {
    pub fn new() -> Self {
        Self {
            sample_rate: 48000.0,
            ceiling_db: -1.0,
            release_ms: 40.0,
            lookahead: 0,
            delay: Vec::new(),
            write: 0,
            envelope: 0.0,
            release_coeff: 0.0,
            smoothed_gain: 1.0,
            gain_coeff: 0.0,
        }
    }
}

impl Default for Limiter {
    fn default() -> Self {
        Self::new()
    }
}

impl Processor for Limiter {
    fn prepare(&mut self, sample_rate: f32, max_block: usize) {
        self.sample_rate = sample_rate;
        // ~2 ms look-ahead (bounded by block size) catches transients.
        self.lookahead = ((0.002 * sample_rate) as usize).clamp(1, max_block.max(1));
        self.delay = vec![0.0; self.lookahead];
        self.write = 0;
        self.release_coeff = time_coeff(sample_rate, self.release_ms);
        // Settle well within the look-ahead, so peaks are turned down smoothly
        // instead of being cut off by the final clamp.
        let lookahead_ms = self.lookahead as f32 / sample_rate * 1000.0;
        self.gain_coeff = 1.0 - time_coeff(sample_rate, lookahead_ms / 5.0);
    }

    fn process(&mut self, buf: &mut [f32]) {
        if self.delay.is_empty() {
            // prepare() not called: fall back to a simple soft ceiling
            let ceiling = db_to_gain(self.ceiling_db);
            for x in buf.iter_mut() {
                *x = x.clamp(-ceiling, ceiling);
            }
            return;
        }
        let ceiling = db_to_gain(self.ceiling_db);
        for x in buf.iter_mut() {
            let dry = *x;
            let delayed = self.delay[self.write];
            self.delay[self.write] = dry;
            self.write = (self.write + 1) % self.lookahead;

            // detector sees the newest sample; gain is applied to the oldest
            let a = dry.abs();
            if a > self.envelope {
                self.envelope = a;
            } else {
                self.envelope = a + (self.envelope - a) * self.release_coeff;
            }
            let target_gain = if self.envelope > ceiling {
                ceiling / self.envelope.max(1e-9)
            } else {
                1.0
            };
            self.smoothed_gain += (target_gain - self.smoothed_gain) * self.gain_coeff;
            *x = (delayed * self.smoothed_gain).clamp(-ceiling, ceiling);
        }
    }

    fn reset(&mut self) {
        self.delay.fill(0.0);
        self.envelope = 0.0;
        self.smoothed_gain = 1.0;
    }

    fn set_param(&mut self, id: &str, value: f32) {
        match id {
            "ceiling" => self.ceiling_db = value,
            "release" => {
                self.release_ms = value.max(1.0);
                self.release_coeff = time_coeff(self.sample_rate, self.release_ms);
            }
            _ => {}
        }
    }

    fn kind(&self) -> ProcessorKind {
        ProcessorKind::Limiter
    }
}

/* ------------------------------------------------------------ de-esser -- */

/// Split-band de-esser: isolates a sibilance band and ducks the signal when
/// that band's energy exceeds a threshold.
pub struct DeEsser {
    sample_rate: f32,
    band: Biquad,
    detector: EnvelopeFollower,
    gain_smoother: SmoothedParam,
    frequency: f32,
    amount: f32,
    threshold_db: f32,
}

impl DeEsser {
    pub fn new() -> Self {
        Self {
            sample_rate: 48000.0,
            band: Biquad::design(FilterKind::Bandpass, 48000.0, 6500.0, 1.5, 0.0),
            detector: EnvelopeFollower::new(48000.0, 0.5, 40.0),
            gain_smoother: SmoothedParam::new(48000.0, 3.0, 1.0),
            frequency: 6500.0,
            amount: 0.5,
            threshold_db: -28.0,
        }
    }

    fn redesign(&mut self) {
        self.band = Biquad::design(FilterKind::Bandpass, self.sample_rate, self.frequency, 1.5, 0.0);
    }
}

impl Default for DeEsser {
    fn default() -> Self {
        Self::new()
    }
}

impl Processor for DeEsser {
    fn prepare(&mut self, sample_rate: f32, _max_block: usize) {
        self.sample_rate = sample_rate;
        self.redesign();
    }

    fn process(&mut self, buf: &mut [f32]) {
        for x in buf.iter_mut() {
            let sib = self.band.process_sample(*x);
            let env = self.detector.next(sib.abs());
            let over = (gain_to_db(env) - self.threshold_db).max(0.0);
            // Split-band reduction attenuates only the sibilant band, keeping vowels warm
            let reduction_db = -over * self.amount * 0.9;
            self.gain_smoother.set_target(db_to_gain(reduction_db));
            let g = self.gain_smoother.next();
            *x -= sib * (1.0 - g);
        }
    }

    fn reset(&mut self) {
        self.band.reset();
        self.detector.reset();
        self.gain_smoother.snap(1.0);
    }

    fn set_param(&mut self, id: &str, value: f32) {
        match id {
            "frequency" => {
                self.frequency = value;
                self.redesign();
            }
            "amount" => self.amount = value.clamp(0.0, 1.0),
            "threshold" => self.threshold_db = value,
            _ => {}
        }
    }

    fn kind(&self) -> ProcessorKind {
        ProcessorKind::DeEsser
    }
}

/* ------------------------------------------------------------------ AGC -- */

/// Slow automatic gain control toward a target RMS level.
pub struct Agc {
    sample_rate: f32,
    target_db: f32,
    speed: f32,
    max_gain_db: f32,
    detector: EnvelopeFollower,
    gain_smoother: SmoothedParam,
    current_gain_db: f32,
}

impl Agc {
    pub fn new() -> Self {
        Self {
            sample_rate: 48000.0,
            target_db: -16.0,
            speed: 0.4,
            max_gain_db: 18.0,
            detector: EnvelopeFollower::new(48000.0, 50.0, 300.0),
            gain_smoother: SmoothedParam::new(48000.0, 120.0, 1.0),
            current_gain_db: 0.0,
        }
    }
}

impl Default for Agc {
    fn default() -> Self {
        Self::new()
    }
}

impl Processor for Agc {
    fn prepare(&mut self, sample_rate: f32, _max_block: usize) {
        self.sample_rate = sample_rate;
        let tc = 30.0 + (1.0 - self.speed) * 500.0;
        self.detector.set_times(sample_rate, tc, tc * 2.0);
        self.gain_smoother = SmoothedParam::new(sample_rate, 60.0, 1.0);
    }

    fn process(&mut self, buf: &mut [f32]) {
        for x in buf.iter_mut() {
            let env = self.detector.next(x.abs());
            let env_db = gain_to_db(env);
            if env_db > -80.0 {
                let desired = (self.target_db - env_db).clamp(-self.max_gain_db, self.max_gain_db);
                self.current_gain_db = desired;
                self.gain_smoother.set_target(db_to_gain(desired));
            }
            *x *= self.gain_smoother.next();
        }
    }

    fn reset(&mut self) {
        self.detector.reset();
        self.gain_smoother.snap(1.0);
        self.current_gain_db = 0.0;
    }

    fn set_param(&mut self, id: &str, value: f32) {
        match id {
            "target" => self.target_db = value,
            "speed" => {
                self.speed = value.clamp(0.0, 1.0);
                let tc = 30.0 + (1.0 - self.speed) * 500.0;
                self.detector.set_times(self.sample_rate, tc, tc * 2.0);
            }
            "maxGain" | "max_gain" => self.max_gain_db = value.max(0.0),
            _ => {}
        }
    }

    fn kind(&self) -> ProcessorKind {
        ProcessorKind::Agc
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn compressor_reduces_loud_signal() {
        let mut c = Compressor::new();
        c.prepare(48000.0, 128);
        c.set_param("threshold", -20.0);
        c.set_param("ratio", 4.0);
        c.set_param("attack", 1.0);
        c.set_param("makeup", 0.0);
        // 250 Hz vocal-band sine at 0.8 peak (above the 95 Hz sidechain HPF)
        let mut phase = 0.0f32;
        let mut buf: Vec<f32> = (0..4096)
            .map(|_| {
                let s = (phase * std::f32::consts::TAU).sin() * 0.8;
                phase = (phase + 250.0 / 48000.0).fract();
                s
            })
            .collect();
        c.process(&mut buf);
        let peak = buf[3500..].iter().map(|v| v.abs()).fold(0.0f32, f32::max);
        assert!(peak < 0.5, "peak {peak}");
        assert!(c.gain_reduction_db() < -5.0);
    }

    #[test]
    fn limiter_respects_ceiling() {
        let mut l = Limiter::new();
        l.prepare(48000.0, 256);
        l.set_param("ceiling", -1.0);
        let mut buf = vec![2.0f32; 4096];
        l.process(&mut buf);
        let ceiling = db_to_gain(-1.0);
        for s in buf.iter() {
            assert!(s.abs() <= ceiling + 1e-3);
        }
    }
}
