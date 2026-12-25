//! Metering helpers: RMS/peak/true-peak bookkeeping and peak-hold.
//!
//! These run on the processing thread (never the CPAL callback). They are
//! pure math over a block with no allocation.

/// RMS + peak over a block.
#[derive(Debug, Clone, Copy, Default)]
pub struct BlockLevel {
    pub rms: f32,
    pub peak: f32,
}

/// Compute block RMS and absolute peak.
pub fn measure(buf: &[f32]) -> BlockLevel {
    if buf.is_empty() {
        return BlockLevel::default();
    }
    let mut sum = 0.0f64;
    let mut peak = 0.0f32;
    for &s in buf {
        sum += (s as f64) * (s as f64);
        let a = s.abs();
        if a > peak {
            peak = a;
        }
    }
    BlockLevel {
        rms: (sum / buf.len() as f64).sqrt() as f32,
        peak,
    }
}

/// Tracks a decaying peak-hold with a configurable release.
pub struct PeakHold {
    hold: f32,
    decay: f32,
}

impl PeakHold {
    pub fn new(sample_rate: f32, decay_ms: f32) -> Self {
        let decay = (-1.0 / ((decay_ms.max(1.0) / 1000.0) * sample_rate)).exp();
        Self { hold: 0.0, decay }
    }

    /// Feed a block peak; returns the current held value.
    #[inline]
    pub fn update(&mut self, block_peak: f32, samples: usize) -> f32 {
        if block_peak > self.hold {
            self.hold = block_peak;
        } else {
            self.hold *= self.decay.powi(samples as i32);
        }
        self.hold
    }

    pub fn reset(&mut self) {
        self.hold = 0.0;
    }
}

/// Clipping detector with a sticky flag cleared on read.
pub struct ClipDetector {
    active: bool,
}

impl ClipDetector {
    pub fn new() -> Self {
        Self { active: false }
    }

    #[inline]
    pub fn update(&mut self, block_peak: f32) {
        if block_peak >= 0.999 {
            self.active = true;
        }
    }

    /// Read and clear the clip flag.
    pub fn take(&mut self) -> bool {
        let v = self.active;
        self.active = false;
        v
    }
}

impl Default for ClipDetector {
    fn default() -> Self {
        Self::new()
    }
}

/// Block-rate meter smoothing for display.
///
/// The analysis pipeline calls this once per processed block (~5–20 ms), not
/// per sample, so the ballistics must be expressed relative to that cadence:
/// a ~40 % attack per block and a ~12 % release per block approximate the
/// spec's 20–50 ms attack / 150–300 ms release at a typical block rate, and
/// crucially they actually *converge* (a per-sample pole applied per block
/// would take seconds to reach steady state).
pub struct MeterSmoother {
    rms: f32,
    peak: f32,
    attack: f32,
    release: f32,
}

impl MeterSmoother {
    pub fn new(_sample_rate: f32) -> Self {
        Self {
            rms: 0.0,
            peak: 0.0,
            attack: 0.4,
            release: 0.12,
        }
    }

    #[inline]
    pub fn push(&mut self, level: BlockLevel) -> BlockLevel {
        let a = self.attack;
        let r = self.release;
        self.rms += if level.rms > self.rms {
            (level.rms - self.rms) * a
        } else {
            (level.rms - self.rms) * r
        };
        self.peak += if level.peak > self.peak {
            (level.peak - self.peak) * a
        } else {
            (level.peak - self.peak) * r
        };
        BlockLevel {
            rms: self.rms,
            peak: self.peak,
        }
    }

    pub fn reset(&mut self) {
        self.rms = 0.0;
        self.peak = 0.0;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rms_of_dc_is_magnitude() {
        let lv = measure(&[0.5f32; 100]);
        assert!((lv.rms - 0.5).abs() < 1e-4);
        assert!((lv.peak - 0.5).abs() < 1e-4);
    }

    #[test]
    fn clip_detects_fullscale() {
        let mut c = ClipDetector::new();
        c.update(1.0);
        assert!(c.take());
        assert!(!c.take());
    }
}
