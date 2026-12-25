//! Mono-safe Haas & Micro-Ensemble spatial widener / doubler.
//!
//! The Vomic DSP chain runs on mono blocks, so mid/side stereo tricks on
//! consecutive samples `(buf[2k], buf[2k+1])` corrupt the waveform. Instead,
//! `Spatial` blends two gently LFO-modulated short delay taps (~11 ms and
//! ~19 ms, ±1.2 ms at 0.45 Hz / 0.62 Hz) into the dry signal, adding studio
//! width and ensemble depth without phase cancellation.

use super::Processor;
use crate::types::ProcessorKind;
use std::f32::consts::PI;

pub struct Spatial {
    sample_rate: f32,
    width: f32,
    buffer: Vec<f32>,
    write: usize,
    lfo_a: f32,
    lfo_b: f32,
}

impl Spatial {
    pub fn new() -> Self {
        Self {
            sample_rate: 48000.0,
            width: 1.4,
            buffer: Vec::new(),
            write: 0,
            lfo_a: 0.0,
            lfo_b: 0.25,
        }
    }

    #[inline]
    fn read_interp(&self, delay_samples: f32) -> f32 {
        let len = self.buffer.len();
        if len < 2 {
            return 0.0;
        }
        let d = delay_samples.clamp(1.0, (len - 2) as f32);
        let pos = (self.write as f32 - d).rem_euclid(len as f32);
        let i0 = pos as usize % len;
        let i1 = (i0 + 1) % len;
        let frac = pos - pos.floor();
        self.buffer[i0] * (1.0 - frac) + self.buffer[i1] * frac
    }
}

impl Default for Spatial {
    fn default() -> Self {
        Self::new()
    }
}

impl Processor for Spatial {
    fn prepare(&mut self, sample_rate: f32, _max_block: usize) {
        self.sample_rate = sample_rate.max(1.0);
        // 35 ms circular buffer holds both modulated ensemble taps comfortably.
        self.buffer = vec![0.0; ((0.035 * self.sample_rate) as usize).max(64)];
        self.write = 0;
        self.lfo_a = 0.0;
        self.lfo_b = 0.25;
    }

    fn process(&mut self, buf: &mut [f32]) {
        if self.width <= 1e-4 || self.buffer.is_empty() {
            return;
        }
        let wet_gain = (self.width * 0.28).clamp(0.0, 0.56);
        let inc_a = 0.45 / self.sample_rate;
        let inc_b = 0.62 / self.sample_rate;
        let base_a = 0.011 * self.sample_rate;
        let base_b = 0.019 * self.sample_rate;
        let depth = 0.0012 * self.sample_rate;
        let len = self.buffer.len();

        for x in buf.iter_mut() {
            let dry = *x;
            self.buffer[self.write] = dry;

            let mod_a = (self.lfo_a * 2.0 * PI).sin();
            let mod_b = (self.lfo_b * 2.0 * PI).sin();
            self.lfo_a = (self.lfo_a + inc_a).fract();
            self.lfo_b = (self.lfo_b + inc_b).fract();

            let tap_a = self.read_interp(base_a + mod_a * depth);
            let tap_b = self.read_interp(base_b - mod_b * depth);
            let ensemble = (tap_a + tap_b) * 0.5;

            *x = dry + ensemble * wet_gain;
            self.write = (self.write + 1) % len;
        }
    }

    fn reset(&mut self) {
        self.buffer.fill(0.0);
        self.write = 0;
        self.lfo_a = 0.0;
        self.lfo_b = 0.25;
    }

    fn set_param(&mut self, id: &str, value: f32) {
        if id == "width" {
            self.width = value.clamp(0.0, 2.0);
        }
    }

    fn kind(&self) -> ProcessorKind {
        ProcessorKind::Spatial
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn width_zero_is_passthrough() {
        let mut s = Spatial::new();
        s.prepare(48000.0, 512);
        s.set_param("width", 0.0);
        let orig = vec![0.4f32, -0.3, 0.7, -0.1];
        let mut buf = orig.clone();
        s.process(&mut buf);
        for (a, b) in buf.iter().zip(orig.iter()) {
            assert!((a - b).abs() < 1e-6);
        }
    }

    #[test]
    fn width_adds_bounded_ensemble() {
        let mut s = Spatial::new();
        s.prepare(48000.0, 512);
        s.set_param("width", 1.4);
        let mut buf = vec![0.3f32; 4096];
        s.process(&mut buf);
        assert!(buf.iter().all(|v| v.is_finite() && v.abs() <= 1.0));
        assert!(buf[4095] > 0.35);
    }
}
