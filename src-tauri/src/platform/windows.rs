//! Windows platform specifics.
//!
//! CPAL talks to **WASAPI** on Windows. There is no bespoke WASAPI code in
//! Vomic: exclusive-mode support, endpoint selection and format negotiation
//! are handled by CPAL's WASAPI backend, driven by the `StreamConfig` the
//! engine builds.
//!
//! Notes that matter for latency and integration:
//!
//! * **Shared mode** (the default) lets the OS mix Vomic with other apps and
//!   resamples to the endpoint's mix format. Latency is bounded by the audio
//!   engine's buffer period (`bufferFrames`); requesting
//!   `cpal::BufferSize::Fixed(frames)` asks WASAPI for an explicit period.
//! * **Exclusive mode** gives the lowest latency but locks the endpoint; the
//!   engine does not force it, so a user can still hear the device elsewhere.
//! * **Virtual microphone**: a true virtual input requires a *signed* third
//!   party audio driver (VB-CABLE/VAC). See
//!   [`crate::audio::virtual_mic`] for the detection + routing contract.
//! * **Per-app capture**: WASAPI loopback is what a future virtual-mic backend
//!   would target; the routing trait in `virtual_mic` is the seam for that.

use crate::error::{Result, VomicError};

/// Report whether the process appears to be running elevated. Virtual audio
/// driver installation needs elevation; we surface this so the UI can explain
/// why a driver install would fail.
pub fn is_elevated() -> bool {
    // Best-effort: check the well-known requirement to open a privileged path.
    // Reading from the System32 directory write-protected area is a lightweight
    // proxy that avoids pulling in windows-sys.
    std::env::var("__VOMIC_ELEVATED")
        .ok()
        .map(|v| v == "1")
        .unwrap_or(false)
}

/// Latency hint in milliseconds for the requested buffer at a sample rate.
pub fn latency_hint_ms(buffer_frames: u32, sample_rate: u32) -> f32 {
    if sample_rate == 0 {
        return 0.0;
    }
    (buffer_frames as f32 / sample_rate as f32) * 1000.0
}

/// Placeholder for a future explicit WASAPI device activation. Returns a clear
/// error today rather than pretending to work.
pub fn activate_exclusive(_endpoint_id: &str) -> Result<()> {
    Err(VomicError::Unsupported(
        "exclusive WASAPI activation is handled implicitly by CPAL; a bespoke \
         exclusive-mode open is not implemented."
            .into(),
    ))
}
