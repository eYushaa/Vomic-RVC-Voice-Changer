//! Sample-rate conversion via rubato.
//!
//! Used so the capture rate, DSP rate, output rate and the RVC inference rate
//! (16 k / 40 k / 48 k) can all differ. Two helpers are provided:
//!   * [`resample`]  — one-shot, for offline work (export, sidecar I/O).
//!   * [`StreamResampler`] — block-streaming, for the audio path.

use crate::error::{Result, VomicError};
use rubato::{
    Resampler, SincFixedIn, SincInterpolationParameters, SincInterpolationType, WindowFunction,
};

fn sinc_params() -> SincInterpolationParameters {
    SincInterpolationParameters {
        sinc_len: 128,
        f_cutoff: 0.95,
        oversampling_factor: 128,
        interpolation: SincInterpolationType::Cubic,
        window: WindowFunction::BlackmanHarris2,
    }
}

/// One-shot mono resample from `from_rate` to `to_rate`.
pub fn resample(input: &[f32], from_rate: u32, to_rate: u32) -> Result<Vec<f32>> {
    if from_rate == to_rate || input.is_empty() {
        return Ok(input.to_vec());
    }
    let ratio = to_rate as f64 / from_rate as f64;
    let chunk = input.len().max(32);
    let mut r = SincFixedIn::<f32>::new(ratio, 1.1, sinc_params(), chunk, 1)
        .map_err(|e| VomicError::Audio(format!("resampler init: {e}")))?;
    let waves = vec![input.to_vec()];
    let out = r
        .process(&waves, None)
        .map_err(|e| VomicError::Audio(format!("resample: {e}")))?;
    Ok(out.into_iter().next().unwrap_or_default())
}

/// Block-streaming mono resampler with a fixed internal chunk.
pub struct StreamResampler {
    inner: SincFixedIn<f32>,
    pending_in: Vec<f32>,
    chunk: usize,
    ratio: f64,
}

impl StreamResampler {
    pub fn new(from_rate: u32, to_rate: u32, chunk: usize) -> Result<Self> {
        let ratio = to_rate as f64 / from_rate.max(1) as f64;
        let chunk = chunk.max(32);
        let inner = SincFixedIn::<f32>::new(ratio, 1.1, sinc_params(), chunk, 1)
            .map_err(|e| VomicError::Audio(format!("resampler init: {e}")))?;
        Ok(Self {
            inner,
            pending_in: Vec::with_capacity(chunk * 2),
            chunk,
            ratio,
        })
    }

    pub fn ratio(&self) -> f64 {
        self.ratio
    }

    /// Push input samples; returns whatever output is currently available.
    pub fn push(&mut self, input: &[f32], out: &mut Vec<f32>) -> Result<()> {
        out.clear();
        self.pending_in.extend_from_slice(input);
        while self.pending_in.len() >= self.chunk {
            let block: Vec<f32> = self.pending_in.drain(..self.chunk).collect();
            let waves = vec![block];
            let res = self
                .inner
                .process(&waves, None)
                .map_err(|e| VomicError::Audio(format!("resample: {e}")))?;
            if let Some(ch) = res.into_iter().next() {
                out.extend_from_slice(&ch);
            }
        }
        Ok(())
    }

    pub fn reset(&mut self) {
        self.pending_in.clear();
        self.inner.reset();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn one_shot_changes_length() {
        let input = vec![0.1f32; 4800];
        let out = resample(&input, 48000, 16000).unwrap();
        // 3x decimation → roughly one third the samples
        assert!(out.len() < 2000 && out.len() > 1200, "{}", out.len());
    }

    #[test]
    fn same_rate_is_identity() {
        let input = vec![0.2f32; 100];
        let out = resample(&input, 48000, 48000).unwrap();
        assert_eq!(out.len(), 100);
    }
}
