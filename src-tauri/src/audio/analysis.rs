//! Realtime analysis producing [`AudioAnalysisSnapshot`].
//!
//! Runs on the processing thread. A Hann-windowed FFT (512-point) yields the
//! spectrum; energy is aggregated into 16 log-spaced bands (0..1 after
//! perceptual mapping). A ring of the most recent samples is downsampled to a
//! ~64-point waveform. RMS/peak use the shared meter ballistics, and a decaying
//! per-band peak-hold drives the UI's slow-moving caps.
//!
//! matches frontend contract in src/core/audio/tauri-bridge.ts

use crate::audio::meter::{measure, ClipDetector, MeterSmoother, PeakHold};
use crate::types::AudioAnalysisSnapshot;
use crate::util::monotonic_ms;
use rustfft::{num_complex::Complex32, FftPlanner};
use std::f32::consts::PI;
use std::sync::Arc;

pub const BANDS: usize = 16;
pub const WAVEFORM_POINTS: usize = 64;
const FFT_SIZE: usize = 512;

pub struct Analyzer {
    fft: Arc<dyn rustfft::Fft<f32>>,
    window: Vec<f32>,
    frame: Vec<Complex32>,
    /// Rolling input for FFT/waveform, sized to the largest block we accept.
    ring: Vec<f32>,
    ring_len: usize,
    ring_fill: usize,
    write: usize,
    smoother: MeterSmoother,
    peak_hold: [PeakHold; BANDS],
    band_hold: [f32; BANDS],
    clips: ClipDetector,
    band_edges: [usize; BANDS + 1],
    #[allow(dead_code)]
    sample_rate: f32,
    sensitivity: f32,
}

impl Analyzer {
    pub fn new(sample_rate: f32) -> Self {
        let mut planner = FftPlanner::<f32>::new();
        let fft = planner.plan_fft_forward(FFT_SIZE);
        let window = (0..FFT_SIZE)
            .map(|i| 0.5 - 0.5 * (2.0 * PI * i as f32 / FFT_SIZE as f32).cos())
            .collect::<Vec<_>>();
        let ring_len = FFT_SIZE * 2;
        Self {
            fft,
            window,
            frame: vec![Complex32::default(); FFT_SIZE],
            ring: vec![0.0; ring_len],
            ring_len,
            ring_fill: 0,
            write: 0,
            smoother: MeterSmoother::new(sample_rate),
            peak_hold: std::array::from_fn(|_| PeakHold::new(sample_rate, 400.0)),
            band_hold: [0.0; BANDS],
            clips: ClipDetector::new(),
            band_edges: compute_band_edges(sample_rate),
            sample_rate,
            sensitivity: 1.0,
        }
    }

    pub fn set_sensitivity(&mut self, s: f32) {
        self.sensitivity = s.clamp(0.1, 4.0);
    }

    pub fn reset(&mut self) {
        self.ring.fill(0.0);
        self.ring_fill = 0;
        self.write = 0;
        self.smoother.reset();
        self.clips = ClipDetector::new();
        for p in &mut self.peak_hold {
            p.reset();
        }
        self.band_hold = [0.0; BANDS];
    }

    /// Feed a processed mono block and return a fresh snapshot.
    pub fn analyze(&mut self, block: &[f32]) -> AudioAnalysisSnapshot {
        // update rolling ring
        for &s in block {
            self.ring[self.write] = s;
            self.write = (self.write + 1) % self.ring_len;
        }
        self.ring_fill = (self.ring_fill + block.len()).min(self.ring_len);

        let level = self.smoother.push(measure(block));
        self.clips.update(level.peak);

        // FFT over the most recent FFT_SIZE samples
        self.fill_frame();
        self.fft.process(&mut self.frame);

        let bins = FFT_SIZE / 2 + 1;
        let mut mags = [0.0f32; FFT_SIZE / 2 + 1];
        for k in 0..bins {
            mags[k] = self.frame[k].norm() / (FFT_SIZE as f32 * 0.5);
        }

        // aggregate into log-spaced bands (perceptual normalization)
        let mut bands = [0.0f32; BANDS];
        for b in 0..BANDS {
            let lo = self.band_edges[b];
            let hi = self.band_edges[b + 1].max(lo + 1);
            let slice = &mags[lo..hi.min(bins)];
            let mut sum = 0.0f32;
            for &m in slice {
                sum += m * m;
            }
            let count = slice.len();
            let rms = if count > 0 {
                (sum / count as f32).sqrt()
            } else {
                0.0
            };
            // map to 0..1 with a gentle log curve; sensitivity scales it
            let v = (rms * 4.0 * self.sensitivity).clamp(0.0, 1.0);
            bands[b] = v;
        }

        // per-band peak-hold with decay
        let mut peak_hold = [0.0f32; BANDS];
        for b in 0..BANDS {
            let held = self.peak_hold[b].update(bands[b], block.len().max(1));
            self.band_hold[b] = self.band_hold[b].max(bands[b]).min(1.0);
            if held >= self.band_hold[b] {
                self.band_hold[b] = held;
            } else {
                self.band_hold[b] *= 0.999;
            }
            peak_hold[b] = self.band_hold[b].clamp(0.0, 1.0);
        }

        // waveform: 64 points decimated from the ring
        let waveform = self.waveform();

        AudioAnalysisSnapshot {
            rms: level.rms.clamp(0.0, 1.0),
            peak: level.peak.clamp(0.0, 1.0),
            clipping: self.clips.take(),
            bands: bands.to_vec(),
            waveform,
            peak_hold: peak_hold.to_vec(),
            timestamp_ms: monotonic_ms(),
        }
    }

    fn fill_frame(&mut self) {
        let available = self.ring_fill.min(FFT_SIZE);
        for i in 0..FFT_SIZE {
            // newest sample is at write-1
            let idx = (self.write + self.ring_len - FFT_SIZE + i) % self.ring_len;
            let s = if i < FFT_SIZE - available { 0.0 } else { self.ring[idx] };
            self.frame[i] = Complex32::new(s * self.window[i], 0.0);
        }
    }

    fn waveform(&self) -> Vec<f32> {
        let mut out = Vec::with_capacity(WAVEFORM_POINTS);
        let span = FFT_SIZE;
        let chunk = (span / WAVEFORM_POINTS).max(1);
        for p in 0..WAVEFORM_POINTS {
            let start = p * chunk;
            let mut peak = 0.0f32;
            for j in 0..chunk {
                let idx = (self.write + self.ring_len - span + start + j) % self.ring_len;
                let a = self.ring[idx];
                if a.abs() > peak.abs() {
                    peak = a;
                }
            }
            out.push(peak.clamp(-1.0, 1.0));
        }
        out
    }
}

/// Log-spaced FFT-bin edges for 16 bands spanning 20 Hz .. 20 kHz.
fn compute_band_edges(sample_rate: f32) -> [usize; BANDS + 1] {
    let nyquist = sample_rate * 0.5;
    let f_min = 20.0f32;
    let f_max = (nyquist * 0.92).min(20000.0);
    let bin_hz = sample_rate / FFT_SIZE as f32;
    let mut edges = [0usize; BANDS + 1];
    for (i, edge) in edges.iter_mut().enumerate() {
        let t = i as f32 / BANDS as f32;
        let f = f_min * (f_max / f_min).powf(t);
        let bin = (f / bin_hz).round() as usize;
        *edge = bin.min(FFT_SIZE / 2);
    }
    // ensure strictly increasing edges
    for i in 1..edges.len() {
        if edges[i] <= edges[i - 1] {
            edges[i] = edges[i - 1] + 1;
        }
    }
    edges
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn snapshot_shapes_match_contract() {
        let mut a = Analyzer::new(48000.0);
        let buf = vec![0.1f32; 512];
        let snap = a.analyze(&buf);
        assert_eq!(snap.bands.len(), BANDS);
        assert_eq!(snap.waveform.len(), WAVEFORM_POINTS);
        assert_eq!(snap.peak_hold.len(), BANDS);
        assert!(snap.rms >= 0.0 && snap.peak >= 0.0);
    }

    #[test]
    fn tone_energy_lands_in_a_band() {
        let mut a = Analyzer::new(48000.0);
        let mut phase = 0.0f32;
        let mut snap = AudioAnalysisSnapshot {
            rms: 0.0,
            peak: 0.0,
            clipping: false,
            bands: vec![],
            waveform: vec![],
            peak_hold: vec![],
            timestamp_ms: 0.0,
        };
        for _ in 0..20 {
            let buf: Vec<f32> = (0..512)
                .map(|_| {
                    let v = (phase * 2.0 * PI).sin() * 0.5;
                    phase = (phase + 1000.0 / 48000.0).fract();
                    v
                })
                .collect();
            snap = a.analyze(&buf);
        }
        assert!(snap.peak > 0.1, "peak {}", snap.peak);
        // some band should carry energy
        assert!(snap.bands.iter().any(|&b| b > 0.05));
    }
}
