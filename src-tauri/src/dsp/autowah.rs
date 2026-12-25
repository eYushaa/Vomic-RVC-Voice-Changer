//! Auto-wah: an envelope/LFO-swept resonant bandpass.

use super::biquad::{Biquad, FilterKind};
use super::smoothing::{EnvelopeFollower, LevelMatch};
use super::Processor;
use crate::types::ProcessorKind;
use std::f32::consts::PI;

pub struct AutoWah {
    sample_rate: f32,
    band: Biquad,
    detector: EnvelopeFollower,
    lfo_phase: f32,
    rate: f32,
    depth: f32,
    resonance: f32,
    low_hz: f32,
    high_hz: f32,
    mix: f32,
    level: LevelMatch,
}

impl AutoWah {
    pub fn new() -> Self {
        Self {
            sample_rate: 48000.0,
            band: Biquad::design(FilterKind::Bandpass, 48000.0, 800.0, 3.0, 0.0),
            detector: EnvelopeFollower::new(48000.0, 5.0, 120.0),
            lfo_phase: 0.0,
            rate: 0.5,
            depth: 0.6,
            resonance: 0.5,
            low_hz: 300.0,
            high_hz: 2500.0,
            mix: 1.0,
            level: LevelMatch::new(48_000.0, 24.0),
        }
    }

    #[inline]
    fn set_center(&mut self, freq: f32) {
        let q = 0.7 + self.resonance * 4.0;
        self.band.retune(Biquad::design(FilterKind::Bandpass, self.sample_rate, freq, q, 0.0));
    }
}

impl Default for AutoWah {
    fn default() -> Self {
        Self::new()
    }
}

impl Processor for AutoWah {
    fn prepare(&mut self, sample_rate: f32, _max_block: usize) {
        self.sample_rate = sample_rate;
        self.level = LevelMatch::new(sample_rate, 24.0);
        self.detector.set_times(sample_rate, 5.0, 120.0);
        self.set_center(800.0);
    }

    fn process(&mut self, buf: &mut [f32]) {
        let inc = self.rate / self.sample_rate.max(1.0);
        for (i, x) in buf.iter_mut().enumerate() {
            let env = self.detector.next(x.abs());
            let lfo = 0.5 + 0.5 * (self.lfo_phase * 2.0 * PI).sin();
            self.lfo_phase = (self.lfo_phase + inc).fract();
            // blend envelope (auto) with LFO (sweep); position 0..1
            let pos = (lfo * 0.5 + env.min(1.0) * 0.5).clamp(0.0, 1.0) * self.depth
                + (1.0 - self.depth) * 0.5;
            let freq = self.low_hz + pos * (self.high_hz - self.low_hz);
            if i % 8 == 0 {
                self.set_center(freq);
            }
            let wet = self.level.process(*x, self.band.process_sample(*x));
            *x = *x * (1.0 - self.mix) + wet * self.mix;
        }
    }

    fn reset(&mut self) {
        self.band.reset();
        self.detector.reset();
        self.level.reset();
        self.lfo_phase = 0.0;
    }

    fn set_param(&mut self, id: &str, value: f32) {
        match id {
            "rate" => self.rate = value.max(0.0),
            "depth" => self.depth = value.clamp(0.0, 1.0),
            "resonance" => self.resonance = value.clamp(0.0, 0.95),
            "low" => self.low_hz = value.max(20.0),
            "high" => self.high_hz = value.max(self.low_hz + 10.0),
            "mix" => self.mix = value.clamp(0.0, 1.0),
            _ => {}
        }
    }

    fn kind(&self) -> ProcessorKind {
        ProcessorKind::Autowah
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn autowah_finite() {
        let mut w = AutoWah::new();
        w.prepare(48000.0, 512);
        let mut buf = vec![0.4f32; 8192];
        w.process(&mut buf);
        assert!(buf.iter().all(|v| v.is_finite()));
    }
}
