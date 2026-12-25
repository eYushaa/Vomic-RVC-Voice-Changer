//! Virtual microphone routing.
//!
//! ## External prerequisite (documented, not bundled)
//!
//! A *true* virtual microphone — an endpoint other applications see as an input
//! that receives Vomic's processed audio — requires a **signed virtual audio
//! driver** (VB-Audio Virtual Cable, Virtual Audio Cable, or a custom signed
//! WASAPI driver). Vomic cannot install or bundle one.
//!
//! ## What this module actually does
//!
//! 1. If a device named like a virtual cable ("Vomic Virtual Microphone",
//!    "VB-CABLE", …) is present, [`VirtualMicRouter`] targets it as the output
//!    device; other apps can capture that endpoint as their microphone.
//! 2. If none is present, the router reports [`VirtualMicStatus::Unavailable`]
//!    with a clear message so the UI can explain the requirement, and the
//!    engine continues in monitoring/recording mode.
//!
//! The router itself only *describes* the target; the engine owns the ring the
//! output stream drains. Keeping routing behind a trait lets a future signed
//! driver backend drop in without touching the engine.

use crate::audio::devices::find_virtual_mic_output;
use crate::types::AudioBackend;

/// Status surfaced to the UI for the virtual-mic feature.
#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub enum VirtualMicStatus {
    /// A virtual endpoint was detected and is being targeted.
    Active {
        #[serde(rename = "deviceId")]
        device_id: String,
    },
    /// No virtual endpoint found; a signed driver is required.
    Unavailable { reason: String },
    /// Feature disabled by the user.
    Disabled,
}

/// Anything that can accept processed audio destined for a virtual mic.
pub trait VirtualMic: Send {
    /// Whether the destination is currently available.
    fn status(&self) -> VirtualMicStatus;
    /// Push a mono block to the destination ring. Returns samples accepted.
    fn write(&mut self, block: &[f32]) -> usize;
}

/// Detects a suitable virtual endpoint on the current host.
pub struct VirtualMicRouter {
    device_id: Option<String>,
    backend: AudioBackend,
}

impl VirtualMicRouter {
    /// Detect a virtual cable endpoint on the current host.
    pub fn detect(backend: AudioBackend) -> Self {
        let device_id = find_virtual_mic_output();
        Self { device_id, backend }
    }

    pub fn backend(&self) -> AudioBackend {
        self.backend
    }

    /// The detected target device id, if any.
    pub fn device_id(&self) -> Option<&str> {
        self.device_id.as_deref()
    }

    /// Re-run detection (e.g. after a hotplug event).
    pub fn refresh(&mut self) -> VirtualMicStatus {
        self.device_id = find_virtual_mic_output();
        self.status()
    }

    /// Human-readable status for the UI layer.
    pub fn status(&self) -> VirtualMicStatus {
        match &self.device_id {
            Some(id) => VirtualMicStatus::Active {
                device_id: id.clone(),
            },
            None => VirtualMicStatus::Unavailable {
                reason: "No virtual audio device detected. Install a signed virtual \
                         audio cable (e.g. VB-CABLE) to expose Vomic as a system \
                         microphone. Monitoring and recording work without it."
                    .into(),
            },
        }
    }
}
