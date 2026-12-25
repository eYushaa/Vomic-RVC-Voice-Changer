//! Hard distortion (2x oversampled diode-style asymmetric clipper) with DC
//! blocking, anti-fizz smoothing and a tone tilt.

use super::biquad::{Biquad, FilterKind};
use super::smoothing::LevelMatch;
use super::Processor;
use crate::types::ProcessorKind;

pub struct Distortion {
    sample_rate: f32,
    drive: f32,
    tone: f32,
    mix: f32,
    tilt: Biquad,
    anti_fizz: Biquad,
    prev_in: f32,
    dc_x1: f32,
    dc_y1: f32,
    level: LevelMatch,
}

impl Distortion {
    pub fn new() -> Self {
        Self {
            sample_rate: 48000.0,
            drive: 0.6,
            tone: 0.5,
            mix: 1.0,
            tilt: Biquad::bypass(),
            anti_fizz: Biquad::bypass(),
            prev_in: 0.0,
            dc_x1: 0.0,
            dc_y1: 0.0,
            level: LevelMatch::new(48_000.0, 24.0),
        }
    }

    fn apply_tone(&mut self) {
        let amount = (self.tone - 0.5) * 2.0;
        self.tilt = Biquad::design(
            FilterKind::HighShelf,
            self.sample_rate,
            2000.0,
            0.707,
            amount * 8.0,
        );
        self.anti_fizz = Biquad::design(
            FilterKind::Lowpass,
            self.sample_rate,
            9500.0f32.min(self.sample_rate * 0.45),
            0.707,
            0.0,
        );
    }

    /// Asymmetric soft/hard clipper approximating a fuzz diode pair.
    #[inline]
    fn clip(x: f32) -> f32 {
        if x >= 0.0 {
            (x * 1.2).tanh() * 0.8
        } else {
            (x * 2.2).tanh() * 0.9
        }
    }
}

impl Default for Distortion {
    fn default() -> Self {
        Self::new()
    }
}

impl Processor for Distortion {
    fn prepare(&mut self, sample_rate: f32, _max_block: usize) {
        self.sample_rate = sample_rate;
        self.level = LevelMatch::new(sample_rate, 24.0);
        self.apply_tone();
    }

    fn process(&mut self, buf: &mut [f32]) {
        let g = 1.0 + self.drive * 40.0;
        let inv = 1.0 / Self::clip(g).abs().max(1e-4);
        for x in buf.iter_mut() {
            let dry = *x;
            // 2x linear-interpolated oversampling suppresses aliasing harmonics
            let mid = 0.5 * (self.prev_in + dry);
            self.prev_in = dry;
            let s0 = Self::clip(mid * g) * inv;
            let s1 = Self::clip(dry * g) * inv;
            let shaped = 0.5 * (s0 + s1);

            let dc_free = shaped - self.dc_x1 + 0.996 * self.dc_y1;
            self.dc_x1 = shaped;
            self.dc_y1 = dc_free;
            let smooth = self.anti_fizz.process_sample(dc_free);
            let wet = self.level.process(dry, self.tilt.process_sample(smooth));
            *x = dry * (1.0 - self.mix) + wet * self.mix;
        }
    }

    fn reset(&mut self) {
        self.tilt.reset();
        self.anti_fizz.reset();
        self.prev_in = 0.0;
        self.dc_x1 = 0.0;
        self.dc_y1 = 0.0;
        self.level.reset();
    }

    fn set_param(&mut self, id: &str, value: f32) {
        match id {
            "drive" => self.drive = value.clamp(0.0, 1.0),
            "tone" => {
                self.tone = value.clamp(0.0, 1.0);
                self.apply_tone();
            }
            "mix" => self.mix = value.clamp(0.0, 1.0),
            _ => {}
        }
    }

    fn kind(&self) -> ProcessorKind {
        ProcessorKind::Distortion
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn distortion_bounded() {
        let mut d = Distortion::new();
        d.prepare(48000.0, 512);
        d.set_param("drive", 1.0);
        let mut buf = vec![3.0f32; 4096];
        d.process(&mut buf);
        assert!(buf.iter().all(|v| v.is_finite() && v.abs() <= 1.5));
    }
}
