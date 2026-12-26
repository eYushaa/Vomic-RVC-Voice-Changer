//! RVC commands.
//!
//! matches frontend contract in src/core/audio/tauri-bridge.ts

use crate::error::{Result, VomicError};
use crate::events;
use crate::rvc::hardware;
use crate::rvc::setup::SetupPlan;
use crate::types::{HardwareInfo, LoadPhase, ModelLoadProgress, PerfStats, RvcModel, RvcSettings};
use crate::state::AppState;
use std::path::PathBuf;
use tauri::{AppHandle, State};

/// Folders that may hold `python/rvc_service.py` or a virtual environment.
fn search_roots(state: &AppState) -> Vec<PathBuf> {
    let mut roots: Vec<PathBuf> = Vec::new();
    if let Ok(cwd) = std::env::current_dir() {
        roots.push(cwd.clone());
        if let Some(p) = cwd.parent() {
            roots.push(p.to_path_buf());
        }
    }
    if let Ok(exe) = std::env::current_exe() {
        let mut cur = exe.parent().map(|p| p.to_path_buf());
        for _ in 0..4 {
            if let Some(dir) = cur {
                roots.push(dir.clone());
                cur = dir.parent().map(|p| p.to_path_buf());
            }
        }
    }
    roots.push(state.dirs.data.clone());
    roots
}

fn find_service(roots: &[PathBuf]) -> Option<PathBuf> {
    roots.iter().map(|r| r.join("python").join("rvc_service.py")).find(|p| p.exists())
}

/// Locate python + `rvc_service.py` from user settings, env, or by searching the machine.
fn configure_sidecar(state: &AppState) {
    let settings = state.settings.snapshot();
    let custom_py = settings
        .ai
        .python_path
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(PathBuf::from)
        // A Store / Python-Manager launcher shim can't run the sidecar; fall back to auto-detect.
        .filter(|p| crate::rvc::sidecar::launcher_shim_reason(p).is_none());
    let custom_sc = settings
        .ai
        .service_path
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(PathBuf::from);

    let roots = search_roots(state);

    let python = if let Some(p) = custom_py {
        Some(p)
    } else if let Some(p) = state.setup.python() {
        // Set up at the user's request, so it wins over what happens to be there.
        Some(p)
    } else if let Ok(p) = std::env::var("RVC_PYTHON") {
        Some(PathBuf::from(p))
    } else {
        crate::rvc::python::find(&roots)
    };

    let script = if let Some(s) = custom_sc {
        Some(s)
    } else if let Ok(s) = std::env::var("RVC_SERVICE") {
        Some(PathBuf::from(s))
    } else {
        find_service(&roots).or_else(|| Some(state.dirs.data.join("python").join("rvc_service.py")))
    };

    if let (Some(py), Some(sc)) = (python, script) {
        let cwd = sc.parent().map(|p| p.to_path_buf());
        state.rvc.configure(py, sc, cwd);
    } else {
        state.rvc.clear_config();
    }
}

/// `rvc_find_index(path) -> string | null` — the index lying next to a checkpoint.
#[tauri::command(async)]
pub fn rvc_find_index(path: String) -> Option<String> {
    find_sibling_index(std::path::Path::new(&path)).map(|p| p.to_string_lossy().to_string())
}

/// `rvc_import_model(path, indexPath, name, icon) -> RvcModel`.
#[tauri::command]
pub async fn rvc_import_model(
    state: State<'_, AppState>,
    path: String,
    index_path: Option<String>,
    name: String,
    icon: String,
) -> Result<RvcModel> {
    configure_sidecar(&state);
    let models_dir = state.models.dir.clone();
    let mut model = tauri::async_runtime::spawn_blocking(move || {
        let index = index_path.map(PathBuf::from);
        crate::rvc::models::import(&PathBuf::from(&path), index.as_deref(), &models_dir, None)
    })
    .await
    .map_err(|e| VomicError::Rvc(format!("import task failed: {e}")))??;
    set_look(&mut model, &name, icon);
    state.db.upsert_model(&model)?;
    Ok(model)
}

/// `rvc_update_model(id, indexPath, name, icon) -> RvcModel`. `indexPath` is the
/// stored one to keep it, another file to replace it, or null to take it out.
/// A loaded model uses the new index once it is loaded again.
#[tauri::command]
pub async fn rvc_update_model(
    state: State<'_, AppState>,
    id: String,
    index_path: Option<String>,
    name: String,
    icon: String,
) -> Result<RvcModel> {
    let mut model = state
        .db
        .get_model(&id)?
        .ok_or_else(|| VomicError::Rvc(format!("model not found: {id}")))?;
    let replaced = if index_path == model.index_path { None } else { model.index_path.clone() };
    if index_path != model.index_path {
        let models_dir = state.models.dir.clone();
        model.index_path = match index_path {
            Some(path) => Some(
                tauri::async_runtime::spawn_blocking(move || {
                    crate::rvc::models::store_index(&id, &PathBuf::from(path), &models_dir)
                })
                .await
                .map_err(|e| VomicError::Rvc(format!("index task failed: {e}")))??,
            ),
            None => None,
        };
    }
    set_look(&mut model, &name, icon);
    model.updated_at = crate::util::now_iso();
    state.db.upsert_model(&model)?;
    // Only now that nothing refers to it any more, and only Vomic's own copy.
    if let Some(old) = replaced.map(PathBuf::from).filter(|p| p.starts_with(&state.models.dir)) {
        let _ = std::fs::remove_file(old);
    }
    model.loaded = state.rvc.loaded_model_id().as_deref() == Some(model.id.as_str());
    Ok(model)
}

/// The name and icon chosen for a voice. Without a name it keeps the one it has.
fn set_look(model: &mut RvcModel, name: &str, icon: String) {
    let name: String = name.trim().chars().take(60).collect();
    if !name.is_empty() {
        model.name = name;
    }
    model.icon = icon;
}

/// `rvc_list_models() -> RvcModel[]`.
#[tauri::command]
pub fn rvc_list_models(state: State<'_, AppState>) -> Result<Vec<RvcModel>> {
    let mut models = state.db.list_models()?;
    // The stored flag outlives the sidecar; only the running one knows.
    let loaded = state.rvc.loaded_model_id();
    for model in &mut models {
        model.loaded = loaded.as_deref() == Some(model.id.as_str());
    }
    Ok(models)
}

/// `rvc_set_enabled(enabled)` — put the AI voice in front of the effects, or
/// take it out again. The UI stores the choice with the other settings.
#[tauri::command]
pub fn rvc_set_enabled(state: State<'_, AppState>, enabled: bool) -> Result<()> {
    state.audio.set_rvc_enabled(enabled);
    Ok(())
}

/// `rvc_load_model(id)` — progress via `vomic://model`. Runs on a blocking pool so the UI stays smooth.
#[tauri::command]
pub async fn rvc_load_model(app: AppHandle, state: State<'_, AppState>, id: String) -> Result<()> {
    configure_sidecar(&state);
    let model = state
        .db
        .get_model(&id)?
        .ok_or_else(|| VomicError::Rvc(format!("model not found: {id}")))?;
    let settings = state.settings.snapshot().ai.rvc;

    events::emit_model(
        &app,
        ModelLoadProgress {
            model_id: id.clone(),
            progress: 0.0,
            phase: LoadPhase::Loading,
            message: Some("starting sidecar".into()),
        },
    );

    let app2 = app.clone();
    let id2 = id.clone();
    let path = model.model_path.clone();
    let index = model.index_path.clone();
    let rvc = state.rvc.clone();

    let res = tauri::async_runtime::spawn_blocking(move || {
        rvc.load_model(&path, index.as_deref(), &settings, |p, phase, msg| {
            events::emit_model(
                &app2,
                ModelLoadProgress {
                    model_id: id2.clone(),
                    progress: p,
                    phase: phase_from_str(phase),
                    message: msg.map(|s| s.to_string()),
                },
            );
        })
    })
    .await
    .map_err(|e| VomicError::Rvc(format!("load task failed: {e}")))?;

    match res {
        Ok(()) => {
            state.rvc.set_loaded_model_id(Some(id.clone()));
            state.audio.set_rvc_settings(state.settings.snapshot().ai.rvc);
            state.audio.set_rvc_model_loaded(true);
            state.db.set_model_loaded(&id, true)?;
            Ok(())
        }
        Err(e) => {
            state.rvc.set_loaded_model_id(None);
            state.audio.set_rvc_model_loaded(false);
            events::emit_model(
                &app,
                ModelLoadProgress {
                    model_id: id,
                    progress: 0.0,
                    phase: LoadPhase::Error,
                    message: Some(e.to_string()),
                },
            );
            Err(e)
        }
    }
}

/// `rvc_unload_model(id)`.
#[tauri::command]
pub async fn rvc_unload_model(state: State<'_, AppState>, id: String) -> Result<()> {
    // Disarm audio conversion first so the worker stops acquiring the sidecar lock.
    state.audio.set_rvc_model_loaded(false);
    let rvc = state.rvc.clone();
    tauri::async_runtime::spawn_blocking(move || rvc.unload_model())
        .await
        .map_err(|e| VomicError::Rvc(format!("unload task failed: {e}")))??;
    state.db.set_model_loaded(&id, false)?;
    Ok(())
}

/// `rvc_delete_model(id)`.
#[tauri::command]
pub async fn rvc_delete_model(state: State<'_, AppState>, id: String) -> Result<()> {
    if state.rvc.loaded_model_id().as_deref() == Some(id.as_str()) {
        state.audio.set_rvc_model_loaded(false);
        let rvc = state.rvc.clone();
        let _ = tauri::async_runtime::spawn_blocking(move || rvc.unload_model()).await;
    }
    if let Some(model) = state.db.get_model(&id)? {
        let models_dir = state.models.dir.clone();
        let _ = tauri::async_runtime::spawn_blocking(move || {
            let model_p = PathBuf::from(&model.model_path);
            if model_p.starts_with(&models_dir) {
                let _ = std::fs::remove_file(&model_p);
            }
            if let Some(idx) = model.index_path {
                let idx_p = PathBuf::from(idx);
                if idx_p.starts_with(&models_dir) {
                    let _ = std::fs::remove_file(&idx_p);
                }
            }
        })
        .await;
    }
    state.db.delete_model(&id)?;
    Ok(())
}

/// `rvc_update_settings(settings)`.
#[tauri::command(async)]
pub fn rvc_update_settings(state: State<'_, AppState>, settings: RvcSettings) -> Result<()> {
    state.audio.set_rvc_settings(settings.clone());
    state.settings.mutate(|s| {
        s.ai.rvc = settings;
    })?;
    Ok(())
}

/// `rvc_perf_stats() -> PerfStats`.
#[tauri::command]
pub fn rvc_perf_stats(state: State<'_, AppState>) -> Result<PerfStats> {
    // Real numbers only: engine latency/cpu/xruns blended with the perf monitor.
    let mut stats = crate::rvc::perf::snapshot(&state.audio, &state.perf);
    if let Some(ms) = state.rvc.last_latency_ms() {
        stats.inference_ms = Some(ms);
    }
    Ok(stats)
}

/// `rvc_hardware() -> HardwareInfo`.
#[tauri::command]
pub async fn rvc_hardware() -> Result<HardwareInfo> {
    tauri::async_runtime::spawn_blocking(hardware::detect)
        .await
        .map_err(|e| VomicError::Rvc(format!("hardware probe failed: {e}")))
}

/// Non-contract: report sidecar availability. Instant, unless `probe` asks for
/// the capability check (PyTorch, CUDA), which starts Python and takes seconds.
#[tauri::command]
pub async fn rvc_sidecar_status(
    state: State<'_, AppState>,
    probe: Option<bool>,
) -> Result<crate::rvc::SidecarStatusReport> {
    configure_sidecar(&state);
    let rvc = state.rvc.clone();
    let probe = probe.unwrap_or(false);
    tauri::async_runtime::spawn_blocking(move || {
        if probe {
            rvc.probe_capabilities(false);
        }
        Ok(rvc.status_report(false))
    })
    .await
    .map_err(|e| VomicError::Rvc(format!("status probe failed: {e}")))?
}

/// Non-contract: verify the sidecar process actually spawns and answers `ping`.
#[tauri::command]
pub async fn rvc_ping(
    state: State<'_, AppState>,
) -> Result<crate::rvc::SidecarStatusReport> {
    configure_sidecar(&state);
    let rvc = state.rvc.clone();
    tauri::async_runtime::spawn_blocking(move || -> Result<crate::rvc::SidecarStatusReport> {
        rvc.ping()?;
        Ok(rvc.status_report(true))
    })
    .await
    .map_err(|e| VomicError::Rvc(format!("ping task failed: {e}")))?
}

/// `rvc_setup_plan()` — whether the AI voice engine must be installed, and how
/// large that would be here.
#[tauri::command]
pub async fn rvc_setup_plan(state: State<'_, AppState>) -> Result<SetupPlan> {
    configure_sidecar(&state);
    let ready = state.rvc.python_path().is_some_and(|p| crate::rvc::python::has_torch(&p));
    let setup = state.setup.clone();
    tauri::async_runtime::spawn_blocking(move || setup.plan(ready))
        .await
        .map_err(|e| VomicError::Rvc(format!("set-up check failed: {e}")))
}

/// `rvc_setup_start()` — download and install it; progress via `vomic://setup`.
/// Returns when the engine is ready.
#[tauri::command]
pub async fn rvc_setup_start(app: AppHandle, state: State<'_, AppState>) -> Result<()> {
    configure_sidecar(&state);
    let lock = state
        .rvc
        .script_path()
        .or_else(|| find_service(&search_roots(&state)))
        .and_then(|script| script.parent().map(|dir| dir.join("requirements.lock")))
        .ok_or_else(|| VomicError::Rvc("the voice service is missing; install Vomic again".into()))?;
    let setup = state.setup.clone();
    tauri::async_runtime::spawn_blocking(move || setup.run(&lock, &|p| events::emit_setup(&app, p)))
        .await
        .map_err(|e| VomicError::Rvc(format!("set-up failed: {e}")))?
}

/// `rvc_setup_cancel()` — stop; a later start goes on with the downloads.
#[tauri::command]
pub fn rvc_setup_cancel(state: State<'_, AppState>) {
    state.setup.cancel();
}

fn phase_from_str(s: &str) -> LoadPhase {
    match s {
        "downloading" => LoadPhase::Downloading,
        "verifying" => LoadPhase::Verifying,
        "loading" => LoadPhase::Loading,
        "warming" => LoadPhase::Warming,
        "ready" => LoadPhase::Ready,
        "error" => LoadPhase::Error,
        _ => LoadPhase::Loading,
    }
}

/// Find the retrieval index that belongs to a checkpoint in the same folder.
///
/// RVC names them `added_IVF1186_Flat_nprobe_1_<model>_v2.index`, so besides
/// `<model>.index` this accepts any index whose name contains the model name.
/// An index that merely sits in the folder is never guessed: one from another
/// voice would pull the timbre towards that voice.
fn find_sibling_index(model: &std::path::Path) -> Option<PathBuf> {
    let stem = model.file_stem()?.to_string_lossy().to_lowercase();
    let mut found: Vec<(u8, String, PathBuf)> = std::fs::read_dir(model.parent()?)
        .ok()?
        .flatten()
        .filter_map(|entry| {
            let path = entry.path();
            if !path.extension()?.eq_ignore_ascii_case("index") {
                return None;
            }
            let name = path.file_stem()?.to_string_lossy().to_lowercase();
            let rank = if name == stem {
                0
            } else if !contains_name(&name, &stem) {
                return None;
            } else if name.starts_with("added_") {
                1
            } else if name.starts_with("trained_") {
                return None; // the empty intermediate file, without vectors
            } else {
                2
            };
            crate::rvc::models::check_index(&path).ok()?;
            Some((rank, name, path))
        })
        .collect();
    found.sort();
    found.into_iter().next().map(|(_, _, path)| path)
}

/// Whether `name` contains `stem` as a whole word ("astra" is not in "astra2").
fn contains_name(name: &str, stem: &str) -> bool {
    let edge = |c: Option<char>| !c.is_some_and(char::is_alphanumeric);
    !stem.is_empty()
        && name.match_indices(stem).any(|(i, _)| {
            edge(name[..i].chars().next_back()) && edge(name[i + stem.len()..].chars().next())
        })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn index_for(model: &str, files: &[&str]) -> Option<String> {
        let dir = std::env::temp_dir().join(format!("vomic-test-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        for f in files {
            // The head of an index with nine vectors.
            let head = [&b"IwFl"[..], &768i32.to_le_bytes(), &9i64.to_le_bytes()].concat();
            std::fs::write(dir.join(f), head).unwrap();
        }
        let found = find_sibling_index(&dir.join(model));
        let _ = std::fs::remove_dir_all(&dir);
        found.map(|p| p.file_name().unwrap().to_string_lossy().to_string())
    }

    #[test]
    fn finds_the_index_rvc_writes() {
        let added = "added_IVF1186_Flat_nprobe_1_Astra2_v2.index";
        assert_eq!(index_for("Astra2.pth", &[added]).as_deref(), Some(added));
        assert_eq!(
            index_for("Astra2.pth", &[added, "Astra2.index"]).as_deref(),
            Some("Astra2.index")
        );
    }

    #[test]
    fn ignores_indexes_of_other_voices() {
        assert_eq!(index_for("Astra.pth", &["added_IVF9_Flat_Astra2_v2.index"]), None);
        assert_eq!(index_for("Astra2.pth", &["other.index", "trained_Astra2.index"]), None);
    }
}
