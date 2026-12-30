//! Application state held by `tauri::Manager::manage`.
//!
//! Every subsystem is constructed once at startup and shared through `State`.
//! All of them are internally lock-guarded, but the locks are **never** taken
//! on the realtime audio path (the engine communicates through rings/atomics).

use crate::audio::engine::AudioEngineHandle;
use crate::db::Db;
use crate::error::Result;
use crate::pack::PackManager;
use crate::recording::Recorder;
use crate::rvc::{perf::PerfMonitor, setup::Setup, RvcClient};
use crate::settings::SettingsStore;
use directories::ProjectDirs;
use parking_lot::RwLock;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};

/// Resolved application directories.
#[derive(Debug, Clone)]
pub struct AppDirs {
    pub config: PathBuf,
    pub data: PathBuf,
    /// Python and PyTorch for the AI voice, if the app installed them itself.
    /// Large and specific to this computer, so not in the roaming profile.
    pub engine: PathBuf,
    pub recordings: PathBuf,
    pub models: PathBuf,
    pub logs: PathBuf,
}

impl AppDirs {
    fn resolve() -> Result<Self> {
        let proj = ProjectDirs::from("com", "vomic", "Vomic")
            .ok_or_else(|| crate::error::VomicError::Config("cannot resolve app dirs".into()))?;
        let config = proj.config_dir().to_path_buf();
        let data = proj.data_dir().to_path_buf();
        let recordings = data.join("recordings");
        let models = data.join("models");
        let logs = data.join("logs");
        for d in [&config, &data, &recordings, &models, &logs] {
            std::fs::create_dir_all(d)?;
        }
        Ok(Self {
            config,
            data,
            // Another place can be named, e.g. on a disk with more room.
            engine: std::env::var_os("VOMIC_ENGINE_DIR")
                .map(PathBuf::from)
                .unwrap_or_else(|| proj.data_local_dir().join("engine")),
            recordings,
            models,
            logs,
        })
    }
}

/// Thin model manager: owns the model directory and delegates persistence to
/// the shared [`Db`].
pub struct ModelManager {
    pub dir: PathBuf,
}

impl ModelManager {
    pub fn new(dir: PathBuf) -> Self {
        let _ = std::fs::create_dir_all(&dir);
        Self { dir }
    }
}

/// The full application state.
pub struct AppState {
    pub audio: AudioEngineHandle,
    pub recorder: Recorder,
    pub settings: SettingsStore,
    pub db: Db,
    pub rvc: std::sync::Arc<RvcClient>,
    pub setup: std::sync::Arc<Setup>,
    pub packs: PackManager,
    pub server: std::sync::Arc<crate::api::ApiServer>,
    pub perf: PerfMonitor,
    pub models: ModelManager,
    pub dirs: AppDirs,
    pub app_version: String,
    shutdown: AtomicBool,
    /// Selected output-format override for the next recording.
    pub output_format: RwLock<crate::recording::OutputFormat>,
    /// What the take that is being recorded is to become.
    pub take_target: RwLock<Option<crate::recording::convert::Target>>,
}

impl AppState {
    /// Construct the whole state tree.
    pub fn init(app_version: String) -> Result<Self> {
        let dirs = AppDirs::resolve()?;
        let settings = SettingsStore::load(&dirs.config)?;
        let db = Db::open(&dirs.data.join("vomic.db"))?;
        let rvc = std::sync::Arc::new(RvcClient::new());
        let audio = AudioEngineHandle::new_with_rvc(None, Some(rvc.clone()));
        let recorder = Recorder::new();
        // wire the recorder as the engine's recording sink
        audio.set_recording_sink(recorder.sink());
        let models = ModelManager::new(dirs.models.clone());
        let packs = PackManager::new(
            app_version.clone(),
            &dirs.data,
            dirs.models.clone(),
            Db::open(&dirs.data.join("vomic.db"))?,
        );
        let perf = PerfMonitor::new();
        let setup = Setup::new(dirs.engine.clone(), dirs.models.join("pretrained"));
        Ok(Self {
            audio,
            recorder,
            settings,
            db,
            rvc,
            setup: std::sync::Arc::new(setup),
            packs,
            server: Default::default(),
            perf,
            models,
            dirs,
            app_version,
            shutdown: AtomicBool::new(false),
            output_format: RwLock::new(crate::recording::OutputFormat::default()),
            take_target: RwLock::new(None),
        })
    }

    pub fn is_shutting_down(&self) -> bool {
        self.shutdown.load(Ordering::SeqCst)
    }

    /// Graceful shutdown: stop audio + perf, kill the sidecar.
    pub fn shutdown(&self) {
        if self.shutdown.swap(true, Ordering::SeqCst) {
            return;
        }
        self.perf.stop();
        self.audio.stop();
        self.setup.cancel();
        self.rvc.shutdown();
    }

    /// Default directory for new recordings.
    pub fn recording_dir(&self) -> PathBuf {
        self.dirs.recordings.clone()
    }
}
