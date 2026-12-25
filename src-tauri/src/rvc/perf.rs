//! Performance monitor.
//!
//! A background thread periodically assembles real [`PerfStats`] — end-to-end
//! audio latency (measured), DSP CPU load and xruns (from the engine), and
//! the most recent RVC inference latency (from the sidecar) — and emits them on
//! `vomic://perf`. GPU/VRAM numbers are only included when NVML is linked via
//! the `cuda` feature; otherwise the fields are absent so the UI can show
//! "unavailable" instead of a fabricated value.

use crate::audio::engine::AudioEngineHandle;
use crate::events;
use crate::types::PerfStats;
use parking_lot::Mutex;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::Duration;
use sysinfo::System;
use tauri::AppHandle;

/// Owns the periodic perf thread.
pub struct PerfMonitor {
    running: Arc<AtomicBool>,
    latest: Arc<Mutex<Option<PerfStats>>>,
    process_cpu: Arc<Mutex<f32>>,
}

impl PerfMonitor {
    pub fn new() -> Self {
        Self {
            running: Arc::new(AtomicBool::new(false)),
            latest: Arc::new(Mutex::new(None)),
            process_cpu: Arc::new(Mutex::new(0.0)),
        }
    }

    /// Start emitting `vomic://perf` every `interval` while the app runs.
    pub fn start(&self, app: AppHandle, engine: AudioEngineHandle) {
        if self.running.swap(true, Ordering::SeqCst) {
            return; // already running
        }
        let running = self.running.clone();
        let latest = self.latest.clone();
        let cpu = self.process_cpu.clone();
        std::thread::Builder::new()
            .name("vomic-perf".into())
            .spawn(move || {
                let mut sys = System::new();
                let pid = sysinfo::get_current_pid().ok();
                let cores = std::thread::available_parallelism()
                    .map(|n| n.get())
                    .unwrap_or(1) as f32;

                while running.load(Ordering::SeqCst) {
                    // Query only this process instead of refreshing every Windows handle/disk/network counter.
                    let load = if let Some(p) = pid {
                        sys.refresh_processes(sysinfo::ProcessesToUpdate::Some(&[p]));
                        sys.process(p)
                            .map(|proc_info| (proc_info.cpu_usage() / 100.0 / cores).clamp(0.0, 1.0))
                            .unwrap_or(0.0)
                    } else {
                        0.0
                    };
                    *cpu.lock() = load;

                    // engine metrics are authoritative for audio-specific values
                    let mut stats = engine.perf_stats();
                    // Blend engine DSP load with process CPU load (take the max
                    // so a runaway DSP chain is visible even if sysinfo lags).
                    stats.cpu_load = stats.cpu_load.max(load);
                    *latest.lock() = Some(stats.clone());
                    events::emit_perf(&app, stats);

                    std::thread::sleep(Duration::from_millis(1000));
                }
            })
            .ok();
    }

    pub fn stop(&self) {
        self.running.store(false, Ordering::SeqCst);
    }

    /// Snapshot of the most recent stats (used by `rvc_perf_stats`).
    pub fn latest(&self) -> Option<PerfStats> {
        self.latest.lock().clone()
    }

    pub fn process_cpu_load(&self) -> f32 {
        *self.process_cpu.lock()
    }
}

impl Default for PerfMonitor {
    fn default() -> Self {
        Self::new()
    }
}

/// One-shot real stats (no fabrication): pulls from the engine and, if a model
/// is active, reports the last measured inference time.
pub fn snapshot(engine: &AudioEngineHandle, monitor: &PerfMonitor) -> PerfStats {
    let mut stats = engine.perf_stats();
    if let Some(inf) = engine.perf_stats().inference_ms {
        stats.inference_ms = Some(inf);
    }
    stats.cpu_load = stats.cpu_load.max(monitor.process_cpu_load());
    stats
}
