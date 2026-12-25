//! Waveform peak computation, sample-range trimming and filename templating.

use crate::error::{Result, VomicError};
use crate::types::{AudioFormat, RecordingOptions};
use crate::util;
use hound::WavReader;
use std::path::{Path, PathBuf};

/// Number of decimated points stored for UI rendering.
pub const PEAK_POINTS: usize = 2048;

/// A streaming peak accumulator built during recording.
pub struct PeakAccumulator {
    peaks: Vec<f32>,
    current: f32,
    bucket: usize,
    count_in_bucket: usize,
}

impl PeakAccumulator {
    /// Bucket size (in samples) that yields ~[`PEAK_POINTS`] over `total`.
    pub fn new(estimated_total: usize) -> Self {
        let bucket = (estimated_total / PEAK_POINTS).max(1);
        Self {
            peaks: Vec::with_capacity(PEAK_POINTS + 1),
            current: 0.0,
            bucket,
            count_in_bucket: 0,
        }
    }

    #[inline]
    pub fn push(&mut self, sample: f32) {
        let a = sample.abs();
        if a > self.current {
            self.current = a;
        }
        self.count_in_bucket += 1;
        if self.count_in_bucket >= self.bucket {
            self.peaks.push(self.current);
            self.current = 0.0;
            self.count_in_bucket = 0;
        }
    }

    /// Finish and return the (possibly downsampled) peaks vector.
    pub fn finish(mut self) -> Vec<f32> {
        if self.count_in_bucket > 0 {
            self.peaks.push(self.current);
        }
        downsample(&self.peaks, PEAK_POINTS)
    }
}

/// Reduce a peaks vector to at most `target` points by max-pooling.
pub fn downsample(peaks: &[f32], target: usize) -> Vec<f32> {
    if peaks.len() <= target {
        return peaks.to_vec();
    }
    let ratio = peaks.len() as f32 / target as f32;
    (0..target)
        .map(|i| {
            let start = (i as f32 * ratio) as usize;
            let end = (((i + 1) as f32 * ratio) as usize).min(peaks.len());
            peaks[start..end.max(start + 1)]
                .iter()
                .copied()
                .fold(0.0f32, |m, v| m.max(v))
        })
        .collect()
}

/// Read a WAV and compute its peak envelope.
pub fn compute_peaks(path: &Path) -> Result<Vec<f32>> {
    let reader = WavReader::open(path).map_err(|e| VomicError::Io(format!("open wav: {e}")))?;
    let spec = reader.spec();
    let total = reader.len() as usize / spec.channels as usize;
    let mut acc = PeakAccumulator::new(total.max(1));
    match spec.sample_format {
        hound::SampleFormat::Int => {
            let max = (1i64 << (spec.bits_per_sample - 1)) as f32;
            for s in reader.into_samples::<i32>() {
                let v = s.map_err(|e| VomicError::Io(e.to_string()))? as f32 / max;
                acc.push(v);
            }
        }
        hound::SampleFormat::Float => {
            for s in reader.into_samples::<f32>() {
                let v = s.map_err(|e| VomicError::Io(e.to_string()))?;
                acc.push(v);
            }
        }
    }
    Ok(acc.finish())
}

/// Trim `src` to the sample range implied by `start_ms..end_ms`, writing `dst`.
/// Returns the number of frames written.
pub fn trim(src: &Path, dst: &Path, start_ms: f64, end_ms: f64) -> Result<u64> {
    let mut reader = WavReader::open(src).map_err(|e| VomicError::Io(format!("open wav: {e}")))?;
    let spec = reader.spec();
    let ch = spec.channels as usize;
    let sr = spec.sample_rate as f64;
    let start_frame = ((start_ms / 1000.0) * sr).max(0.0) as usize;
    let end_frame = if end_ms <= start_ms {
        reader.len() as usize / ch
    } else {
        ((end_ms / 1000.0) * sr) as usize
    };
    let start_sample = start_frame * ch;
    let end_sample = (end_frame * ch).min(reader.len() as usize);

    let mut writer = hound::WavWriter::create(
        dst,
        hound::WavSpec {
            channels: spec.channels,
            sample_rate: spec.sample_rate,
            bits_per_sample: spec.bits_per_sample,
            sample_format: spec.sample_format,
        },
    )
    .map_err(|e| VomicError::Io(format!("wav create: {e}")))?;

    let mut written = 0u64;
    match spec.sample_format {
        hound::SampleFormat::Int => {
            let samples: Vec<i32> = reader
                .samples::<i32>()
                .skip(start_sample)
                .take(end_sample.saturating_sub(start_sample))
                .collect::<std::result::Result<_, _>>()
                .map_err(|e| VomicError::Io(e.to_string()))?;
            for s in samples {
                writer.write_sample(s).map_err(|e| VomicError::Io(e.to_string()))?;
            }
            written = (reader.len() as usize / ch) as u64;
        }
        hound::SampleFormat::Float => {
            let samples: Vec<f32> = reader
                .samples::<f32>()
                .skip(start_sample)
                .take(end_sample.saturating_sub(start_sample))
                .collect::<std::result::Result<_, _>>()
                .map_err(|e| VomicError::Io(e.to_string()))?;
            for s in samples {
                writer.write_sample(s).map_err(|e| VomicError::Io(e.to_string()))?;
            }
        }
    }
    writer.finalize().map_err(|e| VomicError::Io(e.to_string()))?;
    let frames_in_range = (end_sample.saturating_sub(start_sample) / ch) as u64;
    let _ = written;
    Ok(frames_in_range)
}

/// Expand a filename template like `vomic-{date}-{time}` using the current
/// time. Unknown placeholders are left untouched.
pub fn expand_template(template: &str, effect_id: Option<&str>) -> String {
    let now = util::now_iso();
    // ISO "2026-12-14T22:00:00.000Z" → date/time pieces
    let date = now.get(0..10).unwrap_or("0000-00-00").to_string();
    let time = now
        .get(11..19)
        .unwrap_or("00-00-00")
        .replace(':', "-")
        .to_string();
    let stamp = now
        .get(0..19)
        .unwrap_or("")
        .replace([':', 'T'], "-")
        .to_string();
    let mut out = template
        .replace("{date}", &date)
        .replace("{time}", &time)
        .replace("{stamp}", &stamp);
    if let Some(id) = effect_id {
        out = out.replace("{effect}", id);
    }
    util::sanitize_filename(&out)
}

/// Resolve the directory and filename for a new recording.
pub fn resolve_target(
    opts: &RecordingOptions,
    default_dir: &Path,
    effect_id: Option<&str>,
) -> Result<PathBuf> {
    let dir = match &opts.directory {
        Some(d) if !d.is_empty() => PathBuf::from(d),
        _ => default_dir.to_path_buf(),
    };
    std::fs::create_dir_all(&dir)?;
    let stem = expand_template(&opts.filename_template, effect_id);
    Ok(output_path_checked(&dir, &stem, opts.format))
}

fn output_path_checked(dir: &Path, stem: &str, format: AudioFormat) -> PathBuf {
    let mut path = dir.join(format!("{stem}.{}", format.extension()));
    let mut n = 1;
    while path.exists() {
        path = dir.join(format!("{stem}-{n}.{}", format.extension()));
        n += 1;
    }
    path
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn template_expansion() {
        let s = expand_template("vomic-{date}-{time}", Some("robot"));
        assert!(s.starts_with("vomic-"));
        assert!(!s.contains('{'));
    }

    #[test]
    fn downsample_caps_length() {
        let peaks: Vec<f32> = (0..10_000).map(|i| i as f32 / 10_000.0).collect();
        let out = downsample(&peaks, 512);
        assert_eq!(out.len(), 512);
    }
}
