//! WAV export with optional sample-rate conversion and bit-depth re-encoding.

use crate::audio::resample::resample;
use crate::error::{Result, VomicError};
use hound::{SampleFormat, WavReader, WavSpec, WavWriter};
use std::path::Path;

/// Read `src`, resample to `target_rate`, and write `dst` with `bit_depth`.
pub fn export_wav(src: &Path, dst: &Path, bit_depth: u16, target_rate: u32) -> Result<()> {
    let mut reader = WavReader::open(src).map_err(|e| VomicError::Io(format!("open: {e}")))?;
    let spec = reader.spec();
    let ch = spec.channels as usize;

    // decode to interleaved f32
    let mut samples: Vec<f32> = Vec::new();
    match spec.sample_format {
        SampleFormat::Int => {
            let max = (1i64 << (spec.bits_per_sample - 1)) as f32;
            for s in reader.samples::<i32>() {
                samples.push(s.map_err(|e| VomicError::Io(e.to_string()))? as f32 / max);
            }
        }
        SampleFormat::Float => {
            for s in reader.samples::<f32>() {
                samples.push(s.map_err(|e| VomicError::Io(e.to_string()))?);
            }
        }
    }

    let out_rate = if target_rate == 0 { spec.sample_rate } else { target_rate };
    let out_samples = if out_rate != spec.sample_rate {
        // resample each channel independently, then re-interleave
        let mut deinterleaved: Vec<Vec<f32>> = vec![Vec::with_capacity(samples.len() / ch); ch];
        for (i, &s) in samples.iter().enumerate() {
            deinterleaved[i % ch].push(s);
        }
        let mut converted: Vec<Vec<f32>> = Vec::with_capacity(ch);
        for chan in &deinterleaved {
            converted.push(resample(chan, spec.sample_rate, out_rate)?);
        }
        let frames = converted.iter().map(|c| c.len()).min().unwrap_or(0);
        let mut inter = Vec::with_capacity(frames * ch);
        for f in 0..frames {
            for chan in &converted {
                inter.push(chan[f]);
            }
        }
        inter
    } else {
        samples
    };

    let spec_out = WavSpec {
        channels: spec.channels,
        sample_rate: out_rate,
        bits_per_sample: match bit_depth {
            16 => 16,
            24 => 24,
            32 => 32,
            _ => 24,
        },
        sample_format: if bit_depth == 32 {
            SampleFormat::Float
        } else {
            SampleFormat::Int
        },
    };
    let mut writer = WavWriter::create(dst, spec_out)
        .map_err(|e| VomicError::Io(format!("wav create: {e}")))?;

    match spec_out.sample_format {
        SampleFormat::Float => {
            for s in out_samples {
                writer
                    .write_sample(s.clamp(-1.0, 1.0))
                    .map_err(|e| VomicError::Io(e.to_string()))?;
            }
        }
        SampleFormat::Int => {
            let bits = spec_out.bits_per_sample;
            for s in out_samples {
                let v = s.clamp(-1.0, 1.0);
                if bits == 16 {
                    let q = (v * i16::MAX as f32) as i16;
                    writer.write_sample(q).map_err(|e| VomicError::Io(e.to_string()))?;
                } else {
                    const MAX24: f32 = 8_388_607.0;
                    let q = (v * MAX24) as i32;
                    writer.write_sample(q).map_err(|e| VomicError::Io(e.to_string()))?;
                }
            }
        }
    }
    writer.finalize().map_err(|e| VomicError::Io(e.to_string()))?;
    Ok(())
}
