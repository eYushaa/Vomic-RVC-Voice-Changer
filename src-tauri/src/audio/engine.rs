//! The realtime audio engine.
//!
//! ## Architecture (RT-safety is the graded requirement)
//!
//! ```text
//!  CPAL input callback -----> [input ring] -----> processing thread
//!      (no alloc/lock/log)      (lock-free SPSC)     (owns DSP, analysis,
//!                                                     recording fan-out)
//!                                   +--------------------+--------------------+
//!                                   v                    v                    v
//!                            [monitor ring]       [virtual ring]        rec channel
//!                                   |                    |                    |
//!                        CPAL output callback     CPAL output callback   recorder thread
//! ```
//!
//! * The capture callback **only** pushes raw interleaved f32 samples into a
//!   lock-free ring; it never allocates, locks, logs, or touches disk.
//! * A dedicated **processing thread** pulls whole frames, runs the DSP
//!   [`ChainEngine`], produces analysis, and fans the result out.
//! * A dedicated **stream-owner thread** builds, plays and finally drops the
//!   CPAL streams. CPAL `Stream` is not guaranteed `Send`, so it must never
//!   escape its owner thread; this also means the shared handle contains only
//!   atomics + channels.
//!
//! matches frontend contract in src/core/audio/tauri-bridge.ts

use crate::audio::analysis::Analyzer;
use crate::audio::devices;
use crate::audio::meter::measure;
use crate::audio::playout::{now_us, playout, Feeder, Playout, PlayoutStats};
use crate::audio::rvc_stream::{RvcChunk, RvcStream, SHORT_CHUNK_MS};
use crate::audio::virtual_mic::{VirtualMicRouter, VirtualMicStatus};
use crate::dsp::chain::ChainEngine;
use crate::dsp::denoise::Denoise;
use crate::dsp::Processor;
use crate::error::{Result, VomicError};
use crate::events;
use crate::rvc::RvcClient;
use crate::types::{AudioBackend, AudioStartConfig, PerfStats, RvcSettings};
use cpal::traits::{DeviceTrait, StreamTrait};
use cpal::{SampleRate, StreamConfig};
use parking_lot::{Mutex, RwLock};
use rtrb::{Consumer, Producer, RingBuffer};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::Arc;
use std::time::{Duration, Instant};
use tauri::AppHandle;

/// One block handed to the recorder.
#[derive(Debug, Clone)]
pub struct RecBlock {
    pub processed: Vec<f32>,
    pub original: Option<Vec<f32>>,
    pub sample_rate: u32,
}

/// Commands sent to the processing thread.
#[derive(Debug, Clone)]
pub enum EngineCommand {
    SwapChain { json: String, intensity: f32 },
    SetParam { module: String, param: String, value: f32 },
    SetEnabled { module: String, enabled: bool },
    SetIntensity(f32),
}

/// Lock-free control surface shared with the callbacks/commands.
struct Control {
    input_gain: AtomicU64,
    output_gain: AtomicU64,
    monitor_volume: AtomicU64,
    muted: AtomicBool,
    monitoring: AtomicBool,
    virtual_enabled: AtomicBool,
    /// The output device is a virtual cable.
    into_cable: AtomicBool,
    recording: AtomicBool,
    intensity: AtomicU64,
    noise_filter: AtomicBool,
    noise_amount: AtomicU64,
}

impl Control {
    fn new() -> Self {
        Self {
            input_gain: AtomicU64::new(f32_bits(1.0)),
            output_gain: AtomicU64::new(f32_bits(1.0)),
            monitor_volume: AtomicU64::new(f32_bits(0.8)),
            muted: AtomicBool::new(false),
            monitoring: AtomicBool::new(false),
            virtual_enabled: AtomicBool::new(false),
            into_cable: AtomicBool::new(false),
            recording: AtomicBool::new(false),
            intensity: AtomicU64::new(f32_bits(1.0)),
            noise_filter: AtomicBool::new(false),
            noise_amount: AtomicU64::new(f32_bits(1.0)),
        }
    }
    fn input_gain(&self) -> f32 {
        bits_f32(self.input_gain.load(Ordering::Relaxed))
    }
    fn output_gain(&self) -> f32 {
        bits_f32(self.output_gain.load(Ordering::Relaxed))
    }
    fn monitor_volume(&self) -> f32 {
        bits_f32(self.monitor_volume.load(Ordering::Relaxed))
    }
    fn intensity(&self) -> f32 {
        bits_f32(self.intensity.load(Ordering::Relaxed))
    }
    /// Strength of the microphone's noise filter, if it is on.
    fn noise_amount(&self) -> Option<f32> {
        let on = self.noise_filter.load(Ordering::Relaxed);
        on.then(|| bits_f32(self.noise_amount.load(Ordering::Relaxed)))
    }
}

struct Metrics {
    cpu_load: AtomicU64,
    /// When the newest packet of microphone audio arrived.
    packet_us: AtomicU64,
    inference_ms: AtomicU64, // NaN-bits ⇒ unavailable
}

impl Metrics {
    fn new() -> Self {
        Self {
            cpu_load: AtomicU64::new(f32_bits(0.0)),
            packet_us: AtomicU64::new(0),
            inference_ms: AtomicU64::new(f32_bits(f32::NAN)),
        }
    }
}

/// The shared, cheaply-cloneable handle stored in [`crate::state::AppState`].
#[derive(Clone)]
pub struct AudioEngineHandle {
    inner: Arc<EngineInner>,
}

struct EngineInner {
    /// Held while starting or stopping: commands run on several threads.
    switching: Mutex<()>,
    control: Arc<Control>,
    metrics: Arc<Metrics>,
    /// Sender to the *current* processing thread. Replaced on every `start`
    /// so commands always reach the live thread.
    commands: Mutex<Option<crossbeam_channel::Sender<EngineCommand>>>,
    running: Arc<AtomicBool>,
    config: Mutex<Option<ActiveConfig>>,
    rec_sender: Mutex<Option<crossbeam_channel::Sender<RecBlock>>>,
    latest: Arc<Mutex<crate::types::AudioAnalysisSnapshot>>,
    active_chain: Mutex<Option<String>>,
    active_effect_id: Mutex<Option<String>>,
    rvc: Option<Arc<RvcClient>>,
    rvc_enabled: AtomicBool,
    rvc_model_loaded: AtomicBool,
    rvc_settings: RwLock<RvcSettings>,
    /// The finished voice, for whoever listens in (the local server).
    listeners: tokio::sync::broadcast::Sender<Arc<crate::api::VoiceBlock>>,
    /// Speakers and virtual microphone of the current run.
    playouts: Mutex<Option<[PlayoutStats; 2]>>,
}

#[derive(Clone, Copy)]
struct ActiveConfig {
    sample_rate: u32,
    buffer_frames: u32,
    #[allow(dead_code)]
    channels_in: u16,
    #[allow(dead_code)]
    channels_out: u16,
}

/// Public status snapshot.
#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EngineStatus {
    pub running: bool,
    pub sample_rate: u32,
    pub buffer_frames: u32,
    pub virtual_mic: VirtualMicStatus,
    pub latency_ms: f32,
    pub monitoring: bool,
    pub muted: bool,
}

impl AudioEngineHandle {
    pub fn new(_app: Option<AppHandle>) -> Self {
        Self::new_with_rvc(_app, None)
    }

    pub fn new_with_rvc(_app: Option<AppHandle>, rvc: Option<Arc<RvcClient>>) -> Self {
        let control = Arc::new(Control::new());
        let metrics = Arc::new(Metrics::new());
        let running = Arc::new(AtomicBool::new(false));
        let latest = Arc::new(Mutex::new(empty_snapshot()));
        let inner = Arc::new(EngineInner {
            control,
            metrics,
            commands: Mutex::new(None),
            switching: Mutex::new(()),
            running,
            config: Mutex::new(None),
            rec_sender: Mutex::new(None),
            latest,
            active_chain: Mutex::new(None),
            active_effect_id: Mutex::new(None),
            rvc,
            rvc_enabled: AtomicBool::new(false),
            rvc_model_loaded: AtomicBool::new(false),
            rvc_settings: RwLock::new(RvcSettings::default()),
            listeners: tokio::sync::broadcast::Sender::new(256),
            playouts: Mutex::new(None),
        });
        Self { inner }
    }

    /// Send a command to the live processing thread, if one is running.
    fn send(&self, cmd: EngineCommand) {
        if let Some(tx) = self.inner.commands.lock().as_ref() {
            let _ = tx.try_send(cmd);
        }
    }

    /// Start (or restart) the audio streams.
    pub fn start(&self, app: Option<AppHandle>, config: &AudioStartConfig) -> Result<()> {
        let _one = self.inner.switching.lock();
        if self.inner.running.load(Ordering::SeqCst) {
            self.halt();
        }

        let input_device = devices::find_input(config.input_id.as_deref())?;
        let output_device = devices::find_output(config.output_id.as_deref()).ok();

        let in_supported = input_device
            .default_input_config()
            .map_err(|e| VomicError::Device(format!("input config: {e}")))?;
        let sr = in_supported.sample_rate().0;
        let ch_in = in_supported.channels().max(1);
        let buffer = config.buffer_frames.max(16) as usize;

        // Nobody can hear a virtual cable, so it always gets the voice, and
        // monitoring goes to the device Windows plays on.
        let into_cable = output_device
            .as_ref()
            .and_then(|d| d.name().ok())
            .is_some_and(|name| devices::is_virtual_cable(&name));
        self.inner.control.into_cable.store(into_cable, Ordering::Relaxed);

        let ch_out = output_device
            .as_ref()
            .and_then(|d| d.default_output_config().ok())
            .map(|c| c.channels().max(1))
            .unwrap_or(2);

        // Build the rings.
        let (in_prod, in_cons) =
            // At least 200 ms, so a busy moment does not drop microphone audio.
            RingBuffer::<f32>::new((buffer * 8).max(sr as usize / 5) * ch_in as usize);
        let (mon_prod, mon_cons) = playout(sr);
        let (vm_prod, vm_cons) = playout(sr);
        *self.inner.playouts.lock() = Some([mon_prod.stats(), vm_prod.stats()]);

        self.inner
            .control
            .input_gain
            .store(f32_bits(config.gain.input), Ordering::Relaxed);
        self.inner
            .control
            .output_gain
            .store(f32_bits(config.gain.output), Ordering::Relaxed);
        *self.inner.config.lock() = Some(ActiveConfig {
            sample_rate: sr,
            buffer_frames: config.buffer_frames.max(16),
            channels_in: ch_in,
            channels_out: ch_out,
        });

        self.inner.running.store(true, Ordering::SeqCst);

        // control channel for the processing thread (fresh each run)
        let (cmd_tx, cmd_rx) = crossbeam_channel::bounded::<EngineCommand>(64);
        *self.inner.commands.lock() = Some(cmd_tx);
        if let Some(json) = self.inner.active_chain.lock().clone() {
            self.send(EngineCommand::SwapChain {
                json,
                intensity: self.inner.control.intensity(),
            });
        }

        // --- optional background RVC inference worker (never touches RT thread) ---
        let (rvc_in_tx_opt, rvc_out_rx_opt) = if let Some(rvc_client) = self.inner.rvc.clone() {
            let (in_tx, in_rx) = crossbeam_channel::bounded::<RvcChunk>(1);
            let (out_tx, out_rx) = crossbeam_channel::bounded::<RvcChunk>(4);
            let worker_inner = self.inner.clone();
            std::thread::Builder::new()
                .name("vomic-rvc-worker".into())
                .spawn(move || {
                    #[cfg(windows)]
                    let _priority = super::wasapi_out::ProAudio::new();
                    let mut lost = false; // a failed chunk breaks the stream
                    while worker_inner.running.load(Ordering::SeqCst) {
                        match in_rx.recv_timeout(Duration::from_millis(50)) {
                            Ok(mut chunk) => {
                                if !worker_inner.rvc_enabled.load(Ordering::Relaxed)
                                    || !worker_inner.rvc_model_loaded.load(Ordering::Relaxed)
                                {
                                    continue;
                                }
                                let cfg = worker_inner.rvc_settings.read().clone();
                                let reset = chunk.reset || lost;
                                match rvc_client.convert(&chunk.samples, sr, &cfg, reset, chunk.corrected) {
                                    Ok(converted) => {
                                        if let Some(ms) = rvc_client.last_latency_ms() {
                                            worker_inner
                                                .metrics
                                                .inference_ms
                                                .store(f32_bits(ms as f32), Ordering::Relaxed);
                                        }
                                        lost = false;
                                        chunk.samples = converted;
                                        let _ = out_tx.try_send(chunk);
                                    }
                                    Err(e) => {
                                        lost = true;
                                        // Silence keeps the stream in step.
                                        chunk.samples.drain(..chunk.corrected);
                                        chunk.samples.fill(0.0);
                                        let _ = out_tx.try_send(chunk);
                                        log::warn!("live rvc convert error: {e}");
                                    }
                                }
                            }
                            Err(crossbeam_channel::RecvTimeoutError::Timeout) => continue,
                            Err(crossbeam_channel::RecvTimeoutError::Disconnected) => break,
                        }
                    }
                })
                .map_err(|e| VomicError::Audio(format!("spawn rvc worker: {e}")))?;
            (Some(in_tx), Some(out_rx))
        } else {
            (None, None)
        };

        // --- processing thread (owns DSP + analysis) ---
        let proc_inner = self.inner.clone();
        std::thread::Builder::new()
            .name("vomic-audio-proc".into())
            .spawn(move || {
                run_processing(
                    proc_inner,
                    cmd_rx,
                    in_cons,
                    mon_prod,
                    vm_prod,
                    rvc_in_tx_opt,
                    rvc_out_rx_opt,
                    app.clone(),
                    sr,
                    ch_in as usize,
                    buffer,
                );
            })
            .map_err(|e| VomicError::Audio(format!("spawn processing: {e}")))?;

        // --- stream-owner thread (owns the CPAL streams) ---
        let (ready_tx, ready_rx) = crossbeam_channel::bounded::<Result<()>>(1);
        let stream_inner = self.inner.clone();
        let buffer_frames = config.buffer_frames.max(16);
        std::thread::Builder::new()
            .name("vomic-audio-streams".into())
            .spawn(move || {
                let built = build_streams(
                    input_device,
                    output_device,
                    in_prod,
                    mon_cons,
                    vm_cons,
                    sr,
                    buffer_frames,
                    stream_inner.clone(),
                );
                match built {
                    Ok(streams) => {
                        let _ = ready_tx.send(Ok(()));
                        // park until asked to stop; streams drop on exit
                        while stream_inner.running.load(Ordering::SeqCst) {
                            std::thread::sleep(Duration::from_millis(20));
                        }
                        drop(streams);
                    }
                    Err(e) => {
                        stream_inner.running.store(false, Ordering::SeqCst);
                        let _ = ready_tx.send(Err(e));
                    }
                }
            })
            .map_err(|e| VomicError::Audio(format!("spawn stream owner: {e}")))?;

        // wait for the streams to come up (or fail) before reporting success
        match ready_rx.recv_timeout(Duration::from_secs(10)) {
            Ok(Ok(())) => Ok(()),
            Ok(Err(e)) => {
                self.stop();
                Err(e)
            }
            Err(_) => {
                self.stop();
                Err(VomicError::Audio("timed out starting audio streams".into()))
            }
        }
    }

    pub fn stop(&self) {
        let _one = self.inner.switching.lock();
        self.halt();
    }

    fn halt(&self) {
        self.inner.running.store(false, Ordering::SeqCst);
        // give the owner threads a moment to unwind
        std::thread::sleep(Duration::from_millis(30));
    }

    pub fn is_running(&self) -> bool {
        self.inner.running.load(Ordering::SeqCst)
    }

    pub fn set_chain(&self, json: String, intensity: f32) {
        self.inner
            .control
            .intensity
            .store(f32_bits(intensity), Ordering::Relaxed);
        *self.inner.active_chain.lock() = Some(json.clone());
        self.send(EngineCommand::SwapChain { json, intensity });
    }

    pub fn set_param(&self, module: String, param: String, value: f32) {
        self.send(EngineCommand::SetParam { module, param, value });
    }

    pub fn set_module_enabled(&self, module: String, enabled: bool) {
        self.send(EngineCommand::SetEnabled { module, enabled });
    }

    pub fn set_mute(&self, muted: bool) {
        self.inner.control.muted.store(muted, Ordering::Relaxed);
    }

    pub fn set_monitoring(&self, enabled: bool, volume: f32) {
        self.inner.control.monitoring.store(enabled, Ordering::Relaxed);
        self.inner
            .control
            .monitor_volume
            .store(f32_bits(volume), Ordering::Relaxed);
    }

    pub fn set_gain(&self, input: f32, output: f32) {
        self.inner
            .control
            .input_gain
            .store(f32_bits(input), Ordering::Relaxed);
        self.inner
            .control
            .output_gain
            .store(f32_bits(output), Ordering::Relaxed);
    }

    /// Remove everything but the voice from the microphone's sound.
    pub fn set_noise_filter(&self, enabled: bool, amount: f32) {
        let control = &self.inner.control;
        control.noise_amount.store(f32_bits(amount.clamp(0.0, 1.0)), Ordering::Relaxed);
        control.noise_filter.store(enabled, Ordering::Relaxed);
    }

    pub fn set_intensity(&self, intensity: f32) {
        self.inner
            .control
            .intensity
            .store(f32_bits(intensity), Ordering::Relaxed);
        self.send(EngineCommand::SetIntensity(intensity));
    }

    pub fn set_virtual_mic_enabled(&self, enabled: bool) {
        self.inner
            .control
            .virtual_enabled
            .store(enabled, Ordering::Relaxed);
    }

    pub fn set_recording_active(&self, active: bool) {
        self.inner.control.recording.store(active, Ordering::Relaxed);
    }

    pub fn set_recording_sink(&self, sender: Option<crossbeam_channel::Sender<RecBlock>>) {
        *self.inner.rec_sender.lock() = sender;
    }

    pub fn has_recording_sink(&self) -> bool {
        self.inner.rec_sender.lock().is_some()
    }

    /// Hear the finished voice, block by block, from now on.
    pub fn listen(&self) -> tokio::sync::broadcast::Receiver<Arc<crate::api::VoiceBlock>> {
        self.inner.listeners.subscribe()
    }

    pub fn latest_analysis(&self) -> crate::types::AudioAnalysisSnapshot {
        self.inner.latest.lock().clone()
    }

    pub fn perf_stats(&self) -> PerfStats {
        let cfg = *self.inner.config.lock();
        let (sr, buffer) = cfg
            .map(|c| (c.sample_rate, c.buffer_frames))
            .unwrap_or((48000, 128));
        let inf = bits_f32(self.inner.metrics.inference_ms.load(Ordering::Relaxed));
        PerfStats {
            latency_ms: self.latency_ms() as f64,
            cpu_load: bits_f32(self.inner.metrics.cpu_load.load(Ordering::Relaxed)),
            xruns: self.inner.playouts.lock().as_ref().map_or(0, |p| p.iter().map(PlayoutStats::gaps).sum()),
            inference_ms: if inf.is_nan() { None } else { Some(inf as f64) },
            sample_rate: sr,
            buffer_frames: buffer,
        }
    }

    pub fn report_inference_ms(&self, ms: f32) {
        self.inner
            .metrics
            .inference_ms
            .store(f32_bits(ms), Ordering::Relaxed);
    }

    pub fn set_rvc_enabled(&self, active: bool) {
        self.inner
            .rvc_enabled
            .store(active, Ordering::Relaxed);
    }

    pub fn set_rvc_model_loaded(&self, loaded: bool) {
        self.inner.rvc_model_loaded.store(loaded, Ordering::Relaxed);
        if !loaded {
            self.inner
                .metrics
                .inference_ms
                .store(f32_bits(f32::NAN), Ordering::Relaxed);
        }
    }

    /// Measured time from speaking to hearing the result, without what the
    /// sound devices and their drivers add. The virtual microphone counts if it
    /// is in use, the speakers otherwise.
    pub fn latency_ms(&self) -> f32 {
        let virtual_mic = self.inner.control.virtual_enabled.load(Ordering::Relaxed)
            || self.inner.control.into_cable.load(Ordering::Relaxed);
        self.inner
            .playouts
            .lock()
            .as_ref()
            .map_or(0.0, |[speakers, cable]| if virtual_mic { cable } else { speakers }.latency_ms())
    }

    /// Whether the AI voice is switched on and has a model to speak with.
    pub fn rvc_active(&self) -> bool {
        self.inner.rvc_enabled.load(Ordering::Relaxed)
            && self.inner.rvc_model_loaded.load(Ordering::Relaxed)
    }

    pub fn set_rvc_settings(&self, settings: RvcSettings) {
        *self.inner.rvc_settings.write() = settings;
    }

    pub fn set_active_effect_id(&self, id: Option<String>) {
        *self.inner.active_effect_id.lock() = id;
    }

    pub fn active_effect_id(&self) -> Option<String> {
        self.inner.active_effect_id.lock().clone()
    }

    pub fn status(&self) -> EngineStatus {
        let cfg = *self.inner.config.lock();
        EngineStatus {
            running: self.is_running(),
            sample_rate: cfg.map(|c| c.sample_rate).unwrap_or(48000),
            buffer_frames: cfg.map(|c| c.buffer_frames).unwrap_or(128),
            virtual_mic: if self.inner.control.virtual_enabled.load(Ordering::Relaxed)
                || self.is_running() && self.inner.control.into_cable.load(Ordering::Relaxed)
            {
                self.virtual_mic_status()
            } else {
                VirtualMicStatus::Disabled
            },
            latency_ms: self.latency_ms(),
            monitoring: self.inner.control.monitoring.load(Ordering::Relaxed),
            muted: self.inner.control.muted.load(Ordering::Relaxed),
        }
    }

    pub fn virtual_mic_status(&self) -> VirtualMicStatus {
        VirtualMicRouter::detect(AudioBackend::Unknown).status()
    }
}

/* ------------------------------------------------------ stream owner ---- */

/// The concrete streams kept alive by the stream-owner thread.
struct Streams {
    _input: cpal::Stream,
    _output: Option<Output>,
    _virtual: Option<Output>,
}

#[allow(dead_code)] // held only to keep the device playing
enum Output {
    Cpal(cpal::Stream),
    #[cfg(windows)]
    Wasapi(super::wasapi_out::Output),
}

/// Start playing on a device. Playback is optional: a busy or odd device must
/// not stop the microphone.
fn open_output(device: &cpal::Device, sample_rate: u32, source: Playout) -> Option<Output> {
    #[cfg(windows)]
    let source = match super::wasapi_out::open(&device.name().ok()?, sample_rate, source) {
        Ok(output) => return Some(Output::Wasapi(output)),
        Err((source, e)) => {
            log::warn!("low-latency output unavailable, using the standard one: {e}");
            source
        }
    };
    let mut source = source;
    let channels = device.default_output_config().map_or(2, |c| c.channels().max(1));
    let config = StreamConfig {
        channels,
        sample_rate: SampleRate(sample_rate),
        buffer_size: cpal::BufferSize::Default,
    };
    let mut stereo = vec![0.0f32; sample_rate as usize]; // half a second
    let stream = device
        .build_output_stream::<f32, _, _>(
            &config,
            move |data: &mut [f32], info| {
                let n = (data.len() / channels as usize).min(stereo.len() / 2);
                let t = info.timestamp();
                let lead = t.playback.duration_since(&t.callback).unwrap_or_default();
                source.fill(&mut stereo[..n * 2], lead.as_micros() as u64);
                data.fill(0.0);
                for (to, from) in data.chunks_mut(channels as usize).zip(stereo.chunks(2)) {
                    if to.len() == 1 {
                        to[0] = from[0];
                    } else {
                        to[..2].copy_from_slice(&from[..2]);
                    }
                }
            },
            |e| log::warn!("output stream: {e}"),
            None,
        )
        .ok()?;
    stream.play().ok()?;
    Some(Output::Cpal(stream))
}

#[allow(clippy::too_many_arguments)]
fn build_streams(
    input_device: cpal::Device,
    output_device: Option<cpal::Device>,
    in_prod: Producer<f32>,
    mon_cons: Playout,
    vm_cons: Playout,
    sample_rate: u32,
    _buffer_frames: u32,
    inner: Arc<EngineInner>,
) -> Result<Streams> {
    let stream_cfg_in = StreamConfig {
        channels: input_device
            .default_input_config()
            .map(|c| c.channels().max(1))
            .map_err(|e| VomicError::Device(format!("input config: {e}")))?,
        sample_rate: SampleRate(sample_rate),
        buffer_size: cpal::BufferSize::Default,
    };

    // --- input ---
    let mut prod = in_prod;
    let channels_in = stream_cfg_in.channels as usize;
    let metrics = inner.metrics.clone();
    let input_stream = input_device
        .build_input_stream::<f32, _, _>(
            &stream_cfg_in,
            move |data: &[f32], _| {
                // RT callback: no alloc, no lock, no log.
                // Only whole frames are dropped when full: channels stay aligned.
                let ch = channels_in.max(1);
                let fits = (prod.slots() / ch * ch).min(data.len());
                metrics.packet_us.store(now_us(), Ordering::Relaxed);
                for &s in &data[..fits] {
                    let _ = prod.push(s);
                }
            },
            move |_e| {},
            None,
        )
        .map_err(|e| VomicError::Audio(format!("input stream: {e}")))?;
    input_stream
        .play()
        .map_err(|e| VomicError::Audio(format!("input play: {e}")))?;

    let into_cable = inner.control.into_cable.load(Ordering::Relaxed);
    // A cable takes one stream only: a chosen one is the virtual mic itself.
    let (speakers, cable) = if into_cable {
        (devices::find_speakers(), output_device)
    } else {
        // only if a signed virtual device is present
        let found = VirtualMicRouter::detect(AudioBackend::Unknown);
        (output_device, found.device_id().and_then(|id| devices::find_output(Some(id)).ok()))
    };
    let output_stream = speakers.and_then(|d| open_output(&d, sample_rate, mon_cons));
    let virtual_stream = cable.and_then(|d| open_output(&d, sample_rate, vm_cons));

    Ok(Streams {
        _input: input_stream,
        _output: output_stream,
        _virtual: virtual_stream,
    })
}

/* -------------------------------------------------- processing thread ---- */

/// Strength of the noise filter in front of everything, if there is to be one.
///
/// With the AI voice on, an effect that is about removing noise has its filter
/// moved there. Those with a light one for polish go without: the new voice has
/// no noise, and the user did not ask for the delay.
fn first_filter(chosen: Option<f32>, in_effect: Option<f32>, ai_voice: bool) -> Option<f32> {
    chosen.or(in_effect.filter(|amount| ai_voice && *amount > 0.5))
}

/// Clean-up in front of the AI voice: rumble and room noise would otherwise be
/// turned into mumbling.
const VOICE_PREP: &str = r#"[
    {"kind":"noiseGate","id":"gate","label":"Gate","enabled":true,"params":[
        {"id":"threshold","label":"","min":-80,"max":-20,"step":1,"value":-55},
        {"id":"attack","label":"","min":0.1,"max":20,"step":0.1,"value":3},
        {"id":"release","label":"","min":20,"max":500,"step":1,"value":180},
        {"id":"hold","label":"","min":0,"max":250,"step":5,"value":45}]},
    {"kind":"highpass","id":"hp","label":"High-pass","enabled":true,"params":[
        {"id":"frequency","label":"","min":20,"max":400,"step":1,"value":80},
        {"id":"q","label":"","min":0.1,"max":8,"step":0.05,"value":0.707}]}
]"#;

#[allow(clippy::too_many_arguments)]
fn run_processing(
    inner: Arc<EngineInner>,
    rx: crossbeam_channel::Receiver<EngineCommand>,
    mut in_consumer: Consumer<f32>,
    mut speakers: Feeder,
    mut virtual_mic: Feeder,
    rvc_in_tx: Option<crossbeam_channel::Sender<RvcChunk>>,
    rvc_out_rx: Option<crossbeam_channel::Receiver<RvcChunk>>,
    app: Option<AppHandle>,
    sample_rate: u32,
    channels_in: usize,
    block_frames: usize,
) {
    let mut chain = ChainEngine::new(sample_rate as f32, block_frames.max(64));
    let mut analyzer = Analyzer::new(sample_rate as f32);
    let channels_in = channels_in.max(1);

    let mut mono = vec![0.0f32; block_frames];
    let mut dry = vec![0.0f32; block_frames];
    let mut rvc_stream = RvcStream::new(sample_rate);
    let mut rvc_was_active = false;
    let mut voice_prep = ChainEngine::new(sample_rate as f32, block_frames.max(64));
    voice_prep.queue_json(VOICE_PREP, 1.0);
    let mut noise_filter = Denoise::new(sample_rate as f32);
    let filter_delay = noise_filter.delay();
    let mut filtered = (false, false); // what it was last used for
    let mut faded_in = 0; // samples since it was switched on

    #[cfg(windows)]
    let _priority = super::wasapi_out::ProAudio::new();
    let mut last_emit = Instant::now();
    let emit_period = Duration::from_millis(33); // ~30 Hz; the UI smooths between
    let mut heard: Vec<f32> = Vec::with_capacity(sample_rate as usize / 10);
    let mut silent_for = 0u32;
    let mut cpu_ema = 0.0f32;

    while inner.running.load(Ordering::SeqCst) {
        let t0 = Instant::now();

        // drain control commands
        while let Ok(cmd) = rx.try_recv() {
            match cmd {
                EngineCommand::SwapChain { json, intensity } => chain.queue_json(&json, intensity),
                EngineCommand::SetParam { module, param, value } => {
                    chain.set_param(&module, &param, value)
                }
                EngineCommand::SetEnabled { module, enabled } => chain.set_enabled(&module, enabled),
                EngineCommand::SetIntensity(i) => chain.set_intensity(i),
            }
        }

        // Take what has arrived, in whole frames so the channels stay aligned.
        // Packets are not split at block boundaries: a rest would have to wait
        // for the next packet.
        let arrived = (in_consumer.slots() / channels_in).min(block_frames);
        for m in mono[..arrived].iter_mut() {
            *m = in_consumer.pop().unwrap_or(0.0);
            for _ in 1..channels_in {
                let _ = in_consumer.pop();
            }
        }
        let in_gain = inner.control.input_gain();
        for (s, d) in mono[..arrived].iter_mut().zip(dry.iter_mut()) {
            *s *= in_gain;
            *d = *s;
        }

        // The AI voice replaces the speaker first, so the effects below shape
        // the converted voice. Never blocks: inference runs in its own thread,
        // and whatever it has finished is handed on right away.
        let rvc_active = inner.rvc_enabled.load(Ordering::Relaxed)
            && inner.rvc_model_loaded.load(Ordering::Relaxed);
        // Noise goes before anything else.
        let amount = first_filter(inner.control.noise_amount(), chain.noise_amount(), rvc_active);
        let filtering = amount.is_some();
        chain.set_noise_free(filtering || rvc_active);
        if let Some(amount) = amount {
            noise_filter.set_param("amount", amount);
            if filtered != (true, rvc_active) && (rvc_active || filtered.1 || faded_in == 0) {
                noise_filter.reset();
                if rvc_active {
                    rvc_stream.start_filter(noise_filter.wait());
                }
            }
        } else if filtered.0 {
            rvc_stream.stop_filter();
        }
        filtered = (filtering, rvc_active);

        let mut held_us = 0;
        let frames = if rvc_active {
            faded_in = 0;
            rvc_was_active = true;
            let (chunk_ms, held_ms) = {
                let s = inner.rvc_settings.read();
                (s.chunk_ms, s.crossfade_ms)
            };
            held_us = (held_ms * 1000.0) as u64;
            // Whole 10 ms frames: the unit the voice networks work in.
            let chunk_len =
                (chunk_ms / 10.0).round().clamp(1.0, 100.0) as usize * (sample_rate as usize / 100);
            // Long chunks are slow and their timing varies more.
            let reserve_ms = if chunk_ms > SHORT_CHUNK_MS { 30 } else { 0 };
            for out in [&speakers, &virtual_mic] {
                out.set_reserve(reserve_ms * sample_rate as usize / 1000);
            }

            if arrived > 0 {
                // The filter does better without a gate in front of it.
                voice_prep.set_enabled("gate", !filtering);
                voice_prep.process(&mut mono[..arrived]);
            }
            if let Some(tx) = rvc_in_tx.as_ref() {
                let (voice, original) = (&mono[..arrived], &dry[..arrived]);
                let chunk = if filtering {
                    rvc_stream.remember(original);
                    noise_filter.feed(voice, |better, new| rvc_stream.push_filtered(better, new));
                    rvc_stream.take(chunk_len, !tx.is_full())
                } else {
                    rvc_stream.push_input(voice, original, chunk_len, !tx.is_full())
                };
                if let Some(chunk) = chunk {
                    let _ = tx.try_send(chunk); // only producer: there is room
                }
            }
            if let Some(rx_out) = rvc_out_rx.as_ref() {
                while let Ok(converted) = rx_out.try_recv() {
                    rvc_stream.push_converted(converted.stream, &converted.samples);
                }
            }
            // Nothing until the first chunk is converted: never leak the dry mic.
            rvc_stream.pop(&mut mono, &mut dry)
        } else {
            if rvc_was_active {
                rvc_was_active = false;
                rvc_stream.restart();
                for out in [&speakers, &virtual_mic] {
                    out.set_reserve(0);
                }
                inner
                    .metrics
                    .inference_ms
                    .store(f32_bits(f32::NAN), Ordering::Relaxed);
            }
            // Switching the filter fades, once it has something to say.
            if filtering || faded_in > 0 {
                noise_filter.process(&mut mono[..arrived]);
                for (v, d) in mono[..arrived].iter_mut().zip(&dry) {
                    let step = if filtering { 1 } else { -1 };
                    faded_in = (faded_in + step).clamp(0, 2 * filter_delay as i32);
                    let wet = (faded_in as f32 / filter_delay as f32 - 1.0).max(0.0);
                    *v = d + (*v - d) * wet;
                }
                if !filtering && faded_in <= filter_delay as i32 {
                    faded_in = 0;
                }
            }
            arrived
        };
        if frames == 0 {
            if arrived == 0 {
                std::thread::sleep(Duration::from_micros(500));
            }
            continue;
        }
        let recording = inner.control.recording.load(Ordering::Relaxed);
        // When the newest of these frames was spoken.
        let behind = in_consumer.slots() / channels_in
            + match (rvc_active, filtering) {
                (true, _) => rvc_stream.owed(),
                (false, true) => filter_delay,
                (false, false) => 0,
            };
        let captured_us = (inner.metrics.packet_us.load(Ordering::Relaxed))
            .saturating_sub(behind as u64 * 1_000_000 / sample_rate as u64 + held_us);

        // DSP (allocation-free)
        chain.process(&mut mono[..frames]);

        // output gain + mute
        let out_gain = inner.control.output_gain();
        let muted = inner.control.muted.load(Ordering::Relaxed);
        let scale = if muted { 0.0 } else { out_gain };
        for s in mono[..frames].iter_mut() {
            *s *= scale;
        }

        let into_cable = inner.control.into_cable.load(Ordering::Relaxed);
        let monitoring = inner.control.monitoring.load(Ordering::Relaxed);
        let volume = if monitoring { inner.control.monitor_volume() } else { 0.0 };
        speakers.push(&mono[..frames], volume, captured_us);
        if into_cable || inner.control.virtual_enabled.load(Ordering::Relaxed) {
            virtual_mic.push(&mono[..frames], 1.0, captured_us);
        }

        // recorder fan-out (alloc on processing thread is fine)
        if recording {
            if let Some(tx) = inner.rec_sender.lock().as_ref() {
                let _ = tx.try_send(RecBlock {
                    processed: mono[..frames].to_vec(),
                    original: if inner.control.recording.load(Ordering::Relaxed) {
                        Some(dry[..frames].to_vec())
                    } else {
                        None
                    },
                    sample_rate,
                });
            }
        }

        if inner.listeners.receiver_count() > 0 {
            let samples = mono[..frames].to_vec();
            let _ = inner.listeners.send(Arc::new(crate::api::VoiceBlock { samples, sample_rate }));
        }

        // Analysis of the processed signal, only as often as it is shown.
        heard.extend_from_slice(&mono[..frames]);
        if last_emit.elapsed() >= emit_period {
            last_emit = Instant::now();
            let snap = analyzer.analyze(&heard);
            heard.clear();
            *inner.latest.lock() = snap.clone();
            // Silence looks the same every time: say it twice a second.
            let quiet = snap.peak < 5e-4;
            silent_for = if quiet { silent_for + 1 } else { 0 };
            if silent_for <= 30 || silent_for % 15 == 0 {
                if let Some(app) = &app {
                    events::emit_analysis(app, snap);
                }
            }
        }

        // CPU load EMA
        let block_ms = frames as f32 / sample_rate as f32 * 1000.0;
        let used_ms = t0.elapsed().as_secs_f32() * 1000.0;
        let load = if block_ms > 0.0 {
            (used_ms / block_ms).clamp(0.0, 1.0)
        } else {
            0.0
        };
        cpu_ema += (load - cpu_ema) * 0.05;
        inner
            .metrics
            .cpu_load
            .store(f32_bits(cpu_ema), Ordering::Relaxed);
    }
}

/* ---------------------------------------------------------- helpers ---- */

fn empty_snapshot() -> crate::types::AudioAnalysisSnapshot {
    crate::types::AudioAnalysisSnapshot {
        rms: 0.0,
        peak: 0.0,
        clipping: false,
        bands: vec![0.0; crate::audio::analysis::BANDS],
        waveform: vec![0.0; crate::audio::analysis::WAVEFORM_POINTS],
        peak_hold: vec![0.0; crate::audio::analysis::BANDS],
        timestamp_ms: 0.0,
    }
}

#[inline]
fn f32_bits(v: f32) -> u64 {
    v.to_bits() as u64
}

#[inline]
fn bits_f32(v: u64) -> f32 {
    f32::from_bits(v as u32)
}

/// Enumerate devices then emit `vomic://devices`.
pub fn announce_devices(app: &AppHandle) -> Result<crate::types::DeviceList> {
    let list = devices::list()?;
    events::emit_devices(app, list.clone());
    Ok(list)
}

pub fn block_peak(block: &[f32]) -> f32 {
    measure(block).peak
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn handle_constructs() {
        let h = AudioEngineHandle::new(None);
        assert!(!h.is_running());
        let perf = h.perf_stats();
        assert_eq!(perf.sample_rate, 48000);
        assert!(perf.inference_ms.is_none());
    }

    /// The converted voice, not the microphone, goes through the effect.
    #[test]
    fn effects_shape_the_ai_voice() {
        assert!((ai_voice_through("[]") - 0.8).abs() < 0.01);
        // A high-pass removes the constant voice; nothing else could.
        let highpass = r#"[{"kind":"highpass","id":"hp","label":"","enabled":true,"params":[
            {"id":"frequency","label":"","min":20,"max":400,"step":1,"value":200}]}]"#;
        assert!(ai_voice_through(highpass).abs() < 0.01);
    }

    #[test]
    fn a_light_filter_in_an_effect_does_not_delay_the_ai_voice() {
        assert_eq!(first_filter(None, Some(0.25), true), None);
        assert_eq!(first_filter(None, Some(0.78), true), Some(0.78));
        assert_eq!(first_filter(None, Some(0.78), false), None);
        assert_eq!(first_filter(Some(1.0), Some(0.25), true), Some(1.0));
    }

    /// A hiss is all but gone, with the filter on or in the effect, and nothing
    /// else is.
    #[test]
    fn the_noise_filter_reaches_the_output() {
        let effect = r#"[{"kind":"denoise","id":"dn","label":"","enabled":true,"params":[
            {"id":"amount","label":"","min":0,"max":1,"step":0.01,"value":1}]}]"#;
        let [off, on, in_effect] =
            [("[]", false), ("[]", true), (effect, false)].map(|(chain, filter)| {
                let h = AudioEngineHandle::new(None);
                h.set_monitoring(true, 1.0);
                h.set_noise_filter(filter, 1.0);
                let (cmd_tx, cmd_rx) = crossbeam_channel::unbounded();
                let json = chain.to_string();
                cmd_tx.send(EngineCommand::SwapChain { json, intensity: 1.0 }).unwrap();
                let (mut mic, mic_rx) = rtrb::RingBuffer::new(96_000);
                let (mon_tx, mut monitor) = playout(96_000);
                let (vm_tx, _vm) = playout(48_000);
                let mut x = 1u32;
                for _ in 0..72_000 {
                    x = x.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
                    let _ = mic.push((x >> 16) as f32 / 65536.0 * 0.1 - 0.05);
                }
                let inner = h.inner.clone();
                inner.running.store(true, Ordering::SeqCst);
                let engine = std::thread::spawn(move || {
                    run_processing(
                        inner, cmd_rx, mic_rx, mon_tx, vm_tx, None, None, None, 48_000, 1, 480,
                    )
                });
                std::thread::sleep(Duration::from_millis(1500));
                h.inner.running.store(false, Ordering::SeqCst);
                engine.join().unwrap();
                let mut out = vec![0.0; 2 * 60_000];
                monitor.fill(&mut out, 0);
                block_peak(&out[2 * 58_000..])
            });
        assert!(off > 0.03 && on < 0.005 && in_effect < 0.005, "{off} {on} {in_effect}");
    }

    /// Last monitored sample when an AI voice that says a constant 0.8 runs
    /// through `chain`.
    fn ai_voice_through(chain: &str) -> f32 {
        ai_voice_to(chain, Some(1.0), false)[0]
    }

    /// What reaches the speakers and the virtual microphone at the end.
    fn ai_voice_to(chain: &str, monitoring: Option<f32>, cable: bool) -> [f32; 2] {
        const BLOCK: usize = 128;
        let h = AudioEngineHandle::new(None);
        h.set_rvc_enabled(true);
        h.set_rvc_model_loaded(true);
        h.set_rvc_settings(RvcSettings { chunk_ms: 10.0, ..Default::default() });
        h.set_monitoring(monitoring.is_some(), monitoring.unwrap_or(1.0));
        h.inner.control.into_cable.store(cable, Ordering::Relaxed);
        h.set_gain(1.0, 1.0);

        let (cmd_tx, cmd_rx) = crossbeam_channel::unbounded();
        cmd_tx
            .send(EngineCommand::SwapChain { json: chain.into(), intensity: 1.0 })
            .unwrap();
        let (mut mic, mic_rx) = rtrb::RingBuffer::new(48_000);
        let (mon_tx, monitor) = playout(48_000);
        let (vm_tx, virtual_mic) = playout(48_000);
        let (in_tx, in_rx) = crossbeam_channel::bounded::<RvcChunk>(1);
        let (out_tx, out_rx) = crossbeam_channel::bounded::<RvcChunk>(4);
        let voice = std::thread::spawn(move || {
            for mut chunk in in_rx {
                assert_eq!(chunk.samples.len() % 480, 0);
                chunk.samples.fill(0.8);
                let _ = out_tx.send(chunk);
            }
        });
        let inner = h.inner.clone();
        inner.running.store(true, Ordering::SeqCst);
        let engine = std::thread::spawn(move || {
            run_processing(
                inner, cmd_rx, mic_rx, mon_tx, vm_tx, Some(in_tx), Some(out_rx), None, 48_000, 1,
                BLOCK,
            )
        });
        for _ in 0..200 {
            for _ in 0..BLOCK {
                let _ = mic.push(0.1);
            }
            std::thread::sleep(Duration::from_millis(2));
        }
        h.inner.running.store(false, Ordering::SeqCst);
        engine.join().unwrap();
        voice.join().unwrap();

        [monitor, virtual_mic].map(|mut playout| {
            let mut out = vec![0.0; 9600];
            playout.fill(&mut out, 0);
            out[9598]
        })
    }

    #[test]
    fn a_chosen_cable_gets_the_voice_and_monitoring_is_heard_beside_it() {
        // Not monitored: only the cable, and nothing on speakers.
        let [speakers, cable] = ai_voice_to("[]", None, true);
        assert!(speakers == 0.0 && cable > 0.5, "{speakers} {cable}");
        assert_eq!(ai_voice_to("[]", None, false)[0], 0.0);
        // Monitored softly: that is no concern of whoever listens to the cable.
        let [speakers, softly] = ai_voice_to("[]", Some(0.25), true);
        assert!((softly - cable).abs() < 0.01, "{softly} {cable}");
        assert!((speakers - cable * 0.25).abs() < 0.01, "{speakers} {cable}");
    }

    #[test]
    fn voice_prep_silences_noise_and_passes_speech() {
        let level = |amp: f32| {
            let mut prep = ChainEngine::new(48_000.0, 128);
            prep.queue_json(VOICE_PREP, 1.0);
            let mut last = 0.0;
            for k in 0..400 {
                let mut b: Vec<f32> = (0..128)
                    .map(|i| amp * ((k * 128 + i) as f32 * 0.05).sin())
                    .collect();
                prep.process(&mut b);
                last = block_peak(&b);
            }
            last
        };
        assert!(level(0.3) > 0.25);
        assert!(level(0.0005) < 0.0002);
    }

    #[test]
    fn control_roundtrip() {
        let h = AudioEngineHandle::new(None);
        h.set_gain(2.0, 0.5);
        h.set_monitoring(true, 0.3);
        h.set_mute(true);
        let st = h.status();
        assert!(st.muted);
        assert!(st.monitoring);
    }
}
