//! Device enumeration via CPAL.
//!
//! Produces the exact [`DeviceList`] the frontend expects, including stable
//! `id`/`nativeId` strings, default flags, and the reported native sample rate
//! and channel count where the host exposes them.
//!
//! matches frontend contract in src/core/audio/tauri-bridge.ts

use crate::error::{Result, VomicError};
use crate::types::{AudioBackend, AudioDevice, DeviceKind, DeviceList};
use cpal::traits::{DeviceTrait, HostTrait};

/// Enumerate all input and output devices on the default host.
pub fn list() -> Result<DeviceList> {
    let host = cpal::default_host();
    let backend = backend_of(host.id().name());

    let default_input = host.default_input_device().and_then(|d| d.name().ok());
    let default_output = host.default_output_device().and_then(|d| d.name().ok());

    let describe = |kind, default: Option<String>| {
        let found = found(&host, kind).into_iter();
        found.map(|f| describe(f, kind, default.as_deref())).collect()
    };
    Ok(DeviceList {
        inputs: describe(DeviceKind::Input, default_input),
        outputs: describe(DeviceKind::Output, default_output),
        backend,
    })
}

/// A device's name and, if known, its sample rate and channels.
pub(super) struct Found {
    pub name: String,
    pub format: Option<(u32, u16)>,
}

/// All devices of a kind. CPAL tries out dozens of formats on each to tell which
/// kind it is, which takes a third of a second; Windows knows it anyway.
fn found(host: &cpal::Host, kind: DeviceKind) -> Vec<Found> {
    #[cfg(windows)]
    match super::wasapi_out::endpoints(matches!(kind, DeviceKind::Input)) {
        Ok(found) => return found,
        Err(e) => log::warn!("listing devices the slow way: {e}"),
    }
    let input = matches!(kind, DeviceKind::Input);
    let devices: Vec<cpal::Device> = if input {
        host.input_devices().map(Iterator::collect).unwrap_or_default()
    } else {
        host.output_devices().map(Iterator::collect).unwrap_or_default()
    };
    let format = |d: &cpal::Device| if input { d.default_input_config() } else { d.default_output_config() };
    devices
        .iter()
        .filter_map(|d| {
            let format = format(d).ok().map(|c| (c.sample_rate().0, c.channels()));
            Some(Found { name: d.name().ok()?, format })
        })
        .collect()
}

fn describe(Found { name, format }: Found, kind: DeviceKind, default_name: Option<&str>) -> AudioDevice {
    let id = format!("{}:{}", kind_str(kind), sanitize_id(&name));
    let is_default = default_name.map(|d| d == name).unwrap_or(false);

    AudioDevice {
        id,
        name: name.clone(),
        native_id: name,
        kind,
        is_default,
        sample_rate: format.map(|f| f.0),
        channels: format.map(|f| f.1),
    }
}

fn kind_str(k: DeviceKind) -> &'static str {
    match k {
        DeviceKind::Input => "in",
        DeviceKind::Output => "out",
    }
}

fn sanitize_id(name: &str) -> String {
    name.chars()
        .map(|c| if c.is_ascii_alphanumeric() { c } else { '_' })
        .collect()
}

fn backend_of(host_name: &str) -> AudioBackend {
    let n = host_name.to_ascii_lowercase();
    if n.contains("wasapi") {
        AudioBackend::Wasapi
    } else if n.contains("asio") {
        AudioBackend::Asio
    } else if n.contains("coreaudio") {
        AudioBackend::Coreaudio
    } else {
        AudioBackend::Unknown
    }
}

/// Find a CPAL input device whose name matches `id` (the id we minted) or the
/// human name, falling back to the system default. Used by the engine.
pub fn find_input(id: Option<&str>) -> Result<cpal::Device> {
    let host = cpal::default_host();
    if let Some(want) = id {
        if let Ok(devices) = host.input_devices() {
            for dev in devices {
                if let Ok(name) = dev.name() {
                    if name == want || format!("in:{}", sanitize_id(&name)) == want {
                        return Ok(dev);
                    }
                }
            }
        }
        return Err(VomicError::Device(format!("input device not found: {want}")));
    }
    host.default_input_device()
        .ok_or_else(|| VomicError::Device("no default input device".into()))
}

/// The mirror of [`find_input`] for outputs.
pub fn find_output(id: Option<&str>) -> Result<cpal::Device> {
    let host = cpal::default_host();
    if let Some(want) = id {
        if let Ok(devices) = host.output_devices() {
            for dev in devices {
                if let Ok(name) = dev.name() {
                    if name == want || format!("out:{}", sanitize_id(&name)) == want {
                        return Ok(dev);
                    }
                }
            }
        }
        return Err(VomicError::Device(format!("output device not found: {want}")));
    }
    host.default_output_device()
        .ok_or_else(|| VomicError::Device("no default output device".into()))
}

/// What Windows plays on, unless that is a virtual cable nobody can hear.
pub fn find_speakers() -> Option<cpal::Device> {
    let device = cpal::default_host().default_output_device()?;
    let name = device.name().ok()?;
    if is_virtual_cable(&name) {
        log::warn!("nothing to monitor on: the default output is {name}");
        return None;
    }
    Some(device)
}

/// Names of virtual cables, best first: what is played into them, other apps
/// record as a microphone. Virtual *speakers* such as SteelSeries Sonar are not
/// among them.
const CABLES: [&str; 5] = [
    "vomic virtual",
    "cable input",
    "vb-audio",
    "vb-cable",
    "virtual audio cable",
];

/// Whether playing into the output called `name` reaches other apps' recordings
/// instead of somebody's ears.
pub fn is_virtual_cable(name: &str) -> bool {
    cable_rank(name).is_some()
}

fn cable_rank(name: &str) -> Option<usize> {
    let name = name.to_ascii_lowercase();
    CABLES.iter().position(|cable| name.contains(cable))
}

/// Find a virtual cable, so the engine can act as a microphone if one is
/// installed.
pub fn find_virtual_mic_output() -> Option<String> {
    found(&cpal::default_host(), DeviceKind::Output)
        .into_iter()
        .filter_map(|Found { name, .. }| Some((cable_rank(&name)?, name)))
        .min_by_key(|(rank, _)| *rank)
        .map(|(_, name)| format!("out:{}", sanitize_id(&name)))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_cables_count_as_virtual_microphones() {
        for name in [
            "CABLE Input (VB-Audio Virtual Cable)",
            "Line 1 (Virtual Audio Cable)",
            "Voicemeeter Input (VB-Audio Voicemeeter VAIO)",
        ] {
            assert!(is_virtual_cable(name), "{name}");
        }
        for name in [
            "SteelSeries Sonar - Gaming (SteelSeries Sonar Virtual Audio Device)",
            "Hoparlör (USB Audio Device)",
            "Hoparlör (Steam Streaming Speakers)",
        ] {
            assert!(!is_virtual_cable(name), "{name}");
        }
    }
}
