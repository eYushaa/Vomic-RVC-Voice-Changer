//! Hardware detection for inference backend selection.
//!
//! CPU/RAM come from `sysinfo` (always available). CUDA/VRAM come from
//! `nvml-wrapper`, which is compiled **only** with the optional `cuda`
//! feature — so the default CPU-only build links nothing GPU-specific. If a
//! capability cannot be probed we report it as absent rather than inventing
//! numbers.

use crate::types::{Accelerator, HardwareInfo, InferenceDevice, PerfPreset};
use sysinfo::System;

/// Probe the machine and produce the frontend's [`HardwareInfo`].
pub fn detect() -> HardwareInfo {
    // `System::new_all()` exists across sysinfo 0.29–0.31 and populates CPU +
    // memory in one call, avoiding version-specific refresh method names.
    let sys = System::new_all();

    let cpu = sys
        .cpus()
        .first()
        .map(|c| c.brand().trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "Unknown CPU".into());
    let cores = sys.cpus().len().max(1);
    let total_ram_bytes = sys.total_memory(); // sysinfo 0.31 returns bytes

    let (gpu, vram_mb) = probe_gpu();
    let mut accelerators = Vec::new();
    if gpu.is_some() {
        accelerators.push(Accelerator::Cuda);
    }
    accelerators.push(Accelerator::Cpu);

    let (recommended_device, recommended_preset) = recommend(&accelerators, vram_mb, cores);

    HardwareInfo {
        cpu,
        cores,
        total_ram_bytes,
        accelerators,
        gpu,
        recommended_device,
        recommended_preset,
    }
}

#[cfg(feature = "cuda")]
fn probe_gpu() -> (Option<String>, u64) {
    match nvml_wrapper::Nvml::init() {
        Ok(nvml) => match nvml.device_by_index(0) {
            Ok(dev) => {
                let name = dev.name().ok();
                let vram = dev
                    .memory_info()
                    .map(|m| m.total / (1024 * 1024))
                    .unwrap_or(0);
                (name, vram)
            }
            Err(_) => (None, 0),
        },
        Err(_) => (None, 0),
    }
}

#[cfg(not(feature = "cuda"))]
fn probe_gpu() -> (Option<String>, u64) {
    // Without the `cuda` feature we cannot link NVML, so ask the NVIDIA driver's
    // own `nvidia-smi` tool (installed with every NVIDIA driver). Absent tool or
    // non-NVIDIA GPU -> reported as unavailable, never guessed.
    probe_nvidia_smi().unwrap_or((None, 0))
}

#[cfg(not(feature = "cuda"))]
fn probe_nvidia_smi() -> Option<(Option<String>, u64)> {
    parse_nvidia_smi(&nvidia_smi("name,memory.total")?)
}

/// Answer of the NVIDIA driver's own tool to `--query-gpu=<fields>`, as CSV
/// without units. `None` without an NVIDIA card or driver.
pub(super) fn nvidia_smi(fields: &str) -> Option<String> {
    use std::process::{Command, Stdio};
    use std::time::{Duration, Instant};

    let mut candidates: Vec<std::path::PathBuf> = vec!["nvidia-smi".into()];
    if let Some(sys_root) = std::env::var_os("SystemRoot") {
        candidates.push(std::path::PathBuf::from(sys_root).join("System32").join("nvidia-smi.exe"));
    }
    if let Some(pf) = std::env::var_os("ProgramFiles") {
        candidates.push(
            std::path::PathBuf::from(pf)
                .join("NVIDIA Corporation")
                .join("NVSMI")
                .join("nvidia-smi.exe"),
        );
    }

    for exe in candidates {
        let mut cmd = Command::new(&exe);
        cmd.arg(format!("--query-gpu={fields}"))
            .arg("--format=csv,noheader,nounits")
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::null());
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            const CREATE_NO_WINDOW: u32 = 0x0800_0000;
            cmd.creation_flags(CREATE_NO_WINDOW);
        }
        let Ok(mut child) = cmd.spawn() else { continue };
        let deadline = Instant::now() + Duration::from_secs(5);
        loop {
            match child.try_wait() {
                Ok(Some(_)) => break,
                Ok(None) if Instant::now() < deadline => std::thread::sleep(Duration::from_millis(50)),
                _ => {
                    let _ = child.kill();
                    let _ = child.wait();
                    break;
                }
            }
        }
        let Ok(out) = child.wait_with_output() else { continue };
        if !out.status.success() {
            continue;
        }
        let text = String::from_utf8_lossy(&out.stdout).trim().to_string();
        if !text.is_empty() {
            return Some(text);
        }
    }
    None
}

/// Parse the first `name, memory_mb` line of `nvidia-smi --format=csv,noheader,nounits`.
#[cfg_attr(feature = "cuda", allow(dead_code))]
fn parse_nvidia_smi(text: &str) -> Option<(Option<String>, u64)> {
    let line = text.lines().map(str::trim).find(|l| !l.is_empty())?;
    let (name, mem) = line.rsplit_once(',')?;
    let name = name.trim();
    if name.is_empty() {
        return None;
    }
    let vram = mem.trim().parse::<f64>().map(|v| v as u64).unwrap_or(0);
    Some((Some(name.to_string()), vram))
}

/// Turn probe results into a device + preset recommendation.
fn recommend(accelerators: &[Accelerator], vram_mb: u64, cores: usize) -> (InferenceDevice, PerfPreset) {
    let has_cuda = accelerators.contains(&Accelerator::Cuda);
    if has_cuda {
        if vram_mb >= 8192 {
            (InferenceDevice::Cuda, PerfPreset::HighQuality)
        } else if vram_mb >= 4096 {
            (InferenceDevice::Cuda, PerfPreset::Balanced)
        } else {
            (InferenceDevice::Cuda, PerfPreset::LowLatency)
        }
    } else if cores >= 8 {
        (InferenceDevice::Cpu, PerfPreset::Balanced)
    } else {
        (InferenceDevice::Cpu, PerfPreset::LowLatency)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_nvidia_smi_line() {
        let parsed = parse_nvidia_smi("NVIDIA GeForce RTX 3060, 12288\r\n").unwrap();
        assert_eq!(parsed.0.as_deref(), Some("NVIDIA GeForce RTX 3060"));
        assert_eq!(parsed.1, 12288);
        assert!(parse_nvidia_smi("").is_none());
    }

    #[test]
    fn detect_reports_cpu() {
        let hw = detect();
        assert!(hw.cores >= 1);
        assert!(!hw.accelerators.is_empty());
        assert!(matches!(
            hw.recommended_device,
            InferenceDevice::Cpu | InferenceDevice::Cuda | InferenceDevice::Directml
        ));
    }
}
