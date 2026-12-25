//! Recording subsystem: background writer thread, WAV/lossy writers, waveform
//! peaks, trimming and export.

pub mod export;
pub mod recorder;
pub mod waveform;
pub mod writer;

pub use recorder::{OutputFormat, Recorder};
