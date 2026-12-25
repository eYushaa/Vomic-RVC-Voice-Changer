//! Audio subsystem: device enumeration, the realtime engine, analysis,
//! resampling and virtual-mic routing.
//!
//! [`engine::AudioEngineHandle`] is the single entry point the command layer
//! uses. Everything it exposes is lock-free or mutex-guarded but NEVER called
//! from the CPAL callback.

pub mod analysis;
pub mod devices;
pub mod engine;
pub mod meter;
pub mod playout;
pub mod resample;
pub mod rvc_stream;
pub mod virtual_mic;
#[cfg(windows)]
mod wasapi_out;

pub use engine::{AudioEngineHandle, EngineStatus};
pub use virtual_mic::{VirtualMic, VirtualMicRouter, VirtualMicStatus};
