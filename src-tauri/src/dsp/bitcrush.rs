//! Bit-depth reduction + sample-rate decimation (the "8-bit" effect).

use super::{Processor};
use crate::types::ProcessorKind;

pub struct Bitcrush {
    sample_rate: f32,
    bits: f32,
    rate: f32, // 0..1 fraction of original rate retained
    hold_counter: f32,
    held: f32,
}

impl Bitcrush {
    pub fn new() -> Self {
        Self {
            sample_rate: 48000.0,
            bits: 8.0,
            rate: 0.5,
            hold_counter: 0.0,
            held: 0.0,
        }
    }
}

impl Default for Bitcrush {
    fn default() -> Self {
        Self::new()
    }
}

impl Processor for Bitcrush {
    fn prepare(&mut self, sample_rate: f32, _max_block: usize) {
        self.sample_rate = sample_rate;
        self.hold_counter = 0.0;
    }

    fn process(&mut self, buf: &mut [f32]) {
        let levels = 2f32.powf(self.bits.clamp(2.0, 16.0));
        let step = 2.0 / levels;
        let decim = 1.0 / self.rate.clamp(0.02, 1.0); // samples to hold
        for x in buf.iter_mut() {
            self.hold_counter += 1.0;
            if self.hold_counter >= decim {
                self.hold_counter -= decim;
                // quantise to the bit grid
                self.held = (*x / step).round() * step;
            }
            *x = self.held;
        }
    }

    fn reset(&mut self) {
        self.hold_counter = 0.0;
        self.held = 0.0;
    }

    fn set_param(&mut self, id: &str, value: f32) {
        match id {
            "bits" => self.bits = value,
            "rate" => self.rate = value,
            _ => {}
        }
    }

    fn kind(&self) -> ProcessorKind {
        ProcessorKind::Bitcrush
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn quantises_to_grid() {
        let mut b = Bitcrush::new();
        b.prepare(48000.0, 512);
        b.set_param("bits", 4.0);
        b.set_param("rate", 1.0);
        let mut buf = vec![0.123f32; 1024];
        b.process(&mut buf);
        // 4-bit → 16 levels, step 0.125; every value is a multiple of it
        for v in buf.iter() {
            let n = v / 0.125;
            assert!((n - n.round()).abs() < 1e-3, "{v}");
        }
    }
}
