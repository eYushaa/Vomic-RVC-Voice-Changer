//! Stereo delay / echo with feedback, optional ping-pong cross-feed and a
//! tone (low-pass) control in the feedback loop.

use super::biquad::{Biquad, FilterKind};
use super::smoothing::blend_gains;
use super::Processor;
use crate::types::ProcessorKind;

pub struct Delay {
    sample_rate: f32,
    buffer: Vec<f32>,
    write: usize,
    current_delay: f32,
    target_delay: f32,
    primed: bool,
    feedback: f32,
    mix: f32,
    ping_pong: bool,
    tone: Biquad,
    hp: Biquad,
    tone_freq: f32,
    last_l: f32,
    last_r: f32,
}

impl Delay {
    pub fn new() -> Self {
        Self {
            sample_rate: 48000.0,
            buffer: Vec::new(),
            write: 0,
            current_delay: 1.0,
            target_delay: 1.0,
            primed: false,
            feedback: 0.4,
            mix: 0.4,
            ping_pong: false,
            tone: Biquad::bypass(),
            hp: Biquad::bypass(),
            tone_freq: 6000.0,
            last_l: 0.0,
            last_r: 0.0,
        }
    }

    fn set_delay_ms(&mut self, ms: f32) {
        let s = (ms / 1000.0) * self.sample_rate;
        let max_d = self.buffer.len().saturating_sub(2).max(1) as f32;
        self.target_delay = s.clamp(1.0, max_d);
        if !self.primed {
            self.current_delay = self.target_delay;
        }
    }
}

impl Default for Delay {
    fn default() -> Self {
        Self::new()
    }
}

impl Processor for Delay {
    fn prepare(&mut self, sample_rate: f32, _max_block: usize) {
        self.sample_rate = sample_rate;
        // reserve up to 2 s of delay
        self.buffer = vec![0.0; (sample_rate * 2.0) as usize];
        self.write = 0;
        let max_d = self.buffer.len().saturating_sub(2).max(1) as f32;
        self.target_delay = self.target_delay.clamp(1.0, max_d);
        self.current_delay = self.target_delay;
        self.primed = false;
        self.tone = Biquad::design(FilterKind::Lowpass, sample_rate, self.tone_freq, 0.707, 0.0);
        self.hp = Biquad::design(FilterKind::Highpass, sample_rate, 130.0, 0.707, 0.0);
    }

    fn process(&mut self, buf: &mut [f32]) {
        if self.buffer.is_empty() || self.buffer.len() <= 2 {
            return;
        }
        self.primed = true;
        // Smooth delay time (~30 ms) so live slider drags glide without clicks.
        let slew = 1.0 - (-1.0 / (0.03 * self.sample_rate.max(1.0))).exp();
        let len = self.buffer.len();
        let (dry_gain, wet_gain) = blend_gains(self.mix);
        for sample in buf.iter_mut() {
            self.current_delay += (self.target_delay - self.current_delay) * slew;
            let dry = *sample;
            let pos = (self.write as f32 - self.current_delay).rem_euclid(len as f32);
            let i0 = pos as usize % len;
            let i1 = (i0 + 1) % len;
            let frac = pos - pos.floor();
            let delayed = self.buffer[i0] * (1.0 - frac) + self.buffer[i1] * frac;
            let fb = self.hp.process_sample(self.tone.process_sample(delayed));
            self.buffer[self.write] = dry + fb * self.feedback;
            *sample = dry * dry_gain + delayed * wet_gain;
            self.write = (self.write + 1) % len;
        }
        self.last_l = 0.0;
        self.last_r = 0.0;
    }

    fn reset(&mut self) {
        self.buffer.fill(0.0);
        self.tone.reset();
        self.hp.reset();
        self.write = 0;
        self.current_delay = self.target_delay;
        self.primed = false;
    }

    fn set_param(&mut self, id: &str, value: f32) {
        match id {
            "time" | "timeMs" => self.set_delay_ms(value),
            "feedback" => self.feedback = value.clamp(0.0, 0.95),
            "mix" => self.mix = value.clamp(0.0, 1.0),
            "pingPong" => self.ping_pong = value > 0.5,
            "tone" => {
                self.tone_freq = 500.0 + value.clamp(0.0, 1.0) * 12000.0;
                let next =
                    Biquad::design(FilterKind::Lowpass, self.sample_rate, self.tone_freq, 0.707, 0.0);
                self.tone.retune(next);
            }
            _ => {}
        }
    }

    fn kind(&self) -> ProcessorKind {
        ProcessorKind::Delay
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn delay_repeats_impulse() {
        let mut d = Delay::new();
        d.prepare(48000.0, 512);
        d.set_param("time", 100.0);
        d.set_param("mix", 1.0);
        d.set_param("feedback", 0.5);
        let mut buf = vec![0.0f32; 48000];
        buf[0] = 1.0;
        d.process(&mut buf);
        // a repeat should appear ~100 ms (4800 samples) later
        let idx = 4800;
        assert!(buf[idx].abs() > 0.3, "echo at {idx}: {}", buf[idx]);
    }
}
