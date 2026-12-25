//! Ring modulation: multiply the signal by a sine carrier.

use super::{Processor};
use crate::types::ProcessorKind;
use std::f32::consts::PI;

pub struct RingMod {
    sample_rate: f32,
    phase: f32,
    frequency: f32,
    mix: f32,
}

impl RingMod {
    pub fn new() -> Self {
        Self {
            sample_rate: 48000.0,
            phase: 0.0,
            frequency: 90.0,
            mix: 0.8,
        }
    }
}

impl Default for RingMod {
    fn default() -> Self {
        Self::new()
    }
}

impl Processor for RingMod {
    fn prepare(&mut self, sample_rate: f32, _max_block: usize) {
        self.sample_rate = sample_rate;
    }

    fn process(&mut self, buf: &mut [f32]) {
        let inc = self.frequency / self.sample_rate.max(1.0);
        for x in buf.iter_mut() {
            let carrier = (self.phase * 2.0 * PI).sin();
            self.phase = (self.phase + inc).fract();
            let wet = *x * carrier;
            *x = *x * (1.0 - self.mix) + wet * self.mix;
        }
    }

    fn reset(&mut self) {
        self.phase = 0.0;
    }

    fn set_param(&mut self, id: &str, value: f32) {
        match id {
            "frequency" => self.frequency = value.max(0.0),
            "mix" => self.mix = value.clamp(0.0, 1.0),
            _ => {}
        }
    }

    fn kind(&self) -> ProcessorKind {
        ProcessorKind::RingMod
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ring_mod_bounded() {
        let mut r = RingMod::new();
        r.prepare(48000.0, 512);
        let mut buf = vec![0.5f32; 2048];
        r.process(&mut buf);
        assert!(buf.iter().all(|v| v.abs() <= 0.5 + 1e-6));
    }
}
