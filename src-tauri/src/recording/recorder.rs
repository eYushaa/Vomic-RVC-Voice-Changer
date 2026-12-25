//! Recording engine.
//!
//! A background thread owns the file writers and is fed [`RecBlock`]s from the
//! audio processing thread over a bounded channel. The processing thread does
//! the (allowed) allocation when cloning a block; the recorder thread does the
//! disk I/O. Pause simply stops consuming blocks into the writers (gap
//! handling) while the elapsed timer is frozen. A [`RecordingEvent`] is emitted
//! periodically and on every state transition.
//!
//! ## Lifecycle guarantees
//!
//! * **One logical session per take.** [`Recorder::start`] is idempotent: a
//!   second call while a take is live returns the existing session instead of
//!   spawning a second writer set (this was the source of the "saved 3 times"
//!   bug when the frontend started twice).
//! * **Exactly the tracks the user asked for.** A WAV sink is created *only*
//!   for the requested sources: one file for `Processed`/`Original`, two files
//!   for `Both`. There is no hidden extra "wet" tap.
//! * **Stop tears down once.** The writer thread is signalled, joins, flushes
//!   and closes every file before [`Recorder::stop`] returns its metadata, so
//!   the command layer persists a fully-finalized recording.

use crate::audio::engine::RecBlock;
use crate::error::{Result, VomicError};
use crate::events;
use crate::recording::waveform::{self, PeakAccumulator};
use crate::recording::writer::{self, WavSink};
use crate::types::{
    AudioFormat, RecordSource, RecorderState, RecordingEvent, RecordingMeta, RecordingOptions,
};
use crate::util;
use parking_lot::Mutex;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::Arc;
use std::time::{Duration, Instant};
use tauri::AppHandle;

/// Shared control surface for the recorder.
struct RecState {
    recording: AtomicBool,
    paused: AtomicBool,
    /// Elapsed accumulated across pauses, in milliseconds.
    elapsed_ms: AtomicU64,
    /// Mono peak since the last reset (for the meter in the UI).
    peak_bits: AtomicU64,
}

impl RecState {
    fn new() -> Self {
        Self {
            recording: AtomicBool::new(false),
            paused: AtomicBool::new(false),
            elapsed_ms: AtomicU64::new(0),
            peak_bits: AtomicU64::new(0f32.to_bits() as u64),
        }
    }
}

type Worker = std::thread::JoinHandle<()>;

/// The handle stored in [`crate::state::AppState`].
#[derive(Clone)]
pub struct Recorder {
    state: Arc<RecState>,
    /// Sender the audio engine uses as its recording sink.
    sink: Arc<Mutex<Option<crossbeam_channel::Sender<RecBlock>>>>,
    /// Metadata of the active recording (filled while recording).
    active: Arc<Mutex<Option<RecordingMeta>>>,
    /// Stop signal for the writer thread.
    stop_tx: Arc<Mutex<Option<crossbeam_channel::Sender<()>>>>,
    /// The single writer thread for the active take.
    worker: Arc<Mutex<Option<Worker>>>,
    /// Serialises start/stop so parallel commands cannot race a second writer.
    lifecycle: Arc<Mutex<()>>,
    out_format: Arc<Mutex<OutputFormat>>,
}

#[derive(Clone, Copy)]
pub struct OutputFormat {
    pub format: AudioFormat,
    pub bit_depth: u16,
    pub sample_rate: u32,
}

impl Default for OutputFormat {
    fn default() -> Self {
        Self {
            format: AudioFormat::Wav,
            bit_depth: 24,
            sample_rate: 48000,
        }
    }
}

impl Recorder {
    pub fn new() -> Self {
        Self {
            state: Arc::new(RecState::new()),
            sink: Arc::new(Mutex::new(None)),
            active: Arc::new(Mutex::new(None)),
            stop_tx: Arc::new(Mutex::new(None)),
            worker: Arc::new(Mutex::new(None)),
            lifecycle: Arc::new(Mutex::new(())),
            out_format: Arc::new(Mutex::new(OutputFormat::default())),
        }
    }

    /// The channel the audio engine should forward blocks to.
    pub fn sink(&self) -> Option<crossbeam_channel::Sender<RecBlock>> {
        self.sink.lock().clone()
    }

    pub fn is_recording(&self) -> bool {
        self.state.recording.load(Ordering::SeqCst)
    }

    pub fn is_paused(&self) -> bool {
        self.state.paused.load(Ordering::SeqCst)
    }

    pub fn elapsed_ms(&self) -> f64 {
        self.state.elapsed_ms.load(Ordering::Relaxed) as f64
    }

    pub fn set_output_format(&self, format: AudioFormat, bit_depth: u16, sample_rate: u32) {
        *self.out_format.lock() = OutputFormat {
            format,
            bit_depth,
            sample_rate,
        };
    }

    /// Begin a recording. Returns the initial metadata.
    ///
    /// Idempotent: if a take is already live this returns the existing session
    /// metadata and does **not** create a second writer or file set.
    pub fn start(
        &self,
        app: Option<AppHandle>,
        opts: RecordingOptions,
        default_dir: PathBuf,
        effect_id: Option<String>,
        accent: String,
        start_path: PathBuf,
    ) -> Result<RecordingMeta> {
        let _guard = self.lifecycle.lock();

        if self.is_recording() {
            if let Some(existing) = self.active.lock().clone() {
                return Ok(existing);
            }
            return Err(VomicError::Audio("recorder busy without metadata".into()));
        }

        let target = waveform::resolve_target(&opts, &default_dir, effect_id.as_deref())?;
        let _ = start_path; // reserved for future temp/scratch layout

        let id = uuid::Uuid::new_v4().to_string();
        let created_at = util::now_iso();

        // Which tracks did the user actually ask for? Nothing else is written.
        let want_dry = matches!(opts.source, RecordSource::Original | RecordSource::Both);
        let want_wet = matches!(opts.source, RecordSource::Processed | RecordSource::Both);

        // WAV is the only natively encodable container in this build; fall back
        // to WAV (with the correct extension) instead of failing silently.
        let write_format = if writer::is_supported(opts.format) {
            opts.format
        } else {
            AudioFormat::Wav
        };
        let base = if opts.format == write_format {
            target.clone()
        } else {
            target.with_extension(write_format.extension())
        };
        let ext = write_format.extension();
        let stem = base
            .file_stem()
            .map(|s| s.to_string_lossy().to_string())
            .unwrap_or_else(|| "recording".into());
        let dry_path = base.with_file_name(format!("{stem}-original.{ext}"));

        // Build only the sinks the take needs. `Both` → two files; otherwise one.
        let (primary_path, original_path, wet_sink, dry_sink) = match (want_wet, want_dry) {
            (true, true) => (
                base.clone(),
                Some(dry_path.clone()),
                Some(WavSink::create(&base, opts.sample_rate, 1, opts.bit_depth)?),
                Some(WavSink::create(
                    &dry_path,
                    opts.sample_rate,
                    1,
                    opts.bit_depth,
                )?),
            ),
            (true, false) => (
                base.clone(),
                None,
                Some(WavSink::create(&base, opts.sample_rate, 1, opts.bit_depth)?),
                None,
            ),
            (false, true) => (
                dry_path.clone(),
                None,
                None,
                Some(WavSink::create(
                    &dry_path,
                    opts.sample_rate,
                    1,
                    opts.bit_depth,
                )?),
            ),
            // `RecordSource` is exhaustive above; guard defensively as processed.
            (false, false) => (
                base.clone(),
                None,
                Some(WavSink::create(&base, opts.sample_rate, 1, opts.bit_depth)?),
                None,
            ),
        };

        let name = primary_path
            .file_stem()
            .map(|s| s.to_string_lossy().to_string())
            .unwrap_or_else(|| "recording".into());

        let meta = RecordingMeta {
            id,
            name,
            created_at,
            duration_ms: 0.0,
            effect_id,
            accent,
            path: primary_path.to_string_lossy().to_string(),
            original_path: original_path.map(|p| p.to_string_lossy().to_string()),
            format: write_format,
            sample_rate: opts.sample_rate,
            bit_depth: opts.bit_depth,
            channels: 1,
            bytes: 0,
            peaks: Vec::new(),
            favorite: false,
            tags: Vec::new(),
        };

        // Fresh channel per take; the command layer wires this to the engine.
        let (tx, rx) = crossbeam_channel::bounded::<RecBlock>(64);
        let (stop_tx, stop_rx) = crossbeam_channel::bounded::<()>(1);

        *self.active.lock() = Some(meta.clone());
        self.state.peak_bits.store(0f32.to_bits() as u64, Ordering::Relaxed);
        self.state.recording.store(true, Ordering::SeqCst);
        self.state.paused.store(false, Ordering::SeqCst);
        self.state.elapsed_ms.store(0, Ordering::Relaxed);

        let state = self.state.clone();
        let active = self.active.clone();
        let sample_rate = opts.sample_rate;
        let app_for_thread = app.clone();
        let path_for_thread = primary_path.clone();

        let handle = std::thread::Builder::new()
            .name("vomic-recorder".into())
            .spawn(move || {
                write_loop(
                    state,
                    rx,
                    stop_rx,
                    wet_sink,
                    dry_sink,
                    sample_rate,
                    app_for_thread,
                    path_for_thread,
                    active,
                );
            })
            .map_err(|e| VomicError::Io(format!("spawn recorder: {e}")))?;

        *self.worker.lock() = Some(handle);
        *self.stop_tx.lock() = Some(stop_tx);
        *self.sink.lock() = Some(tx);

        // immediate event
        if let Some(app) = &app {
            events::emit_recording(
                app,
                RecordingEvent {
                    state: RecorderState::Recording,
                    duration_ms: 0.0,
                    meta: None,
                },
            );
        }
        Ok(meta)
    }

    pub fn pause(&self) -> Result<()> {
        if !self.is_recording() {
            return Err(VomicError::Audio("not recording".into()));
        }
        self.state.paused.store(true, Ordering::SeqCst);
        Ok(())
    }

    pub fn resume(&self) -> Result<()> {
        if !self.is_recording() {
            return Err(VomicError::Audio("not recording".into()));
        }
        self.state.paused.store(false, Ordering::SeqCst);
        Ok(())
    }

    /// Stop the recording; returns the finalized metadata.
    ///
    /// The writer thread is joined here, so by the time this returns the WAV
    /// sizes are patched and every file handle is closed.
    pub fn stop(&self, app: Option<AppHandle>) -> Result<RecordingMeta> {
        let _guard = self.lifecycle.lock();

        if !self.is_recording() {
            return Err(VomicError::Audio("not recording".into()));
        }
        self.state.recording.store(false, Ordering::SeqCst);
        self.state.paused.store(false, Ordering::SeqCst);

        // Stop feeding new blocks, then let the writer drain + finalize.
        *self.sink.lock() = None;
        if let Some(tx) = self.stop_tx.lock().take() {
            let _ = tx.send(());
        }
        if let Some(handle) = self.worker.lock().take() {
            let _ = handle.join();
        }

        let meta = self
            .active
            .lock()
            .clone()
            .ok_or_else(|| VomicError::Audio("no active recording".into()))?;

        // Emit `stopped` **without** metadata: the command return value is the
        // single source of truth the frontend persists, so a stopped event can
        // never add a duplicate library entry.
        if let Some(app) = &app {
            events::emit_recording(
                app,
                RecordingEvent {
                    state: RecorderState::Stopped,
                    duration_ms: meta.duration_ms,
                    meta: None,
                },
            );
        }
        Ok(meta)
    }

    /// The active recording's metadata, if any.
    pub fn active_meta(&self) -> Option<RecordingMeta> {
        self.active.lock().clone()
    }
}

impl Default for Recorder {
    fn default() -> Self {
        Self::new()
    }
}

#[allow(clippy::too_many_arguments)]
fn write_loop(
    state: Arc<RecState>,
    rx: crossbeam_channel::Receiver<RecBlock>,
    stop_rx: crossbeam_channel::Receiver<()>,
    mut wet: Option<WavSink>,
    mut dry: Option<WavSink>,
    sample_rate: u32,
    app: Option<AppHandle>,
    path: PathBuf,
    active: Arc<Mutex<Option<RecordingMeta>>>,
) {
    let mut peak = PeakAccumulator::new(sample_rate as usize * 60);
    let mut last_emit = Instant::now();
    let mut last_tick = Instant::now();
    let mut elapsed_ms: u64 = 0;

    loop {
        // Drain available blocks.
        for _ in 0..32 {
            match rx.try_recv() {
                Ok(block) => {
                    if !state.paused.load(Ordering::Relaxed) {
                        if let Some(w) = wet.as_mut() {
                            let _ = w.write_mono(&block.processed);
                            for &s in &block.processed {
                                peak.push(s);
                            }
                        }
                        if let Some(d) = dry.as_mut() {
                            if let Some(orig) = block.original.as_ref() {
                                let _ = d.write_mono(orig);
                                // Peak envelope tracks whichever track exists.
                                if wet.is_none() {
                                    for &s in orig {
                                        peak.push(s);
                                    }
                                }
                            }
                        }
                    }
                }
                Err(_) => break,
            }
        }

        // Advance the elapsed clock only while actively recording.
        let now = Instant::now();
        if !state.paused.load(Ordering::Relaxed) {
            elapsed_ms += now.duration_since(last_tick).as_millis() as u64;
        }
        last_tick = now;
        state.elapsed_ms.store(elapsed_ms, Ordering::Relaxed);

        // Periodic event (~4 Hz) + meta patch.
        if now.duration_since(last_emit) >= Duration::from_millis(250) {
            last_emit = now;
            if let Some(m) = active.lock().as_mut() {
                m.duration_ms = elapsed_ms as f64;
            }
            if let Some(app) = &app {
                events::emit_recording(
                    app,
                    RecordingEvent {
                        state: if state.paused.load(Ordering::Relaxed) {
                            RecorderState::Paused
                        } else {
                            RecorderState::Recording
                        },
                        duration_ms: elapsed_ms as f64,
                        meta: None,
                    },
                );
            }
        }

        // Stop when signalled and the channel is drained.
        let stopping = !state.recording.load(Ordering::SeqCst);
        if stopping && rx.is_empty() {
            let _ = stop_rx.try_recv();
            break;
        }
        std::thread::sleep(Duration::from_millis(4));
    }

    // Finalize exactly the writers that exist (flushes + closes each file once).
    let wet_frames = wet.take().and_then(|w| w.finalize().ok()).unwrap_or(0);
    let dry_frames = dry.take().and_then(|d| d.finalize().ok()).unwrap_or(0);
    let _ = wet_frames;
    let _ = dry_frames;

    let peaks = peak.finish();
    let bytes = std::fs::metadata(&path).map(|m| m.len()).unwrap_or(0);
    if let Some(m) = active.lock().as_mut() {
        m.duration_ms = elapsed_ms as f64;
        m.bytes = bytes;
        m.peaks = peaks;
    }
}

/// Load a WAV's peaks lazily for list rendering.
pub fn peaks_for(path: &std::path::Path) -> Vec<f32> {
    waveform::compute_peaks(path).unwrap_or_default()
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::Path;

    fn tmp_dir(tag: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "vomic-rec-test-{}-{}",
            tag,
            uuid::Uuid::new_v4()
        ));
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn opts(dir: &Path, source: RecordSource) -> RecordingOptions {
        RecordingOptions {
            source,
            format: AudioFormat::Wav,
            bit_depth: 16,
            sample_rate: 48000,
            filename_template: "take".into(),
            directory: Some(dir.to_string_lossy().to_string()),
        }
    }

    fn wav_count(dir: &Path) -> usize {
        std::fs::read_dir(dir)
            .unwrap()
            .filter_map(|e| e.ok())
            .filter(|e| {
                e.path()
                    .extension()
                    .map(|x| x.eq_ignore_ascii_case("wav"))
                    .unwrap_or(false)
            })
            .count()
    }

    fn start(rec: &Recorder, dir: &Path, source: RecordSource) -> RecordingMeta {
        rec.start(None, opts(dir, source), dir.to_path_buf(), None, "#000".into(), dir.to_path_buf())
            .unwrap()
    }

    #[test]
    fn one_start_creates_exactly_one_writer_and_file_for_processed() {
        let dir = tmp_dir("processed");
        let rec = Recorder::new();
        let meta = start(&rec, &dir, RecordSource::Processed);
        assert!(rec.is_recording());
        // Only the processed file exists — no hidden dry tap.
        assert_eq!(wav_count(&dir), 1);
        assert!(meta.original_path.is_none());

        let final_meta = rec.stop(None).unwrap();
        assert!(!rec.is_recording());
        assert!(Path::new(&final_meta.path).exists());
        assert_eq!(wav_count(&dir), 1);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn duplicate_start_is_idempotent() {
        let dir = tmp_dir("idempotent");
        let rec = Recorder::new();
        let first = start(&rec, &dir, RecordSource::Processed);
        // A second start while live must return the same session and write no
        // second file set (the original "saved 3 times" regression).
        let second = start(&rec, &dir, RecordSource::Processed);
        assert_eq!(first.id, second.id);
        assert_eq!(wav_count(&dir), 1);

        let _ = rec.stop(None).unwrap();
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn both_creates_two_files_original_creates_one() {
        let dir = tmp_dir("both");
        let rec = Recorder::new();
        let meta = start(&rec, &dir, RecordSource::Both);
        assert_eq!(wav_count(&dir), 2);
        assert!(meta.original_path.is_some());
        let _ = rec.stop(None).unwrap();
        let _ = std::fs::remove_dir_all(&dir);

        let dir = tmp_dir("original");
        let rec = Recorder::new();
        let meta = start(&rec, &dir, RecordSource::Original);
        assert_eq!(wav_count(&dir), 1);
        assert!(meta.original_path.is_none());
        let _ = rec.stop(None).unwrap();
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn restart_after_stop_works_and_stays_single() {
        let dir = tmp_dir("restart");
        let rec = Recorder::new();
        let a = start(&rec, &dir, RecordSource::Processed);
        let _ = rec.stop(None).unwrap();
        let b = start(&rec, &dir, RecordSource::Processed);
        assert_ne!(a.id, b.id);
        let _ = rec.stop(None).unwrap();
        // Two takes -> two files, never a multiple of the requested count.
        assert_eq!(wav_count(&dir), 2);
        let _ = std::fs::remove_dir_all(&dir);
    }
}
