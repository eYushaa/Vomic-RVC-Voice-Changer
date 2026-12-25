//! LFO-modulated effects: chorus, flanger, phaser.
//!
//! All three share a sine LFO. Chorus/flanger are short modulated delays
//! (flanger adds feedback for the metallic sweep); the phaser is a cascade of
//! allpass sections whose corner frequencies are swept by the LFO.

use super::smoothing::blend_gains;
use super::Processor;
use crate::types::ProcessorKind;
use std::f32::consts::PI;

/// Shared sine LFO in 0..1 (unipolar) phase.
#[derive(Debug, Clone, Copy)]
struct Lfo {
    phase: f32,
    inc: f32,
}

impl Lfo {
    fn new(sample_rate: f32, rate_hz: f32) -> Self {
        let mut l = Self { phase: 0.0, inc: 0.0 };
        l.set_rate(sample_rate, rate_hz);
        l
    }
    fn set_rate(&mut self, sample_rate: f32, rate_hz: f32) {
        self.inc = (rate_hz.max(0.0) / sample_rate.max(1.0)).clamp(0.0, 0.5);
    }
    #[inline]
    fn next(&mut self) -> f32 {
        self.phase = (self.phase + self.inc).fract();
        0.5 + 0.5 * (self.phase * 2.0 * PI).sin()
    }
}

/* --------------------------------------------------------------- chorus -- */

pub struct Chorus {
    sample_rate: f32,
    buffer: Vec<f32>,
    write: usize,
    lfo: Lfo,
    rate: f32,
    depth: f32,
    mix: f32,
}

impl Chorus {
    pub fn new() -> Self {
        Self {
            sample_rate: 48000.0,
            buffer: Vec::new(),
            write: 0,
            lfo: Lfo::new(48000.0, 0.7),
            rate: 0.7,
            depth: 0.4,
            mix: 0.4,
        }
    }
}

impl Default for Chorus {
    fn default() -> Self {
        Self::new()
    }
}

impl Processor for Chorus {
    fn prepare(&mut self, sample_rate: f32, _max_block: usize) {
        self.sample_rate = sample_rate;
        self.buffer = vec![0.0; (0.06 * sample_rate) as usize];
        self.write = 0;
        self.lfo.set_rate(sample_rate, self.rate);
    }

    fn process(&mut self, buf: &mut [f32]) {
        if self.buffer.is_empty() {
            return;
        }
        // 3-voice Dimension chorus (0°, 120°, 240° LFO phases) around 8.5 / 13.5 / 18.5 ms
        // so pitch wobble cancels out into rich studio ensemble thickness.
        let len = self.buffer.len();
        let bases = [
            0.0085 * self.sample_rate,
            0.0135 * self.sample_rate,
            0.0185 * self.sample_rate,
        ];
        let max_depth = (0.012 * self.sample_rate) * self.depth;
        let phase_offsets = [0.0f32, 1.0 / 3.0, 2.0 / 3.0];

        let (dry_gain, wet_gain) = blend_gains(self.mix);
        for x in buf.iter_mut() {
            self.lfo.phase = (self.lfo.phase + self.lfo.inc).fract();
            self.buffer[self.write] = *x;

            let mut wet_sum = 0.0f32;
            for v in 0..3 {
                let p = (self.lfo.phase + phase_offsets[v]).fract();
                let l = 0.5 + 0.5 * (p * 2.0 * PI).sin();
                let delay = (bases[v] + l * max_depth).clamp(1.0, (len - 2) as f32);
                let pos = (self.write as f32 - delay).rem_euclid(len as f32);
                let i0 = pos as usize % len;
                let i1 = (i0 + 1) % len;
                let frac = pos - pos.floor();
                wet_sum += self.buffer[i0] * (1.0 - frac) + self.buffer[i1] * frac;
            }
            let wet = wet_sum / 3.0;
            self.write = (self.write + 1) % len;
            *x = *x * dry_gain + wet * wet_gain;
        }
    }

    fn reset(&mut self) {
        self.buffer.fill(0.0);
        self.write = 0;
        self.lfo.phase = 0.0;
    }

    fn set_param(&mut self, id: &str, value: f32) {
        match id {
            "rate" => {
                self.rate = value;
                self.lfo.set_rate(self.sample_rate, value);
            }
            "depth" => self.depth = value.clamp(0.0, 1.0),
            "mix" => self.mix = value.clamp(0.0, 1.0),
            _ => {}
        }
    }

    fn kind(&self) -> ProcessorKind {
        ProcessorKind::Chorus
    }
}

/* -------------------------------------------------------------- flanger -- */

pub struct Flanger {
    sample_rate: f32,
    buffer: Vec<f32>,
    write: usize,
    lfo: Lfo,
    rate: f32,
    depth: f32,
    feedback: f32,
    mix: f32,
    dc_x1: f32,
    dc_y1: f32,
}

impl Flanger {
    pub fn new() -> Self {
        Self {
            sample_rate: 48000.0,
            buffer: Vec::new(),
            write: 0,
            lfo: Lfo::new(48000.0, 0.3),
            rate: 0.3,
            depth: 0.5,
            feedback: 0.5,
            mix: 0.5,
            dc_x1: 0.0,
            dc_y1: 0.0,
        }
    }
}

impl Default for Flanger {
    fn default() -> Self {
        Self::new()
    }
}

impl Processor for Flanger {
    fn prepare(&mut self, sample_rate: f32, _max_block: usize) {
        self.sample_rate = sample_rate;
        self.buffer = vec![0.0; (0.02 * sample_rate) as usize + 2];
        self.write = 0;
        self.lfo.set_rate(sample_rate, self.rate);
    }

    fn process(&mut self, buf: &mut [f32]) {
        if self.buffer.is_empty() {
            return;
        }
        let len = self.buffer.len();
        let min_ms = 0.5;
        let max_ms = 0.5 + self.depth * 6.0;
        let (dry_gain, wet_gain) = blend_gains(self.mix);
        for x in buf.iter_mut() {
            let l = self.lfo.next();
            let delay_ms = min_ms + l * (max_ms - min_ms);
            let delay = (delay_ms / 1000.0 * self.sample_rate).clamp(1.0, (len - 2) as f32);
            let pos = (self.write as f32 - delay).rem_euclid(len as f32);
            let i0 = pos as usize % len;
            let i1 = (i0 + 1) % len;
            let frac = pos - pos.floor();
            let wet = self.buffer[i0] * (1.0 - frac) + self.buffer[i1] * frac;
            // Soft-limit + DC-block inside feedback so high metallic resonance stays clean
            let fb = (wet * self.feedback).tanh();
            let dc_fb = fb - self.dc_x1 + 0.996 * self.dc_y1;
            self.dc_x1 = fb;
            self.dc_y1 = dc_fb;
            self.buffer[self.write] = *x + dc_fb;
            self.write = (self.write + 1) % len;
            *x = *x * dry_gain + wet * wet_gain;
        }
    }

    fn reset(&mut self) {
        self.buffer.fill(0.0);
        self.write = 0;
        self.lfo.phase = 0.0;
        self.dc_x1 = 0.0;
        self.dc_y1 = 0.0;
    }

    fn set_param(&mut self, id: &str, value: f32) {
        match id {
            "rate" => {
                self.rate = value;
                self.lfo.set_rate(self.sample_rate, value);
            }
            "depth" => self.depth = value.clamp(0.0, 1.0),
            "feedback" => self.feedback = value.clamp(0.0, 0.9),
            "mix" => self.mix = value.clamp(0.0, 1.0),
            _ => {}
        }
    }

    fn kind(&self) -> ProcessorKind {
        ProcessorKind::Flanger
    }
}

/* --------------------------------------------------------------- phaser -- */

/// One first-order allpass section with a swept coefficient.
#[derive(Debug, Clone, Copy, Default)]
struct ApSection {
    a: f32,
    z: f32,
}

impl ApSection {
    #[inline]
    fn process(&mut self, x: f32) -> f32 {
        let y = -self.a * x + self.z;
        self.z = x + self.a * y;
        y
    }
}

pub struct Phaser {
    sample_rate: f32,
    sections: [ApSection; 6],
    lfo: Lfo,
    rate: f32,
    depth: f32,
    feedback: f32,
    mix: f32,
    last: f32,
}

impl Phaser {
    pub fn new() -> Self {
        Self {
            sample_rate: 48000.0,
            sections: [ApSection::default(); 6],
            lfo: Lfo::new(48000.0, 0.4),
            rate: 0.4,
            depth: 0.7,
            feedback: 0.5,
            mix: 0.5,
            last: 0.0,
        }
    }
}

impl Default for Phaser {
    fn default() -> Self {
        Self::new()
    }
}

impl Processor for Phaser {
    fn prepare(&mut self, sample_rate: f32, _max_block: usize) {
        self.sample_rate = sample_rate;
        self.lfo.set_rate(sample_rate, self.rate);
    }

    fn process(&mut self, buf: &mut [f32]) {
        let (dry_gain, wet_gain) = blend_gains(self.mix);
        for x in buf.iter_mut() {
            let l = self.lfo.next();
            // sweep the allpass corner between ~200 Hz and 2 kHz
            let f = 200.0 + l * 1800.0 * self.depth.max(0.05);
            let t = (PI * f / self.sample_rate).tan();
            let a = ((1.0 - t) / (1.0 + t)).clamp(-0.99, 0.99);
            let mut y = *x + self.last * self.feedback;
            for s in &mut self.sections {
                s.a = a;
                y = s.process(y);
            }
            self.last = y;
            *x = *x * dry_gain + y * wet_gain;
        }
    }

    fn reset(&mut self) {
        for s in &mut self.sections {
            s.z = 0.0;
        }
        self.last = 0.0;
        self.lfo.phase = 0.0;
    }

    fn set_param(&mut self, id: &str, value: f32) {
        match id {
            "rate" => {
                self.rate = value;
                self.lfo.set_rate(self.sample_rate, value);
            }
            "depth" => self.depth = value.clamp(0.0, 1.0),
            "feedback" => self.feedback = value.clamp(0.0, 0.9),
            "mix" => self.mix = value.clamp(0.0, 1.0),
            _ => {}
        }
    }

    fn kind(&self) -> ProcessorKind {
        ProcessorKind::Phaser
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn chorus_is_bounded() {
        let mut c = Chorus::new();
        c.prepare(48000.0, 512);
        let mut buf = vec![0.5f32; 4096];
        c.process(&mut buf);
        assert!(buf.iter().all(|v| v.is_finite() && v.abs() <= 1.0));
    }

    #[test]
    fn phaser_is_finite() {
        let mut p = Phaser::new();
        p.prepare(48000.0, 512);
        let mut buf = vec![0.3f32; 4096];
        p.process(&mut buf);
        assert!(buf.iter().all(|v| v.is_finite()));
    }
}
