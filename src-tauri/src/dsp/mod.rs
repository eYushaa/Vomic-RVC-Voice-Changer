//! DSP foundation: the [`Processor`] trait, parameter helpers, smoothing.
//!
//! Every processor is allocation-free after `prepare()`, processes exactly
//! `buf.len()` f32 samples in place, and exposes `set_param` for live control.
//! The chain never allocates on the audio thread; new processors are built on
//! the control thread and handed over via the crossfader in `chain.rs`.

pub mod autowah;
pub mod biquad;
pub mod bitcrush;
pub mod chain;
pub mod comms;
pub mod delay;
pub mod denoise;
pub mod noise_net;
pub mod distortion;
pub mod dynamics;
pub mod filter_blocks;
pub mod gate;
pub mod modulation;
pub mod pitch;
pub mod pitch_track;
pub mod presets;
pub mod psola;
pub mod reverb;
pub mod ring_mod;
pub mod saturation;
pub mod smoothing;
pub mod spatial;
pub mod sub_synth;
pub mod vocoder;
pub mod whisper;

use crate::types::ProcessorKind;

/// A single realtime DSP block.
///
/// Implementors must not allocate, lock, log, or touch the filesystem inside
/// `process`. `prepare` is the only place allocation is allowed.
pub trait Processor: Send {
    /// Pre-allocate buffers and derive coefficients for a given rate / block.
    fn prepare(&mut self, sample_rate: f32, max_block: usize);
    /// Process a mono (or interleaved) block in place.
    fn process(&mut self, buf: &mut [f32]);
    /// Clear any internal state (tails, filter memory).
    fn reset(&mut self);
    /// Live-update a parameter by id. Unknown ids are ignored.
    fn set_param(&mut self, id: &str, value: f32);
    /// The kind this processor implements (for diagnostics/introspection).
    fn kind(&self) -> ProcessorKind;
}

/// Linearly interpolate a parameter between two bounds, guarding the span.
#[inline]
pub fn lerp(a: f32, b: f32, t: f32) -> f32 {
    a + (b - a) * t
}

/// Map a normalized 0..1 control to a min..max range.
#[inline]
pub fn unit_map(v: f32, min: f32, max: f32) -> f32 {
    min + v.clamp(0.0, 1.0) * (max - min)
}

/// Decibels → linear amplitude.
#[inline]
pub fn db_to_gain(db: f32) -> f32 {
    10f32.powf(db / 20.0)
}

/// Linear amplitude → decibels (with a floor to avoid -inf).
#[inline]
pub fn gain_to_db(gain: f32) -> f32 {
    20.0 * gain.abs().max(1e-9).log10()
}

/// Fast soft-clip (cubic) used inside waveshapers/limiters.
#[inline]
pub fn soft_clip(x: f32) -> f32 {
    if x <= -1.0 {
        -2.0 / 3.0
    } else if x >= 1.0 {
        2.0 / 3.0
    } else {
        x - (x * x * x) / 3.0
    }
}
