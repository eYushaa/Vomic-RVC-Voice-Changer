//! Monophonic voice pitch tracker.
//!
//! Every 5 ms the low-passed, decimated input is compared with itself at all
//! lags between 70 and 500 Hz (normalised difference function). The shortest
//! lag that matches almost as well as the best one is the period, which avoids
//! octave drops; a small bonus for the previous period avoids octave jumps.
//! Allocation-free after [`PitchTracker::prepare`].

use super::biquad::{Biquad, FilterKind};

const MIN_HZ: f32 = 70.0;
const MAX_HZ: f32 = 500.0;
const RING: usize = 1024; // decimated samples, power of two

pub struct PitchTracker {
    rate: f32,
    decim: usize,
    lp: [Biquad; 2],
    ring: Vec<f32>,
    /// Newest `window + max_lag` samples, oldest first.
    frame: Vec<f32>,
    diff: Vec<f32>,
    write: usize,
    phase: usize,
    hop: usize,
    since: usize,
    window: usize,
    min_lag: usize,
    max_lag: usize,
    lag: f32,
    voiced: bool,
}

impl PitchTracker {
    pub fn new() -> Self {
        let mut t = Self {
            rate: 12_000.0,
            decim: 4,
            lp: [Biquad::bypass(); 2],
            ring: Vec::new(),
            frame: Vec::new(),
            diff: Vec::new(),
            write: 0,
            phase: 0,
            hop: 60,
            since: 0,
            window: 300,
            min_lag: 24,
            max_lag: 172,
            lag: 100.0,
            voiced: false,
        };
        t.prepare(48_000.0);
        t
    }

    pub fn prepare(&mut self, sample_rate: f32) {
        let sr = sample_rate.max(8_000.0);
        self.decim = ((sr / 12_000.0).round() as usize).max(1);
        self.rate = sr / self.decim as f32;
        self.lp = [Biquad::design(FilterKind::Lowpass, sr, 1_000.0, 0.707, 0.0); 2];
        self.hop = (0.005 * self.rate) as usize;
        self.window = (0.025 * self.rate) as usize;
        self.min_lag = (self.rate / MAX_HZ) as usize;
        self.max_lag = (self.rate / MIN_HZ).ceil() as usize;
        self.ring = vec![0.0; RING];
        self.frame = vec![0.0; (self.window + self.max_lag + 1).min(RING)];
        self.diff = vec![1.0; self.max_lag + 2];
        self.reset();
    }

    pub fn reset(&mut self) {
        self.ring.fill(0.0);
        self.lp.iter_mut().for_each(Biquad::reset);
        self.write = 0;
        self.phase = 0;
        self.since = 0;
        self.lag = self.rate / 120.0;
        self.voiced = false;
    }

    pub fn voiced(&self) -> bool {
        self.voiced
    }

    /// Last known pitch; keeps its value through unvoiced sounds.
    pub fn hz(&self) -> f32 {
        self.rate / self.lag
    }

    /// Feed one sample. Returns the low-passed signal (useful for epoch marks).
    #[inline]
    pub fn push(&mut self, x: f32) -> f32 {
        let y = self.lp[0].process_sample(x);
        let y = self.lp[1].process_sample(y);
        self.phase += 1;
        if self.phase >= self.decim {
            self.phase = 0;
            self.ring[self.write & (RING - 1)] = y;
            self.write = self.write.wrapping_add(1);
            self.since += 1;
            if self.since >= self.hop {
                self.since = 0;
                self.analyse();
            }
        }
        y
    }

    fn analyse(&mut self) {
        let len = self.frame.len();
        for i in 0..len {
            self.frame[i] = self.ring[self.write.wrapping_sub(len - i) & (RING - 1)];
        }
        let w = self.window;
        let head = &self.frame[..w];
        let e0: f32 = head.iter().map(|v| v * v).sum();
        let mut e_lag: f32 = self.frame[self.min_lag..self.min_lag + w].iter().map(|v| v * v).sum();
        let floor = w as f32 * 4e-7; // about -64 dBFS
        if e0.max(e_lag) < floor {
            self.voiced = false;
            return;
        }
        let mut best = f32::MAX;
        for lag in self.min_lag..=self.max_lag {
            let tail = &self.frame[lag..lag + w];
            let r: f32 = head.iter().zip(tail).map(|(a, b)| a * b).sum();
            let mut d = 1.0 - 2.0 * r / (e0 + e_lag + 1e-9);
            if self.voiced && (lag as f32 / self.lag - 1.0).abs() < 0.12 {
                d -= 0.05;
            }
            self.diff[lag] = d;
            best = best.min(d);
            if lag < self.max_lag {
                let (out, inn) = (self.frame[lag], self.frame[lag + w]);
                e_lag = (e_lag + inn * inn - out * out).max(0.0);
            }
        }
        if best > if self.voiced { 0.42 } else { 0.3 } {
            self.voiced = false;
            return;
        }
        for lag in self.min_lag + 1..self.max_lag {
            let (a, b, c) = (self.diff[lag - 1], self.diff[lag], self.diff[lag + 1]);
            if b < best + 0.08 && b <= a && b <= c {
                let curve = a - 2.0 * b + c;
                let shift = if curve > 1e-6 { 0.5 * (a - c) / curve } else { 0.0 };
                self.lag = lag as f32 + shift.clamp(-0.5, 0.5);
                self.voiced = true;
                return;
            }
        }
        self.voiced = false;
    }
}

impl Default for PitchTracker {
    fn default() -> Self {
        Self::new()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn finds_the_fundamental_even_when_harmonics_dominate() {
        for sr in [44_100.0f32, 48_000.0] {
            for f0 in [85.0f32, 155.0, 240.0, 410.0] {
                let mut t = PitchTracker::new();
                t.prepare(sr);
                for i in 0..sr as usize / 4 {
                    let p = std::f32::consts::TAU * f0 * i as f32 / sr;
                    t.push(0.05 * p.sin() + 0.2 * (2.0 * p).sin() + 0.1 * (3.0 * p).sin());
                }
                assert!(t.voiced());
                assert!((t.hz() / f0 - 1.0).abs() < 0.01, "{f0} -> {}", t.hz());
            }
        }
    }

    #[test]
    fn noise_and_silence_are_unvoiced() {
        let mut t = PitchTracker::new();
        let mut seed = 1u32;
        let mut voiced = 0;
        for i in 0..48_000 {
            seed = seed.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
            t.push((seed >> 16) as f32 / 65_536.0 - 0.5);
            voiced += (i % 240 == 0 && t.voiced()) as u32;
        }
        assert!(voiced < 20, "voiced frames in noise: {voiced}");
        for _ in 0..9_600 {
            t.push(0.0);
        }
        assert!(!t.voiced());
    }
}
