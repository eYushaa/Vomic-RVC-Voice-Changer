//! RVC (Retrieval-based Voice Conversion) subsystem.
//!
//! * [`models`] — safe, non-executing import/validation of `.pth`/`.index`.
//! * [`sidecar`] — the Python inference service client + wire protocol.
//! * [`hardware`] — CUDA/CPU probe and preset recommendation.
//! * [`python`] — finds the interpreter to run it with.
//! * [`setup`] — installs that interpreter with PyTorch when there is none.
//! * [`perf`] — the periodic performance monitor.
//!
//! matches frontend contract in src/core/audio/tauri-bridge.ts

pub mod hardware;
pub mod models;
pub mod perf;
pub mod python;
pub mod setup;
pub mod sidecar;

pub use sidecar::{RvcClient, SidecarAvailability, SidecarStatusReport};
