//! Cepstral formant shifter (`N = 512`, `HOP = 128`, 75 % overlap).
//!
//! Every STFT frame is split by **real cepstral liftering** into a smooth
//! vocal-tract envelope `E(k)` and the excitation. The envelope is warped by
//! scaling each bin with `E(k / ratio) / E(k)` while the phases stay untouched,
//! which changes the perceived vocal-tract size and keeps consonants sharp.
//!
//! Pitch shifting lives in [`super::psola`].

use super::Processor;
use crate::types::ProcessorKind;
use rustfft::{num_complex::Complex32, Fft, FftPlanner};
use std::f32::consts::PI;
use std::sync::Arc;

const FMT_N: usize = 512;
const FMT_HOP: usize = 128; // 75 % overlap
const FMT_BINS: usize = FMT_N / 2 + 1;

#[inline]
fn sample_envelope(env: &[f32], bin_f: f32) -> f32 {
    let last = env.len().saturating_sub(1);
    if bin_f <= 0.0 {
        return env[0];
    }
    if bin_f >= last as f32 {
        return env[last];
    }
    let lo = bin_f as usize;
    let hi = (lo + 1).min(last);
    let frac = bin_f - lo as f32;
    env[lo] * (1.0 - frac) + env[hi] * frac
}

/// Extract a smooth cepstral spectral envelope into `out_env[..bins]` using
/// pre-allocated `cep[..n]`. Allocation-free.
#[allow(clippy::too_many_arguments)]
pub(super) fn compute_cepstral_envelope(
    mag: &[f32],
    cep: &mut [Complex32],
    fft: &Arc<dyn Fft<f32>>,
    ifft: &Arc<dyn Fft<f32>>,
    q_pass: usize,
    q_cut: usize,
    out_env: &mut [f32],
) {
    let n = cep.len();
    let bins = mag.len();
    for k in 0..bins {
        cep[k] = Complex32::new((mag[k] + 1e-6).ln(), 0.0);
    }
    for k in 1..n / 2 {
        cep[n - k] = cep[k];
    }
    ifft.process(cep);

    let inv_n = 1.0 / n as f32;
    let half = n / 2;
    let span = (q_cut.saturating_sub(q_pass)).max(1) as f32;
    for q in 0..=half {
        let w = if q <= q_pass {
            1.0
        } else if q < q_cut {
            let t = (q - q_pass) as f32 / span;
            0.5 * (1.0 + (PI * t).cos())
        } else {
            0.0
        };
        let scale = w * inv_n;
        cep[q] *= scale;
        if q > 0 && q < n - q {
            cep[n - q] *= scale;
        }
    }

    fft.process(cep);
    for k in 0..bins {
        out_env[k] = cep[k].re.clamp(-12.0, 12.0).exp();
    }
}

/// Zero-phase-distortion cepstral spectral-envelope formant shifter.
pub struct FormantShifter {
    sample_rate: f32,
    current_ratio: f32,
    target_ratio: f32,
    primed: bool,

    fft: Arc<dyn Fft<f32>>,
    ifft: Arc<dyn Fft<f32>>,
    window: Vec<f32>,
    in_buf: Vec<f32>,
    in_pos: usize,
    out_buf: Vec<f32>,
    out_read: usize,
    spectrum: Vec<Complex32>,
    cep: Vec<Complex32>,
    mag: Vec<f32>,
    env: Vec<f32>,
}

impl FormantShifter {
    pub fn new() -> Self {
        let mut planner = FftPlanner::<f32>::new();
        let fft = planner.plan_fft_forward(FMT_N);
        let ifft = planner.plan_fft_inverse(FMT_N);
        let window: Vec<f32> = (0..FMT_N)
            .map(|i| 0.5 * (1.0 - (2.0 * PI * i as f32 / FMT_N as f32).cos()))
            .collect();
        Self {
            sample_rate: 48000.0,
            current_ratio: 1.0,
            target_ratio: 1.0,
            primed: false,
            fft,
            ifft,
            window,
            in_buf: vec![0.0; FMT_N],
            in_pos: FMT_N - FMT_HOP,
            out_buf: vec![0.0; FMT_N * 2],
            out_read: 0,
            spectrum: vec![Complex32::default(); FMT_N],
            cep: vec![Complex32::default(); FMT_N],
            mag: vec![0.0; FMT_BINS],
            env: vec![1.0; FMT_BINS],
        }
    }

    fn process_frame(&mut self) {
        let hop_ms = (FMT_HOP as f32 / self.sample_rate.max(1.0)) * 1000.0;
        let coeff = 1.0 - (-hop_ms / 24.0).exp();
        self.current_ratio += (self.target_ratio - self.current_ratio) * coeff;

        for i in 0..FMT_N {
            self.spectrum[i] = Complex32::new(self.in_buf[i] * self.window[i], 0.0);
        }
        self.fft.process(&mut self.spectrum);

        if (self.current_ratio - 1.0).abs() >= 1e-3 {
            for k in 0..FMT_BINS {
                self.mag[k] = self.spectrum[k].norm();
            }
            let sr_scale = (self.sample_rate / 48000.0).clamp(0.5, 2.0);
            let q_pass = (12.0 * sr_scale).round().max(6.0) as usize;
            let q_cut = (22.0 * sr_scale).round().max((q_pass + 4) as f32) as usize;
            compute_cepstral_envelope(
                &self.mag,
                &mut self.cep,
                &self.fft,
                &self.ifft,
                q_pass,
                q_cut,
                &mut self.env,
            );
            let r = self.current_ratio.clamp(0.4, 2.5);
            for k in 0..FMT_BINS {
                let target_e = sample_envelope(&self.env, k as f32 / r);
                let gain = (target_e / self.env[k].max(1e-6)).clamp(0.12, 8.0);
                self.spectrum[k] *= gain;
            }
            for k in 1..FMT_N / 2 {
                self.spectrum[FMT_N - k] = self.spectrum[k].conj();
            }
        }

        self.ifft.process(&mut self.spectrum);
        let norm = 1.0 / (1.5 * FMT_N as f32);
        for i in 0..FMT_N {
            if self.out_read + i < self.out_buf.len() {
                self.out_buf[self.out_read + i] += self.spectrum[i].re * norm * self.window[i];
            }
        }
    }
}

impl Default for FormantShifter {
    fn default() -> Self {
        Self::new()
    }
}

impl Processor for FormantShifter {
    fn prepare(&mut self, sample_rate: f32, _max_block: usize) {
        self.sample_rate = sample_rate.max(1.0);
        self.current_ratio = self.target_ratio;
        self.reset();
    }

    fn process(&mut self, buf: &mut [f32]) {
        self.primed = true;
        let lat = FMT_N - FMT_HOP;
        for x in buf.iter_mut() {
            self.in_buf[self.in_pos] = *x;
            self.in_pos += 1;
            if self.in_pos >= FMT_N {
                self.process_frame();
                self.in_buf.copy_within(FMT_HOP..FMT_N, 0);
                self.in_buf[lat..].fill(0.0);
                self.in_pos = lat;
            }

            *x = if self.out_read < self.out_buf.len() {
                let v = self.out_buf[self.out_read];
                self.out_read += 1;
                v
            } else {
                0.0
            };

            if self.out_read >= FMT_HOP {
                self.out_buf.copy_within(FMT_HOP.., 0);
                let tail = self.out_buf.len() - FMT_HOP;
                self.out_buf[tail..].fill(0.0);
                self.out_read -= FMT_HOP;
            }
        }
    }

    fn reset(&mut self) {
        self.in_buf.fill(0.0);
        self.in_pos = FMT_N - FMT_HOP;
        self.out_buf.fill(0.0);
        self.out_read = 0;
        self.current_ratio = self.target_ratio;
        self.primed = false;
    }

    fn set_param(&mut self, id: &str, value: f32) {
        if id == "ratio" {
            self.target_ratio = value.clamp(0.4, 2.5);
            if !self.primed {
                self.current_ratio = self.target_ratio;
            }
        }
    }

    fn kind(&self) -> ProcessorKind {
        ProcessorKind::FormantShift
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn formant_shifter_changes_spectrum_but_bounded() {
        let mut f = FormantShifter::new();
        f.prepare(48000.0, 512);
        f.set_param("ratio", 1.25);
        // Feed a harmonic signal with multiple overtones so spectral warping acts on it.
        let mut phase = 0.0f32;
        let mut buf = vec![0.0f32; 4096];
        for s in buf.iter_mut() {
            *s = (phase * 2.0 * PI).sin() * 0.25 + (phase * 6.0 * PI).sin() * 0.15;
            phase = (phase + 220.0 / 48000.0).fract();
        }
        f.process(&mut buf);
        assert!(buf.iter().all(|v| v.is_finite() && v.abs() < 2.0));
        assert!(buf[2048..].iter().any(|v| v.abs() > 0.05));
    }
}
