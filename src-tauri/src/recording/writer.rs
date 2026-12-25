//! File writers for recorded audio.
//!
//! WAV (16/24-bit PCM and 32-bit float) is implemented with `hound` and is the
//! always-available path. Lossy/lossless compressed containers (FLAC/MP3/OGG)
//! need an *encoder* crate; none is bundled, so those requests return a typed
//! [`VomicError::Unsupported`] while still producing a WAV file — never a
//! silent failure.

use crate::error::{Result, VomicError};
use crate::types::AudioFormat;
use hound::{SampleFormat, WavSpec, WavWriter};
use std::fs::File;
use std::io::BufWriter;
use std::path::{Path, PathBuf};

/// A streaming WAV writer over an owned, buffered file.
pub struct WavSink {
    writer: WavWriter<BufWriter<File>>,
    bits: u16,
    frames: u64,
    channels: u16,
}

impl WavSink {
    /// Create a WAV sink at `path` with the requested PCM configuration.
    pub fn create(path: &Path, sample_rate: u32, channels: u16, bits: u16) -> Result<Self> {
        let spec = WavSpec {
            channels,
            sample_rate,
            bits_per_sample: match bits {
                16 => 16,
                24 => 24,
                32 => 32,
                _ => 24,
            },
            sample_format: if bits == 32 {
                SampleFormat::Float
            } else {
                SampleFormat::Int
            },
        };
        let writer = WavWriter::create(path, spec)
            .map_err(|e| VomicError::Io(format!("wav create: {e}")))?;
        Ok(Self {
            writer,
            bits,
            frames: 0,
            channels,
        })
    }

    /// Append a mono block (replicated across channels).
    pub fn write_mono(&mut self, block: &[f32]) -> Result<()> {
        match self.bits {
            16 => {
                for &s in block {
                    let v = (s.clamp(-1.0, 1.0) * i16::MAX as f32) as i16;
                    for _ in 0..self.channels {
                        self.writer
                            .write_sample(v)
                            .map_err(|e| VomicError::Io(e.to_string()))?;
                    }
                    self.frames += 1;
                }
            }
            32 => {
                for &s in block {
                    for _ in 0..self.channels {
                        self.writer
                            .write_sample(s)
                            .map_err(|e| VomicError::Io(e.to_string()))?;
                    }
                    self.frames += 1;
                }
            }
            _ => {
                // 24-bit: hound stores i32 with 24 valid bits
                const MAX24: f32 = 8_388_607.0;
                for &s in block {
                    let v = (s.clamp(-1.0, 1.0) * MAX24) as i32;
                    for _ in 0..self.channels {
                        self.writer
                            .write_sample(v)
                            .map_err(|e| VomicError::Io(e.to_string()))?;
                    }
                    self.frames += 1;
                }
            }
        }
        Ok(())
    }

    /// Flush and finalize the file; returns the frame count.
    pub fn finalize(self) -> Result<u64> {
        let frames = self.frames;
        // `finalize` writes the RIFF/data sizes and flushes the inner writer.
        self.writer
            .finalize()
            .map_err(|e| VomicError::Io(format!("wav finalize: {e}")))?;
        Ok(frames)
    }
}

/// Canonical output path for a recording.
pub fn output_path(directory: &Path, stem: &str, format: AudioFormat) -> PathBuf {
    directory.join(format!("{stem}.{}", format.extension()))
}

/// Report whether a container can be written natively.
pub fn is_supported(format: AudioFormat) -> bool {
    matches!(format, AudioFormat::Wav)
}

/// Error used when a non-WAV container is requested.
pub fn unsupported_error(format: AudioFormat) -> VomicError {
    VomicError::Unsupported(format!(
        "{} encoding is not available in this build; WAV (16/24-bit PCM or 32-bit float) \
         is written instead. Install an encoder backend to enable {} export.",
        format.extension().to_uppercase(),
        format.extension().to_uppercase()
    ))
}
