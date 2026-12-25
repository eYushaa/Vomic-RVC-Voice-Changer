//! RVC inference sidecar client.
//!
//! A separate workstream provides `python/rvc_service.py`. This module defines
//! the **wire contract** and the client that spawns and talks to it. The
//! service runs in an isolated venv (a real Python interpreter, never a
//! bundled one) and speaks **newline-delimited JSON** over stdin/stdout.
//!
//! ## Frame protocol
//!
//! Request (client → service):
//! ```json
//! { "type": "convert", "audioB64": "...", "sampleRate": 40000,
//!   "transpose": 0, "indexRate": 0.5, "f0Method": "rmvpe",
//!   "filterRadius": 3, "rmsMixRate": 1.0, "protect": 0.33,
//!   "chunkMs": 160, "crossfadeMs": 40, "device": "cpu", "precision": "fp32",
//!   "reset": false }
//! { "type": "load", "modelPath": "...", "indexPath": "...",
//!   "device": "cpu", "precision": "fp32", "id": "req-1" }
//! { "type": "unload", "id": "req-2" }
//! { "type": "ping", "id": "req-3" }
//! ```
//!
//! Response (service → client):
//! ```json
//! { "type": "audio", "data": "<base64>", "sampleRate": 40000, "latencyMs": 42.5 }
//! { "type": "progress", "id": "req-1", "progress": 0.5, "phase": "loading", "message": "..." }
//! { "type": "ready", "id": "req-1" }
//! { "type": "pong", "id": "req-3" }
//! { "type": "error", "id": "req-1", "message": "..." }
//! ```
//!
//! Everything runs on a dedicated thread/tokio task, entirely OFF the audio
//! and UI threads. When the sidecar is absent, [`RvcClient::availability`]
//! reports [`SidecarAvailability::Unavailable`] with a clear reason and no
//! fabricated output is ever produced.

use crate::error::{Result, VomicError};
use crate::types::{F0Method, InferenceDevice, Precision, RvcSettings};
use base64_engine::base64_encode;
use parking_lot::Mutex;
use serde::{Deserialize, Serialize};
use std::io::{BufRead, BufReader, Write};
use std::path::PathBuf;
use std::process::{Child, ChildStdin, ChildStdout, Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;

/// `Some(reason)` when `path` is a Windows Store / Python install-manager launcher
/// shim rather than a real interpreter (these cannot host torch and may block on
/// interactive prompts).
pub fn launcher_shim_reason(path: &std::path::Path) -> Option<String> {
    let s = path.to_string_lossy().to_lowercase().replace('/', "\\");
    if s.contains("\\windowsapps\\") {
        Some(
            "selected python.exe is a Windows Store / Python Manager launcher, not a real interpreter; \
             click Auto or choose e.g. ...\\Programs\\Python\\Python312\\python.exe"
                .into(),
        )
    } else {
        None
    }
}

/// Run `cmd` capturing stdout/stderr, killing it after `timeout`.
fn run_with_timeout(mut cmd: Command, timeout: std::time::Duration) -> Option<(String, String)> {
    use std::io::Read;
    cmd.stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped());
    let mut child = cmd.spawn().ok()?;
    let mut out_pipe = child.stdout.take()?;
    let mut err_pipe = child.stderr.take()?;
    let out_t = std::thread::spawn(move || {
        let mut b = Vec::new();
        let _ = out_pipe.read_to_end(&mut b);
        b
    });
    let err_t = std::thread::spawn(move || {
        let mut b = Vec::new();
        let _ = err_pipe.read_to_end(&mut b);
        b
    });
    let deadline = std::time::Instant::now() + timeout;
    loop {
        match child.try_wait() {
            Ok(Some(_)) => break,
            Ok(None) if std::time::Instant::now() < deadline => {
                std::thread::sleep(std::time::Duration::from_millis(50))
            }
            _ => {
                let _ = child.kill();
                let _ = child.wait();
                return None;
            }
        }
    }
    let out = out_t.join().unwrap_or_default();
    let err = err_t.join().unwrap_or_default();
    Some((
        String::from_utf8_lossy(&out).into_owned(),
        String::from_utf8_lossy(&err).into_owned(),
    ))
}

/// Minimal base64 encoder (avoids an extra dependency) for audio frames.
mod base64_engine {
    const TABLE: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    pub fn base64_encode(data: &[u8]) -> String {
        let mut out = String::with_capacity(data.len().div_ceil(3) * 4);
        for chunk in data.chunks(3) {
            let b = [
                chunk[0],
                *chunk.get(1).unwrap_or(&0),
                *chunk.get(2).unwrap_or(&0),
            ];
            let n = ((b[0] as u32) << 16) | ((b[1] as u32) << 8) | b[2] as u32;
            out.push(TABLE[((n >> 18) & 63) as usize] as char);
            out.push(TABLE[((n >> 12) & 63) as usize] as char);
            if chunk.len() > 1 {
                out.push(TABLE[((n >> 6) & 63) as usize] as char);
            } else {
                out.push('=');
            }
            if chunk.len() > 2 {
                out.push(TABLE[(n & 63) as usize] as char);
            } else {
                out.push('=');
            }
        }
        out
    }
}

/// Availability of the Python sidecar.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum SidecarAvailability {
    Ready,
    Unavailable { reason: String },
}

/// Full sidecar status reported to the UI (honest capability & path snapshot).
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SidecarStatusReport {
    pub ready: bool,
    pub reason: Option<String>,
    pub python_path: Option<String>,
    pub service_path: Option<String>,
    pub running: bool,
    pub loaded_model_id: Option<String>,
    pub capabilities: Option<serde_json::Value>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum RvcRequest {
    Convert(ConvertRequest),
    Load(LoadRequest),
    Unload { id: String },
    Ping { id: String },
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConvertRequest {
    pub audio_b64: String,
    pub sample_rate: u32,
    pub transpose: f32,
    pub index_rate: f32,
    pub f0_method: String,
    pub filter_radius: f32,
    pub rms_mix_rate: f32,
    pub protect: f32,
    pub chunk_ms: f32,
    pub crossfade_ms: f32,
    pub device: String,
    pub precision: String,
    /// Start of a new stream: forget the audio of earlier requests.
    #[serde(default)]
    pub reset: bool,
    /// The first so many samples replace the newest ones sent before.
    #[serde(default)]
    pub corrected: usize,
    /// A whole recording at best quality instead of a piece of a live voice.
    #[serde(default)]
    pub file: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LoadRequest {
    pub id: String,
    pub model_path: String,
    pub index_path: Option<String>,
    pub device: String,
    pub precision: String,
    /// Live settings the sidecar prepares its networks for, so that the first
    /// chunk is not late.
    pub chunk_ms: f32,
    pub crossfade_ms: f32,
    pub filter_radius: f32,
    pub f0_method: String,
    pub gpu_first: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum RvcResponse {
    Audio {
        data: String,
        #[serde(rename = "sampleRate")]
        sample_rate: u32,
        #[serde(rename = "latencyMs")]
        latency_ms: f64,
    },
    Progress {
        id: String,
        progress: f32,
        phase: String,
        #[serde(default)]
        message: Option<String>,
    },
    Ready {
        id: String,
    },
    Pong {
        id: String,
    },
    Error {
        id: String,
        message: String,
    },
}

fn device_str(d: InferenceDevice) -> &'static str {
    match d {
        InferenceDevice::Auto => "auto",
        InferenceDevice::Cuda => "cuda",
        InferenceDevice::Cpu => "cpu",
        InferenceDevice::Directml => "directml",
    }
}

fn precision_str(p: Precision) -> &'static str {
    match p {
        Precision::Fp16 => "fp16",
        Precision::Fp32 => "fp32",
    }
}

fn f0_str(f: F0Method) -> &'static str {
    match f {
        F0Method::Rmvpe => "rmvpe",
        F0Method::Fcpe => "fcpe",
        F0Method::Harvest => "harvest",
        F0Method::Crepe => "crepe",
    }
}

/// Convert a settings object into a [`ConvertRequest`] for raw f32 samples.
pub fn build_convert(
    samples: &[f32],
    sample_rate: u32,
    s: &RvcSettings,
    reset: bool,
) -> ConvertRequest {
    // pack f32 LE bytes → base64
    let mut bytes = Vec::with_capacity(samples.len() * 4);
    for &v in samples {
        bytes.extend_from_slice(&v.to_le_bytes());
    }
    ConvertRequest {
        audio_b64: base64_encode(&bytes),
        sample_rate,
        transpose: s.transpose,
        index_rate: s.index_rate,
        f0_method: f0_str(s.f0_method).into(),
        filter_radius: s.filter_radius,
        rms_mix_rate: s.rms_mix_rate,
        protect: s.protect,
        chunk_ms: s.chunk_ms,
        crossfade_ms: s.crossfade_ms,
        device: device_str(s.device).into(),
        precision: precision_str(s.precision).into(),
        reset,
        corrected: 0,
        file: false,
    }
}

/// Suppress creating a visible console window when spawning background Python processes on Windows.
#[cfg(windows)]
pub(super) fn hide_window(cmd: &mut Command) {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    cmd.creation_flags(CREATE_NO_WINDOW);
}

#[cfg(not(windows))]
pub(super) fn hide_window(_cmd: &mut Command) {}

/// Owns the spawned sidecar process and its pipes.
pub struct SidecarProcess {
    child: Child,
    stdin: ChildStdin,
    stdout: BufReader<ChildStdout>,
}

impl SidecarProcess {
    /// Spawn the service using an explicit python interpreter + script path.
    pub fn spawn(python: &PathBuf, script: &PathBuf, cwd: Option<&PathBuf>) -> Result<Self> {
        if !python.exists() {
            return Err(VomicError::Rvc(format!(
                "python interpreter not found: {}",
                python.display()
            )));
        }
        if !script.exists() {
            return Err(VomicError::Rvc(format!(
                "rvc_service.py not found: {}",
                script.display()
            )));
        }
        let mut cmd = Command::new(python);
        hide_window(&mut cmd);
        cmd.arg(script)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null());
        if let Some(dir) = cwd {
            cmd.current_dir(dir);
        }
        let mut child = cmd
            .spawn()
            .map_err(|e| VomicError::Rvc(format!("spawn sidecar: {e}")))?;
        let stdin = child
            .stdin
            .take()
            .ok_or_else(|| VomicError::Rvc("no stdin".into()))?;
        let stdout = child
            .stdout
            .take()
            .ok_or_else(|| VomicError::Rvc("no stdout".into()))?;
        Ok(Self {
            child,
            stdin,
            stdout: BufReader::new(stdout),
        })
    }

    /// Send one request as a newline-delimited JSON line.
    pub fn send(&mut self, req: &RvcRequest) -> Result<()> {
        let line = serde_json::to_string(req)?;
        self.stdin
            .write_all(line.as_bytes())
            .and_then(|_| self.stdin.write_all(b"\n"))
            .and_then(|_| self.stdin.flush())
            .map_err(|e| VomicError::Rvc(format!("write: {e}")))
    }

    /// Block for the next response line and parse it.
    pub fn recv(&mut self) -> Result<RvcResponse> {
        let mut line = String::new();
        let n = self
            .stdout
            .read_line(&mut line)
            .map_err(|e| VomicError::Rvc(format!("read: {e}")))?;
        if n == 0 {
            return Err(VomicError::Rvc("sidecar closed the pipe".into()));
        }
        serde_json::from_str(line.trim()).map_err(|e| VomicError::Rvc(format!("bad frame: {e}")))
    }

    pub fn kill(&mut self) {
        let _ = self.child.kill();
    }
}

impl Drop for SidecarProcess {
    fn drop(&mut self) {
        self.kill();
    }
}

/// Thread-safe client wrapper used by the command layer.
pub struct RvcClient {
    process: Arc<Mutex<Option<SidecarProcess>>>,
    running: AtomicBool,
    python: Mutex<Option<PathBuf>>,
    script: Mutex<Option<PathBuf>>,
    cwd: Mutex<Option<PathBuf>>,
    last_latency_ms: Mutex<Option<f64>>,
    loaded_model_id: Mutex<Option<String>>,
    last_probe: Mutex<Option<serde_json::Value>>,
}

impl RvcClient {
    pub fn new() -> Self {
        Self {
            process: Arc::new(Mutex::new(None)),
            running: AtomicBool::new(false),
            python: Mutex::new(None),
            script: Mutex::new(None),
            cwd: Mutex::new(None),
            last_latency_ms: Mutex::new(None),
            loaded_model_id: Mutex::new(None),
            last_probe: Mutex::new(None),
        }
    }

    /// Configure where the sidecar lives (from settings/env/auto-discovery).
    pub fn configure(&self, python: PathBuf, script: PathBuf, cwd: Option<PathBuf>) {
        let changed = {
            let cur_py = self.python.lock();
            let cur_sc = self.script.lock();
            cur_py.as_ref() != Some(&python) || cur_sc.as_ref() != Some(&script)
        };
        if changed {
            self.shutdown();
            *self.last_probe.lock() = None;
            *self.loaded_model_id.lock() = None;
        }
        *self.python.lock() = Some(python);
        *self.script.lock() = Some(script);
        *self.cwd.lock() = cwd;
    }

    pub fn clear_config(&self) {
        self.shutdown();
        *self.python.lock() = None;
        *self.script.lock() = None;
        *self.cwd.lock() = None;
        *self.last_probe.lock() = None;
        *self.loaded_model_id.lock() = None;
    }

    pub fn python_path(&self) -> Option<PathBuf> {
        self.python.lock().clone()
    }

    pub fn script_path(&self) -> Option<PathBuf> {
        self.script.lock().clone()
    }

    pub fn loaded_model_id(&self) -> Option<String> {
        self.loaded_model_id.lock().clone()
    }

    pub fn set_loaded_model_id(&self, id: Option<String>) {
        *self.loaded_model_id.lock() = id;
    }

    pub fn availability(&self) -> SidecarAvailability {
        let py = self.python.lock().clone();
        let sc = self.script.lock().clone();
        match (py, sc) {
            (Some(p), Some(s)) if p.exists() && s.exists() => SidecarAvailability::Ready,
            (Some(p), _) if !p.exists() => SidecarAvailability::Unavailable {
                reason: format!(
                    "Python interpreter not found at {}. Point RVC_PYTHON at \
                     the venv interpreter to enable AI voice conversion.",
                    p.display()
                ),
            },
            (_, Some(s)) if !s.exists() => SidecarAvailability::Unavailable {
                reason: format!(
                    "rvc_service.py not found at {}. Provide the sidecar script \
                     (separate workstream) to enable AI voice conversion.",
                    s.display()
                ),
            },
            _ => SidecarAvailability::Unavailable {
                reason: "RVC sidecar is not configured. Set the python interpreter \
                         and service script paths to enable AI voice conversion."
                    .into(),
            },
        }
    }

    fn ensure_process(&self) -> Result<()> {
        let mut guard = self.process.lock();
        if guard.is_some() {
            return Ok(());
        }
        let py = self
            .python
            .lock()
            .clone()
            .ok_or_else(|| VomicError::Rvc("python path not configured".into()))?;
        let sc = self
            .script
            .lock()
            .clone()
            .ok_or_else(|| VomicError::Rvc("script path not configured".into()))?;
        let cwd = self.cwd.lock().clone();
        let proc = SidecarProcess::spawn(&py, &sc, cwd.as_ref())?;
        *guard = Some(proc);
        self.running.store(true, Ordering::Relaxed);
        Ok(())
    }

    /// Load a model, streaming progress via the provided callback.
    pub fn load_model<F: FnMut(f32, &str, Option<&str>)>(
        &self,
        model_path: &str,
        index_path: Option<&str>,
        settings: &RvcSettings,
        mut on_progress: F,
    ) -> Result<()> {
        self.ensure_process()?;
        let mut guard = self.process.lock();
        let proc = guard
            .as_mut()
            .ok_or_else(|| VomicError::Rvc("sidecar not running".into()))?;
        proc.send(&RvcRequest::Load(LoadRequest {
            id: "load".into(),
            model_path: model_path.into(),
            index_path: index_path.map(|s| s.to_string()),
            device: device_str(settings.device).into(),
            precision: precision_str(settings.precision).into(),
            chunk_ms: settings.chunk_ms,
            crossfade_ms: settings.crossfade_ms,
            filter_radius: settings.filter_radius,
            f0_method: f0_str(settings.f0_method).into(),
            gpu_first: settings.gpu_first,
        }))?;
        loop {
            match proc.recv()? {
                RvcResponse::Progress {
                    progress,
                    phase,
                    message,
                    ..
                } => on_progress(progress, &phase, message.as_deref()),
                RvcResponse::Ready { .. } => {
                    on_progress(1.0, "ready", None);
                    return Ok(());
                }
                RvcResponse::Error { message, .. } => {
                    return Err(VomicError::Rvc(message));
                }
                _ => {}
            }
        }
    }

    pub fn ping(&self) -> Result<()> {
        self.ensure_process()?;
        let mut guard = self.process.lock();
        let proc = guard
            .as_mut()
            .ok_or_else(|| VomicError::Rvc("sidecar not running".into()))?;
        proc.send(&RvcRequest::Ping { id: "ping".into() })?;
        loop {
            match proc.recv()? {
                RvcResponse::Pong { .. } => return Ok(()),
                RvcResponse::Error { message, .. } => return Err(VomicError::Rvc(message)),
                _ => {}
            }
        }
    }

    /// Run `python rvc_service.py --check` (cached) to report real Python/torch/CUDA status.
    pub fn probe_capabilities(&self, refresh: bool) -> Option<serde_json::Value> {
        if !refresh {
            if let Some(cached) = self.last_probe.lock().clone() {
                return Some(cached);
            }
        }
        let py = self.python.lock().clone()?;
        let sc = self.script.lock().clone()?;
        if !py.exists() || !sc.exists() {
            return None;
        }
        let mut cmd = Command::new(&py);
        hide_window(&mut cmd);
        cmd.arg(&sc).arg("--check");
        if let Some(dir) = self.cwd.lock().clone() {
            cmd.current_dir(dir);
        }
        // Bounded: a launcher shim (e.g. the Store/PythonManager `python.exe`) can
        // wait forever on an interactive prompt, which used to hang the status call.
        let (stdout, stderr) = run_with_timeout(cmd, std::time::Duration::from_secs(25))?;
        // `--check` writes JSON report to stderr (fall back to stdout if present)
        let raw = if let Some(idx) = stderr.find('{') {
            &stderr[idx..]
        } else if let Some(idx) = stdout.find('{') {
            &stdout[idx..]
        } else {
            return None;
        };
        if let Ok(parsed) = serde_json::from_str::<serde_json::Value>(raw.trim()) {
            *self.last_probe.lock() = Some(parsed.clone());
            return Some(parsed);
        }
        None
    }

    pub fn status_report(&self, refresh_probe: bool) -> SidecarStatusReport {
        if let Some(reason) = self.python_path().as_deref().and_then(launcher_shim_reason) {
            return SidecarStatusReport {
                ready: false,
                reason: Some(reason),
                python_path: self.python_path().map(|p| p.to_string_lossy().to_string()),
                service_path: self.script_path().map(|p| p.to_string_lossy().to_string()),
                running: self.is_running(),
                loaded_model_id: self.loaded_model_id(),
                capabilities: None,
            };
        }
        let avail = self.availability();
        let (ready, reason) = match avail {
            SidecarAvailability::Ready => (true, None),
            SidecarAvailability::Unavailable { reason } => (false, Some(reason)),
        };
        let running = self.is_running();
        let capabilities = if !ready {
            None
        } else if refresh_probe {
            self.probe_capabilities(true)
        } else {
            self.last_probe.lock().clone()
        };
        SidecarStatusReport {
            ready,
            reason,
            python_path: self
                .python_path()
                .map(|p| p.to_string_lossy().to_string()),
            service_path: self
                .script_path()
                .map(|p| p.to_string_lossy().to_string()),
            running,
            loaded_model_id: self.loaded_model_id(),
            capabilities,
        }
    }

    pub fn unload_model(&self) -> Result<()> {
        let mut guard = self.process.lock();
        if let Some(proc) = guard.as_mut() {
            proc.send(&RvcRequest::Unload { id: "unload".into() })?;
        }
        *self.loaded_model_id.lock() = None;
        Ok(())
    }

    /// Convert a block of mono f32 audio. Returns converted samples at `sample_rate`,
    /// none for the first `corrected`, which improve on the end of the last block.
    pub fn convert(
        &self,
        samples: &[f32],
        sample_rate: u32,
        settings: &RvcSettings,
        reset: bool,
        corrected: usize,
    ) -> Result<Vec<f32>> {
        let mut req = build_convert(samples, sample_rate, settings, reset);
        req.corrected = corrected;
        self.converted(req, sample_rate)
    }

    /// Convert a whole recording at best quality.
    pub fn convert_file(&self, samples: &[f32], sample_rate: u32, settings: &RvcSettings) -> Result<Vec<f32>> {
        let mut req = build_convert(samples, sample_rate, settings, true);
        req.file = true;
        self.converted(req, sample_rate)
    }

    fn converted(&self, req: ConvertRequest, sample_rate: u32) -> Result<Vec<f32>> {
        self.ensure_process()?;
        let mut guard = self.process.lock();
        let proc = guard
            .as_mut()
            .ok_or_else(|| VomicError::Rvc("sidecar not running".into()))?;
        let req = RvcRequest::Convert(req);
        if let Err(e) = proc.send(&req) {
            *guard = None;
            self.running.store(false, Ordering::Relaxed);
            *self.loaded_model_id.lock() = None;
            return Err(e);
        }
        loop {
            let msg = match proc.recv() {
                Ok(m) => m,
                Err(e) => {
                    *guard = None;
                    self.running.store(false, Ordering::Relaxed);
                    *self.loaded_model_id.lock() = None;
                    return Err(e);
                }
            };
            match msg {
                RvcResponse::Audio {
                    data,
                    sample_rate: out_sr,
                    latency_ms,
                } => {
                    *self.last_latency_ms.lock() = Some(latency_ms);
                    let bytes = base64_decode(&data)?;
                    let mut out = Vec::with_capacity(bytes.len() / 4);
                    for chunk in bytes.chunks_exact(4) {
                        out.push(f32::from_le_bytes([chunk[0], chunk[1], chunk[2], chunk[3]]));
                    }
                    if out_sr != sample_rate && out_sr > 0 && !out.is_empty() {
                        return Ok(resample_linear(&out, out_sr, sample_rate));
                    }
                    return Ok(out);
                }
                RvcResponse::Error { message, .. } => return Err(VomicError::Rvc(message)),
                _ => {}
            }
        }
    }

    /// Last measured inference latency in ms, if any.
    pub fn last_latency_ms(&self) -> Option<f64> {
        *self.last_latency_ms.lock()
    }

    pub fn is_running(&self) -> bool {
        self.running.load(Ordering::Relaxed)
    }

    pub fn shutdown(&self) {
        self.running.store(false, Ordering::Relaxed);
        if let Some(mut p) = self.process.lock().take() {
            p.kill();
        }
    }
}

impl Default for RvcClient {
    fn default() -> Self {
        Self::new()
    }
}

/// Linear interpolation resampler used when a model runs at 40k/32k while host
/// audio runs at 44.1k/48k/96k.
pub fn resample_linear(input: &[f32], from_rate: u32, to_rate: u32) -> Vec<f32> {
    if input.is_empty() || from_rate == 0 || to_rate == 0 || from_rate == to_rate {
        return input.to_vec();
    }
    let out_len = ((input.len() as f64 * to_rate as f64) / from_rate as f64).round() as usize;
    if out_len == 0 {
        return Vec::new();
    }
    let step = (input.len().saturating_sub(1) as f64) / (out_len.saturating_sub(1).max(1) as f64);
    let mut out = Vec::with_capacity(out_len);
    for i in 0..out_len {
        let pos = i as f64 * step;
        let idx = (pos.floor() as usize).min(input.len() - 1);
        let next = (idx + 1).min(input.len() - 1);
        let frac = (pos - idx as f64) as f32;
        out.push(input[idx] * (1.0 - frac) + input[next] * frac);
    }
    out
}

/// Decode the base64 the sidecar sends back ("audio" frames).
fn base64_decode(s: &str) -> Result<Vec<u8>> {
    fn val(c: u8) -> Option<u8> {
        match c {
            b'A'..=b'Z' => Some(c - b'A'),
            b'a'..=b'z' => Some(c - b'a' + 26),
            b'0'..=b'9' => Some(c - b'0' + 52),
            b'+' => Some(62),
            b'/' => Some(63),
            _ => None,
        }
    }
    let cleaned: Vec<u8> = s.bytes().filter(|&b| !b.is_ascii_whitespace() && b != b'=').collect();
    let mut out = Vec::with_capacity(cleaned.len() / 4 * 3);
    for chunk in cleaned.chunks(4) {
        let mut n = 0u32;
        let mut count = 0;
        for &c in chunk {
            let v = val(c).ok_or_else(|| VomicError::Rvc("bad base64".into()))?;
            n = (n << 6) | v as u32;
            count += 1;
        }
        n <<= 6 * (4 - count);
        if count >= 2 {
            out.push((n >> 16) as u8);
        }
        if count >= 3 {
            out.push((n >> 8) as u8);
        }
        if count >= 4 {
            out.push(n as u8);
        }
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn base64_roundtrip() {
        let samples: Vec<f32> = (0..64).map(|i| i as f32 * 0.1).collect();
        let mut bytes = Vec::new();
        for &v in &samples {
            bytes.extend_from_slice(&v.to_le_bytes());
        }
        let enc = base64_encode(&bytes);
        let dec = base64_decode(&enc).unwrap();
        assert_eq!(dec, bytes);
    }

    #[test]
    fn availability_reports_unconfigured() {
        let c = RvcClient::new();
        assert!(matches!(c.availability(), SidecarAvailability::Unavailable { .. }));
    }

    #[test]
    fn resampler_preserves_duration_ratio() {
        // 400 samples @ 40 kHz == 10 ms -> 480 samples @ 48 kHz
        let inp: Vec<f32> = (0..400).map(|i| (i as f32 / 400.0) * 2.0 - 1.0).collect();
        let out = resample_linear(&inp, 40000, 48000);
        assert_eq!(out.len(), 480);
        assert!((out[0] - inp[0]).abs() < 1e-4);
        assert!((out[479] - inp[399]).abs() < 1e-3);
    }
}
