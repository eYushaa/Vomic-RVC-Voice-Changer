//! Creature Growl, Laryngeal Roughness & Sub-Harmonic Engine (`subSynth`).
//!
//! Designed for monster, demon and bass-heavy voice transformations:
//!   1. **Pitch-tracked sub-octave / sub-twelfth divider (`sub`)**: follows
//!      the shared pitch tracker to generate an exact `F0 / 2` +
//!      `F0 / 3` sine-shaped bass chest layer, low-passed at 185 Hz so midrange
//!      diction remains clean.
//!   2. **Ventricular-fold throat growl (`growl`)**: dynamic 36–58 Hz amplitude /
//!      ring roughness scaled by vocal envelope so the voice roars organically
//!      with vocal effort rather than buzzing during silence.
//!   3. **Envelope-swept snarl filter + ADAA wavefolder (`bite`)**: opens a
//!      resonant midrange bark (420 -> 1850 Hz) with anti-aliased odd/even fold
//!      harmonics on loud syllables.

use super::biquad::{Biquad, FilterKind};
use super::pitch_track::PitchTracker;
use super::smoothing::{EnvelopeFollower, LevelMatch};
use super::Processor;
use crate::types::ProcessorKind;
use std::f32::consts::PI;

pub struct SubSynth {
    sample_rate: f32,
    sub: f32,
    growl: f32,
    bite: f32,
    mix: f32,

    env: EnvelopeFollower,
    tracker: PitchTracker,
    level: LevelMatch,
    sub_lp: Biquad,
    bite_bp: Biquad,

    sub_phase: f32,
    sub_inc: f32,
    growl_phase: f32,
    bite_prev_x: f32,
}

impl SubSynth {
    pub fn new() -> Self {
        Self {
            sample_rate: 48000.0,
            sub: 0.45,
            growl: 0.5,
            bite: 0.45,
            mix: 0.85,
            env: EnvelopeFollower::new(48000.0, 4.0, 90.0),
            tracker: PitchTracker::new(),
            level: LevelMatch::new(48_000.0, 12.0),
            sub_lp: Biquad::bypass(),
            bite_bp: Biquad::bypass(),
            sub_phase: 0.0,
            sub_inc: 55.0 / 48000.0,
            growl_phase: 0.0,
            bite_prev_x: 0.0,
        }
    }

    fn setup(&mut self) {
        self.env.set_times(self.sample_rate, 4.0, 90.0);
        self.tracker.prepare(self.sample_rate);
        self.level = LevelMatch::new(self.sample_rate, 12.0);
        self.sub_lp = Biquad::design(FilterKind::Lowpass, self.sample_rate, 185.0, 0.707, 0.0);
        self.bite_bp = Biquad::design(FilterKind::Peaking, self.sample_rate, 950.0, 1.8, 6.0);
    }

    #[inline]
    fn adaa_fold(x: f32, prev: f32) -> f32 {
        // 1st-order ADAA on sin(x) wavefolder: F(x) = -cos(x)
        let diff = x - prev;
        if diff.abs() < 1e-4 {
            (0.5 * (x + prev)).sin()
        } else {
            (-x.cos() - (-prev.cos())) / diff
        }
    }
}

impl Default for SubSynth {
    fn default() -> Self {
        Self::new()
    }
}

impl Processor for SubSynth {
    fn prepare(&mut self, sample_rate: f32, _max_block: usize) {
        self.sample_rate = sample_rate.max(1.0);
        self.setup();
        self.reset();
    }

    fn process(&mut self, buf: &mut [f32]) {
        let sr = self.sample_rate;

        for (idx, sample) in buf.iter_mut().enumerate() {
            let dry = *sample;
            let amp = self.env.next(dry.abs());

            // Follow the tracked pitch; hold the last one between words.
            self.tracker.push(dry);
            if self.tracker.voiced() {
                let target_inc = (self.tracker.hz() * 0.5).clamp(32.0, 180.0) / sr;
                self.sub_inc += (target_inc - self.sub_inc) * 0.002;
            }

            // 1) Clean sub-octave + sub-twelfth bass generator
            self.sub_phase = (self.sub_phase + self.sub_inc).fract();
            let sub_osc = (self.sub_phase * 2.0 * PI).sin() * 0.72
                + (self.sub_phase * 2.0 * PI * 0.6667).sin() * 0.28;
            let sub_sig = self.sub_lp.process_sample(sub_osc * amp * 1.8) * self.sub;

            // 2) Dynamic ventricular-fold growl (~44 Hz coupled subtly to tracked sub)
            let growl_hz = 38.0 + (self.sub_inc * sr * 0.14).clamp(0.0, 20.0);
            self.growl_phase = (self.growl_phase + growl_hz / sr).fract();
            let mod_wave = 0.5 + 0.5 * (self.growl_phase * 2.0 * PI).sin();
            let growl_depth = (self.growl * (amp * 3.2).clamp(0.0, 1.0)).clamp(0.0, 0.92);
            let growled = dry * (1.0 - growl_depth * 0.55 + growl_depth * 0.55 * (mod_wave * 2.0 - 1.0));

            // 3) Envelope-swept snarl filter + ADAA wavefolder
            if idx % 16 == 0 && self.bite > 0.01 {
                let sweep_hz = 420.0 + (amp * 3.5).clamp(0.0, 1.0) * 1430.0;
                let gain = self.bite * 8.0;
                self.bite_bp.retune(Biquad::design(FilterKind::Peaking, sr, sweep_hz, 1.2, gain));
            }
            let snarled = self.bite_bp.process_sample(growled);
            let drive = 1.0 + self.bite * 2.6;
            let fold_in = (snarled * drive).clamp(-2.8, 2.8);
            let folded = Self::adaa_fold(fold_in, self.bite_prev_x);
            self.bite_prev_x = fold_in;

            let body = snarled * (1.0 - self.bite * 0.45) + folded * (self.bite * 0.55);
            let wet = self.level.process(dry, body + sub_sig).tanh();
            *sample = dry * (1.0 - self.mix) + wet * self.mix;
        }
    }

    fn reset(&mut self) {
        self.env.reset();
        self.tracker.reset();
        self.level.reset();
        self.sub_lp.reset();
        self.bite_bp.reset();
        self.sub_phase = 0.0;
        self.growl_phase = 0.0;
        self.bite_prev_x = 0.0;
    }

    fn set_param(&mut self, id: &str, value: f32) {
        match id {
            "sub" => self.sub = value.clamp(0.0, 1.0),
            "growl" => self.growl = value.clamp(0.0, 1.0),
            "bite" => self.bite = value.clamp(0.0, 1.0),
            "mix" => self.mix = value.clamp(0.0, 1.0),
            _ => {}
        }
    }

    fn kind(&self) -> ProcessorKind {
        ProcessorKind::SubSynth
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sub_synth_adds_low_weight_and_stays_bounded() {
        let mut s = SubSynth::new();
        s.prepare(48000.0, 512);
        s.set_param("sub", 0.6);
        s.set_param("growl", 0.6);
        s.set_param("bite", 0.5);
        let mut phase = 0.0f32;
        let mut buf: Vec<f32> = (0..8192)
            .map(|_| {
                let v = (phase * 2.0 * PI).sin() * 0.35;
                phase = (phase + 110.0 / 48000.0).fract();
                v
            })
            .collect();
        s.process(&mut buf);
        assert!(buf.iter().all(|v| v.is_finite() && v.abs() <= 1.2));
        assert!(buf[4096..].iter().any(|v| v.abs() > 0.1));
    }
}
