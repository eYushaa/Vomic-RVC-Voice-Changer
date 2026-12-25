//! Soft-clip tube/tape saturation with 1st-order Antiderivative Anti-Aliasing
//! (ADAA) and tilt tone control.

use super::biquad::{Biquad, FilterKind};
use super::smoothing::LevelMatch;
use super::Processor;
use crate::types::ProcessorKind;

/// Overflow-safe `ln(cosh(x)) = |x| + ln(1 + exp(-2|x|)) - ln(2)`.
#[inline]
fn ln_cosh(x: f32) -> f32 {
    let a = x.abs();
    a + (-2.0 * a).exp().ln_1p() - std::f32::consts::LN_2
}

/// 1st-order ADAA for `tanh(x)`: `(F(x) - F(prev)) / (x - prev)`.
#[inline]
pub fn adaa_tanh(x: f32, prev: f32) -> f32 {
    let diff = x - prev;
    if diff.abs() < 1e-4 {
        (0.5 * (x + prev)).tanh()
    } else {
        (ln_cosh(x) - ln_cosh(prev)) / diff
    }
}

pub struct Saturation {
    sample_rate: f32,
    drive: f32,
    tone: f32,
    mix: f32,
    tilt_low: Biquad,
    tilt_high: Biquad,
    prev_x: f32,
    dc_x1: f32,
    dc_y1: f32,
    level: LevelMatch,
}

impl Saturation {
    pub fn new() -> Self {
        Self {
            sample_rate: 48000.0,
            drive: 0.35,
            tone: 0.5,
            mix: 1.0,
            tilt_low: Biquad::bypass(),
            tilt_high: Biquad::bypass(),
            prev_x: 0.0,
            dc_x1: 0.0,
            dc_y1: 0.0,
            level: LevelMatch::new(48_000.0, 24.0),
        }
    }

    fn apply_tone(&mut self) {
        // tone < 0.5 → darker (boost lows / cut highs); > 0.5 → brighter
        let amount = (self.tone - 0.5) * 2.0; // -1 .. 1
        self.tilt_low =
            Biquad::design(FilterKind::LowShelf, self.sample_rate, 380.0, 0.707, -amount * 4.0);
        self.tilt_high =
            Biquad::design(FilterKind::HighShelf, self.sample_rate, 3500.0, 0.707, amount * 6.0);
    }
}

impl Default for Saturation {
    fn default() -> Self {
        Self::new()
    }
}

impl Processor for Saturation {
    fn prepare(&mut self, sample_rate: f32, _max_block: usize) {
        self.sample_rate = sample_rate;
        self.level = LevelMatch::new(sample_rate, 24.0);
        self.apply_tone();
    }

    fn process(&mut self, buf: &mut [f32]) {
        // drive 0..1 → 1..~20x pre-gain into asymmetric even-harmonic ADAA tanh
        let g = 1.0 + self.drive * 19.0;
        let inv = 1.0 / g.tanh().max(1e-4);
        let bias = 0.08 * self.drive;
        for x in buf.iter_mut() {
            let dry = *x;
            let pre = dry * g + bias * (dry * dry * g);
            let shaped = adaa_tanh(pre, self.prev_x) * inv;
            self.prev_x = pre;

            let dc_free = shaped - self.dc_x1 + 0.996 * self.dc_y1;
            self.dc_x1 = shaped;
            self.dc_y1 = dc_free;

            let mut wet = self.tilt_low.process_sample(dc_free);
            wet = self.tilt_high.process_sample(wet);
            wet = self.level.process(dry, wet);
            *x = dry * (1.0 - self.mix) + wet * self.mix;
        }
    }

    fn reset(&mut self) {
        self.tilt_low.reset();
        self.tilt_high.reset();
        self.prev_x = 0.0;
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
        ProcessorKind::Saturation
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn saturation_bounds_output() {
        let mut s = Saturation::new();
        s.prepare(48000.0, 512);
        s.set_param("drive", 0.9);
        let mut buf = vec![4.0f32; 4096];
        s.process(&mut buf);
        assert!(buf.iter().all(|v| v.is_finite() && v.abs() <= 1.5));
    }
}
