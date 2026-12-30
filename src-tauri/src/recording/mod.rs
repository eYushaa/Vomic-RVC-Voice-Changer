//! Recording subsystem: background writer thread, waveform peaks, and the other
//! formats, trimming and export.

pub mod convert;
pub mod recorder;
pub mod waveform;
#[cfg(windows)]
mod windows_encoder;
pub mod writer;

pub use recorder::{OutputFormat, Recorder};
