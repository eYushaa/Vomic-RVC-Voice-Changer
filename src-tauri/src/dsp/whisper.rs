//! Turns speech into a real whisper.
//!
//! Every short frame is reduced to its smooth spectral envelope, the shape of
//! the mouth, and that shape is filled with fresh noise. Nothing of the
//! original pitch survives, and because the envelope is continuous instead of
//! split into bands the breath sounds soft rather than like a gargle.

use super::pitch::compute_cepstral_envelope;
use rustfft::{num_complex::Complex32, Fft, FftPlanner};
use std::sync::Arc;

const N: usize = 1024;
const HOP: usize = 256;
const BINS: usize = N / 2 + 1;

pub struct Whisper {
    fft: Arc<dyn Fft<f32>>,
    ifft: Arc<dyn Fft<f32>>,
    window: Vec<f32>,
    input: Vec<f32>,
    fill: usize,
    out: Vec<f32>,
    read: usize,
    spectrum: Vec<Complex32>,
    noise: Vec<Complex32>,
    cep: Vec<Complex32>,
    scratch: Vec<Complex32>,
    mag: Vec<f32>,
    env: Vec<f32>,
    bin_hz: f32,
    /// 0 = consonant, 1 = vowel, smoothed.
    voiced: f32,
    rng: u32,
}

impl Whisper {
    /// Delay between input and output in samples.
    pub const LATENCY: usize = N - 1;

    pub fn new() -> Self {
        let mut planner = FftPlanner::<f32>::new();
        let fft = planner.plan_fft_forward(N);
        let ifft = planner.plan_fft_inverse(N);
        let scratch = fft.get_inplace_scratch_len().max(ifft.get_inplace_scratch_len());
        Self {
            window: (0..N)
                .map(|i| 0.5 - 0.5 * (std::f32::consts::TAU * i as f32 / N as f32).cos())
                .collect(),
            input: vec![0.0; N],
            fill: N - HOP,
            out: vec![0.0; N],
            read: 0,
            spectrum: vec![Complex32::default(); N],
            noise: vec![Complex32::default(); N],
            cep: vec![Complex32::default(); N],
            scratch: vec![Complex32::default(); scratch],
            mag: vec![0.0; BINS],
            env: vec![0.0; BINS],
            bin_hz: 48_000.0 / N as f32,
            voiced: 0.0,
            rng: 0x6D2B_79F5,
            fft,
            ifft,
        }
    }

    pub fn prepare(&mut self, sample_rate: f32) {
        self.bin_hz = sample_rate / N as f32;
        self.reset();
    }

    pub fn reset(&mut self) {
        self.input.fill(0.0);
        self.fill = N - HOP;
        self.out.fill(0.0);
        self.read = 0;
        self.voiced = 0.0;
    }

    /// `voiced`: whether the input currently has a pitch.
    #[inline]
    pub fn process(&mut self, x: f32, voiced: bool, formant: f32) -> f32 {
        self.input[self.fill] = x;
        self.fill += 1;
        if self.fill == N {
            self.frame(voiced, formant);
            self.input.copy_within(HOP.., 0);
            self.fill = N - HOP;
        }
        let y = self.out[self.read];
        self.read += 1;
        y
    }

    fn frame(&mut self, voiced: bool, formant: f32) {
        self.voiced += (voiced as u8 as f32 - self.voiced) * 0.4;
        for i in 0..N {
            self.spectrum[i] = Complex32::new(self.input[i] * self.window[i], 0.0);
            self.rng ^= self.rng << 13;
            self.rng ^= self.rng >> 17;
            self.rng ^= self.rng << 5;
            let white = (self.rng >> 8) as f32 / 8_388_608.0 - 1.0;
            self.noise[i] = Complex32::new(white * self.window[i], 0.0);
        }
        self.fft.process_with_scratch(&mut self.spectrum, &mut self.scratch);
        self.fft.process_with_scratch(&mut self.noise, &mut self.scratch);
        for k in 0..BINS {
            self.mag[k] = self.spectrum[k].norm();
        }
        // Short enough to smooth over the harmonics of a high voice.
        let scale = self.bin_hz * N as f32 / 48_000.0;
        let pass = (38.0 * scale) as usize;
        let cut = (75.0 * scale) as usize;
        compute_cepstral_envelope(
            &self.mag, &mut self.cep, &self.fft, &self.ifft, pass, cut, &mut self.env,
        );
        for k in 0..BINS {
            let hz = k as f32 * self.bin_hz;
            // Vowels lose their chest tone and get the flatter tilt of breath.
            let tilt = (hz / 1_500.0).clamp(0.02, 2.0).powf(0.75);
            let floor = (hz / 250.0).min(1.0).powi(2);
            let gain = (1.0 + (tilt - 1.0) * self.voiced) * floor;
            let at = (k as f32 / formant).min((BINS - 1) as f32);
            let (lo, t) = (at as usize, at.fract());
            let hi = (lo + 1).min(BINS - 1);
            let env = self.env[lo] * (1.0 - t) + self.env[hi] * t;
            self.noise[k] *= env * gain;
        }
        for k in 1..N / 2 {
            self.noise[N - k] = self.noise[k].conj();
        }
        self.ifft.process_with_scratch(&mut self.noise, &mut self.scratch);

        self.out.copy_within(HOP.., 0);
        self.out[N - HOP..].fill(0.0);
        self.read = 0;
        // Rough scale only: the caller matches the loudness.
        let norm = 1.0 / (N as f32 * 20.0);
        for i in 0..N {
            self.out[i] += self.noise[i].re * self.window[i] * norm;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::super::pitch_track::PitchTracker;
    use super::*;

    #[test]
    fn removes_the_pitch_but_keeps_the_sound() {
        let mut w = Whisper::new();
        w.prepare(48_000.0);
        let mut t = PitchTracker::new();
        t.prepare(48_000.0);
        let (mut energy, mut voiced) = (0.0f32, 0);
        for i in 0..48_000 {
            let p = std::f32::consts::TAU * 150.0 * i as f32 / 48_000.0;
            let x = (1..12).map(|h| (p * h as f32).cos()).sum::<f32>() * 0.05;
            let y = w.process(x, true, 1.0);
            t.push(y * 10.0);
            if i > 9_600 {
                energy += y * y;
                voiced += t.voiced() as usize;
            }
        }
        assert!(energy > 1e-3);
        assert!(voiced < 38_400 / 10, "still pitched for {voiced} samples");
    }

    #[test]
    fn silence_stays_silent() {
        let mut w = Whisper::new();
        w.prepare(44_100.0);
        assert!((0..9_600).all(|_| w.process(0.0, false, 1.0).abs() < 1e-5));
    }
}
