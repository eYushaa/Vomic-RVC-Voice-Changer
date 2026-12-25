//! Noise gate with hysteresis and voice-band sidechain detection.
//!
//! Downward expander with separate open/close hysteresis thresholds (4.5 dB
//! hysteresis band so soft word endings never chatter) and a 120 Hz–4.2 kHz
//! sidechain filter so desk thumps, AC hum, and high clicks do not falsely
//! trigger the gate.

use super::biquad::{Biquad, FilterKind};
use super::smoothing::{time_coeff, EnvelopeFollower};
use super::{db_to_gain, gain_to_db, Processor};
use crate::types::ProcessorKind;

const HYSTERESIS_DB: f32 = 4.5;

pub struct NoiseGate {
    sample_rate: f32,
    threshold_db: f32,
    ratio: f32,
    attack_ms: f32,
    release_ms: f32,
    hold_ms: f32,
    range_db: f32,
    sc_hp: Biquad,
    sc_lp: Biquad,
    detector: EnvelopeFollower,
    hold_counter: f32,
    is_open: bool,
    gain: f32,
    smoothed_gain: f32,
    gain_coeff: f32,
}

impl NoiseGate {
    pub fn new() -> Self {
        Self {
            sample_rate: 48000.0,
            threshold_db: -55.0,
            ratio: 4.0,
            attack_ms: 2.0,
            release_ms: 180.0,
            hold_ms: 40.0,
            range_db: -60.0,
            sc_hp: Biquad::design(FilterKind::Highpass, 48000.0, 120.0, 0.707, 0.0),
            sc_lp: Biquad::design(FilterKind::Lowpass, 48000.0, 4200.0, 0.707, 0.0),
            detector: EnvelopeFollower::new(48000.0, 1.0, 100.0),
            hold_counter: 0.0,
            is_open: false,
            gain: 1.0,
            smoothed_gain: 1.0,
            gain_coeff: 0.01,
        }
    }

    fn recompute_detector(&mut self) {
        self.detector
            .set_times(self.sample_rate, self.attack_ms.min(5.0), self.release_ms);
    }
}

impl Default for NoiseGate {
    fn default() -> Self {
        Self::new()
    }
}

impl Processor for NoiseGate {
    fn prepare(&mut self, sample_rate: f32, _max_block: usize) {
        self.sample_rate = sample_rate;
        self.sc_hp = Biquad::design(FilterKind::Highpass, sample_rate, 120.0, 0.707, 0.0);
        self.sc_lp = Biquad::design(FilterKind::Lowpass, sample_rate, 4200.0, 0.707, 0.0);
        self.recompute_detector();
        // gain smoothing: ~5 ms so the gate opens crisply but never clicks
        self.gain_coeff = 1.0 - time_coeff(sample_rate, 5.0);
        self.hold_counter = 0.0;
        self.is_open = false;
    }

    fn process(&mut self, buf: &mut [f32]) {
        let hold_samples = (self.hold_ms / 1000.0) * self.sample_rate;
        let floor = db_to_gain(self.range_db);
        let close_db = self.threshold_db - HYSTERESIS_DB;
        for x in buf.iter_mut() {
            // Sidechain 120 Hz..4.2 kHz voice focus prevents rumble/clicks false-opening
            let sc = self.sc_lp.process_sample(self.sc_hp.process_sample(*x));
            let env = self.detector.next(sc.abs());
            let env_db = gain_to_db(env);

            if self.is_open {
                if env_db >= close_db {
                    self.hold_counter = hold_samples;
                } else if self.hold_counter > 0.0 {
                    self.hold_counter -= 1.0;
                } else {
                    self.is_open = false;
                }
            } else if env_db >= self.threshold_db {
                self.is_open = true;
                self.hold_counter = hold_samples;
            }

            let target = if self.is_open {
                1.0
            } else {
                let over = (self.threshold_db - env_db).max(0.0);
                db_to_gain(-over * (self.ratio - 1.0)).max(floor)
            };
            self.gain = target;
            self.smoothed_gain += (self.gain - self.smoothed_gain) * self.gain_coeff;
            *x *= self.smoothed_gain;
        }
    }

    fn reset(&mut self) {
        self.sc_hp.reset();
        self.sc_lp.reset();
        self.detector.reset();
        self.hold_counter = 0.0;
        self.is_open = false;
        self.gain = 1.0;
        self.smoothed_gain = 1.0;
    }

    fn set_param(&mut self, id: &str, value: f32) {
        match id {
            "threshold" => self.threshold_db = value,
            "ratio" => self.ratio = value.max(1.0),
            "attack" => {
                self.attack_ms = value.max(0.01);
                self.recompute_detector();
            }
            "release" => {
                self.release_ms = value.max(1.0);
                self.recompute_detector();
            }
            "hold" => self.hold_ms = value.max(0.0),
            "range" => self.range_db = value.min(0.0),
            _ => {}
        }
    }

    fn kind(&self) -> ProcessorKind {
        ProcessorKind::NoiseGate
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::f32::consts::PI;

    #[test]
    fn gate_attenuates_silence() {
        let mut g = NoiseGate::new();
        g.prepare(48000.0, 128);
        g.set_param("threshold", -40.0);
        g.set_param("range", -60.0);
        let mut buf = vec![0.0001f32; 4800];
        g.process(&mut buf);
        // last sample should be well below the input
        assert!(buf[4799].abs() < 0.00005, "{}", buf[4799]);
    }

    #[test]
    fn gate_passes_loud_signal() {
        let mut g = NoiseGate::new();
        g.prepare(48000.0, 128);
        g.set_param("threshold", -50.0);
        let mut buf: Vec<f32> = (0..4096)
            .map(|i| 0.5 * (2.0 * PI * 250.0 * i as f32 / 48000.0).sin())
            .collect();
        g.process(&mut buf);
        let rms: f32 = (buf[2048..].iter().map(|s| s * s).sum::<f32>() / 2048.0).sqrt();
        assert!(rms > 0.3, "expected 250 Hz speech signal to pass gate, rms={rms}");
    }

    #[test]
    fn gate_hysteresis_and_rumble_rejection() {
        // Sub-bass 35 Hz rumble at -25 dB should be suppressed by sidechain 120 Hz HPF
        let mut g = NoiseGate::new();
        g.prepare(48000.0, 128);
        g.set_param("threshold", -38.0);
        g.set_param("range", -45.0);
        let mut rumble: Vec<f32> = (0..9600)
            .map(|i| 0.055 * (2.0 * PI * 35.0 * i as f32 / 48000.0).sin())
            .collect();
        g.process(&mut rumble);
        let rumble_rms = (rumble[7200..].iter().map(|s| s * s).sum::<f32>() / 2400.0).sqrt();
        assert!(rumble_rms < 0.015, "expected 35 Hz rumble to stay gated, rms={rumble_rms}");

        // Hysteresis keeps the gate open cleanly between threshold (-38) and close (-42.5)
        g.reset();
        g.set_param("hold", 0.0);
        let mut open_seg: Vec<f32> = (0..4800)
            .map(|i| 0.05 * (2.0 * PI * 400.0 * i as f32 / 48000.0).sin())
            .collect();
        g.process(&mut open_seg);
        let mut tail_seg: Vec<f32> = (0..4800)
            .map(|i| 0.014 * (2.0 * PI * 400.0 * i as f32 / 48000.0).sin())
            .collect();
        g.process(&mut tail_seg);
        let tail_rms = (tail_seg[2400..].iter().map(|s| s * s).sum::<f32>() / 2400.0).sqrt();
        assert!(tail_rms > 0.008, "expected hysteresis to hold soft word tail open, tail_rms={tail_rms}");
    }
}
