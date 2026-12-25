//! Discover catalog + pack install/uninstall/update.
//!
//! The catalog is **bundled locally** so Discover works offline; a remote
//! source can be layered on later without changing this interface. Install
//! reads a package archive (`.vomicpack`, a zip) from
//! `app_data_dir/pack-sources/<id>.vomicpack` — there is no network fetch in
//! this build, and a missing archive is reported clearly rather than faked.
//!
//! Safety guarantees on install:
//!   * every file's SHA-256 is verified against the manifest `integrity` map;
//!   * `minAppVersion` is checked against the running app version;
//!   * extraction rejects any entry whose path escapes the destination
//!     (zip-slip / absolute paths / `..`).
//!
//! matches frontend contract in src/core/audio/tauri-bridge.ts (`discover_catalog`)

use crate::db::Db;
use crate::error::{Result, VomicError};
use crate::events;
use crate::pack::manifest;
use crate::types::{
    DiscoverItem, DiscoverSection, LoadPhase, ModelLoadProgress, PackKind, PackUpdateStatus,
};
use parking_lot::Mutex;
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::io::Read;
use std::path::{Component, Path, PathBuf};
use tauri::AppHandle;

/// The bundled default catalog, mirroring
/// `src/components/discover/catalogFallback.ts` so the UI is identical offline.
pub fn default_catalog() -> Vec<DiscoverItem> {
    let mk = |id: &str,
              name: &str,
              description: &str,
              accent: &str,
              icon: &str,
              creator: &str,
              version: &str,
              size: u64,
              license: &str,
              rating: f32,
              downloads: u64,
              published_at: &str,
              sections: Vec<DiscoverSection>,
              kind: PackKind| DiscoverItem {
        id: id.into(),
        name: name.into(),
        description: description.into(),
        accent: accent.into(),
        icon: icon.into(),
        creator: creator.into(),
        version: version.into(),
        size,
        min_app_version: "0.1.0".into(),
        license: license.into(),
        rating,
        downloads,
        published_at: published_at.into(),
        sections,
        kind,
        installed: false,
        installed_version: None,
        update_available: false,
        preview_path: None,
    };

    vec![
        mk(
            "pack-vintage-collection",
            "Vintage Broadcast",
            "Six tape-and-valve voices inspired by 1960s radio drama.",
            "#B78A5B",
            "tape",
            "Vomic Labs",
            "1.4.0",
            2_400_000,
            "CC-BY-4.0",
            4.8,
            18_240,
            "2024-11-02T10:00:00Z",
            vec![DiscoverSection::Featured, DiscoverSection::Popular],
            PackKind::PresetCollection,
        ),
        mk(
            "pack-creature-voices",
            "Creature Voices",
            "Monster, demon and alien chains tuned for character work.",
            "#D84F52",
            "fang",
            "Night Workshop",
            "2.1.0",
            3_100_000,
            "MIT",
            4.6,
            9_310,
            "2024-12-18T10:00:00Z",
            vec![DiscoverSection::Trending, DiscoverSection::Community],
            PackKind::PresetCollection,
        ),
        mk(
            "pack-ai-narrator",
            "AI Narrator",
            "RVC checkpoint for a warm documentary narrator, with index file.",
            "#5269E8",
            "chip",
            "Echo Systems",
            "1.0.3",
            214_000_000,
            "Proprietary",
            4.9,
            41_220,
            "2025-01-09T10:00:00Z",
            vec![DiscoverSection::Featured, DiscoverSection::Ai, DiscoverSection::Popular],
            PackKind::AiVoice,
        ),
        mk(
            "pack-master-chain",
            "Master Chain",
            "Professional cleanup stack: denoise, EQ, compressor and limiter.",
            "#4B6B8A",
            "sliders",
            "Studio Tools",
            "1.2.0",
            640_000,
            "MIT",
            4.7,
            15_680,
            "2024-10-01T10:00:00Z",
            vec![DiscoverSection::Professional, DiscoverSection::Collections],
            PackKind::Effect,
        ),
        mk(
            "pack-cinematic-rooms",
            "Cinematic Rooms",
            "Eight convolution-style spaces from booth to cathedral.",
            "#355C79",
            "cathedral",
            "Aural Spaces",
            "3.0.1",
            5_800_000,
            "CC-BY-SA-4.0",
            4.5,
            7_740,
            "2025-02-14T10:00:00Z",
            vec![DiscoverSection::Recent, DiscoverSection::Collections],
            PackKind::PresetCollection,
        ),
        mk(
            "pack-retro-arcade",
            "Retro Arcade",
            "8-bit, glitch and cyber chains for game VO and streams.",
            "#4FA84F",
            "chip",
            "Pixel Voice",
            "1.1.0",
            1_200_000,
            "MIT",
            4.3,
            5_210,
            "2025-03-02T10:00:00Z",
            vec![DiscoverSection::Recent, DiscoverSection::Community],
            PackKind::Effect,
        ),
    ]
}

/// Manages catalog queries + installs.
pub struct PackManager {
    app_version: String,
    pack_sources: PathBuf,
    presets_dir: PathBuf,
    models_dir: PathBuf,
    /// Cached remote-catalog override (empty ⇒ use bundled catalog).
    remote: Mutex<Vec<DiscoverItem>>,
    db: Db,
}

impl PackManager {
    pub fn new(
        app_version: String,
        app_data: &Path,
        models_dir: PathBuf,
        db: Db,
    ) -> Self {
        let pack_sources = app_data.join("pack-sources");
        let presets_dir = app_data.join("presets");
        let _ = std::fs::create_dir_all(&pack_sources);
        let _ = std::fs::create_dir_all(&presets_dir);
        Self {
            app_version,
            pack_sources,
            presets_dir,
            models_dir,
            remote: Mutex::new(Vec::new()),
            db,
        }
    }

    /// The catalog annotated with installed/update state from the database.
    pub fn discover(&self) -> Result<Vec<DiscoverItem>> {
        let mut items = {
            let remote = self.remote.lock();
            if remote.is_empty() {
                default_catalog()
            } else {
                remote.clone()
            }
        };
        let installed: HashMap<String, String> = self
            .db
            .list_installed_packs()?
            .into_iter()
            .collect();
        for item in &mut items {
            if let Some(v) = installed.get(&item.id) {
                item.installed = true;
                item.installed_version = Some(v.clone());
                item.update_available = semver_gt(&item.version, v);
            } else {
                item.installed = false;
                item.installed_version = None;
                item.update_available = false;
            }
        }
        Ok(items)
    }

    /// Replace the catalog (e.g. from a future remote fetch).
    pub fn set_remote_catalog(&self, items: Vec<DiscoverItem>) {
        *self.remote.lock() = items;
    }

    fn find_item(&self, id: &str) -> Result<DiscoverItem> {
        self.discover()?
            .into_iter()
            .find(|i| i.id == id)
            .ok_or_else(|| VomicError::Pack(format!("unknown pack id: {id}")))
    }

    /// Install a pack from its local archive.
    pub fn install(&self, app: Option<AppHandle>, id: &str) -> Result<()> {
        let item = self.find_item(id)?;
        if !manifest::meets_min_app_version(&item.min_app_version, &self.app_version) {
            return Err(VomicError::Pack(format!(
                "pack {id} requires Vomic {} (running {})",
                item.min_app_version, self.app_version
            )));
        }

        let archive = self.pack_sources.join(format!("{id}.vomicpack"));
        if !archive.exists() {
            return Err(VomicError::Pack(format!(
                "pack archive not found at {}. This build ships the catalog but not \
                 remote downloads; place the .vomicpack file there to install.",
                archive.display()
            )));
        }

        emit(app.as_ref(), id, 0.1, LoadPhase::Verifying, Some("verifying manifest"));

        let file = std::fs::File::open(&archive)?;
        let mut zip = zip::ZipArchive::new(file)
            .map_err(|e| VomicError::Pack(format!("open archive: {e}")))?;

        // locate + parse the manifest
        let manifest_bytes = read_entry(&mut zip, "manifest.json")?;
        let manifest_json = String::from_utf8(manifest_bytes)
            .map_err(|e| VomicError::Pack(format!("manifest not UTF-8: {e}")))?;
        let m = manifest::parse(&manifest_json)?;
        if m.id != id {
            return Err(VomicError::Pack(format!(
                "manifest id {} does not match requested {id}",
                m.id
            )));
        }

        // 1) verify integrity of every declared file before extracting
        for (file_name, expected) in &m.integrity {
            let bytes = read_entry(&mut zip, file_name)?;
            let actual = sha256_hex(&bytes);
            if !actual.eq_ignore_ascii_case(expected) {
                return Err(VomicError::Pack(format!(
                    "integrity check failed for {file_name}: expected {expected}, got {actual}"
                )));
            }
        }
        emit(app.as_ref(), id, 0.5, LoadPhase::Verifying, Some("integrity verified"));

        // 2) safe extraction (zip-slip protected)
        let dest = self.pack_sources.join(format!("{id}-extracted"));
        let _ = std::fs::remove_dir_all(&dest);
        std::fs::create_dir_all(&dest)?;
        extract_safely(&mut zip, &dest)?;

        emit(app.as_ref(), id, 0.8, LoadPhase::Loading, Some("installing assets"));

        // 3) install presets/models/effect payloads
        self.install_payload(&m, &dest)?;

        // 4) record
        self.db
            .upsert_pack(&m.id, &m.name, &m.version, kind_str(m.kind), &manifest_json)?;

        emit(app.as_ref(), id, 1.0, LoadPhase::Ready, Some("installed"));
        Ok(())
    }

    fn install_payload(&self, m: &crate::types::PackManifest, extracted: &Path) -> Result<()> {
        if let Some(eff) = &m.effect {
            let chain_json = serde_json::to_string(&eff.chain)?;
            let preset = serde_json::json!({
                "id": m.id,
                "name": eff.name,
                "description": eff.description,
                "accent": eff.accent,
                "icon": eff.icon,
                "width": eff.width,
                "chain": eff.chain,
                "intensity": eff.intensity,
                "createdAt": crate::util::now_iso(),
                "updatedAt": crate::util::now_iso(),
            });
            let _ = chain_json;
            std::fs::write(
                self.presets_dir.join(format!("{}.json", m.id)),
                serde_json::to_string_pretty(&preset)?,
            )?;
        }
        if let Some(p) = &m.preset {
            let preset = serde_json::json!({
                "id": m.id,
                "name": p.name,
                "description": p.description,
                "accent": p.accent,
                "icon": p.icon,
                "width": p.width,
                "chain": p.chain,
                "intensity": p.intensity,
                "createdAt": crate::util::now_iso(),
                "updatedAt": crate::util::now_iso(),
            });
            std::fs::write(
                self.presets_dir.join(format!("{}.json", m.id)),
                serde_json::to_string_pretty(&preset)?,
            )?;
        }
        if let Some(models) = &m.models {
            for mr in models {
                let src = extracted.join(&mr.filename);
                if src.exists() {
                    let dest = self.models_dir.join(&mr.filename);
                    std::fs::create_dir_all(&self.models_dir)?;
                    std::fs::copy(&src, &dest)?;
                    // verify against the manifest digest
                    let bytes = std::fs::read(&dest)?;
                    let actual = sha256_hex(&bytes);
                    if !actual.eq_ignore_ascii_case(&mr.sha256) {
                        return Err(VomicError::Pack(format!(
                            "model {} failed post-copy verification",
                            mr.filename
                        )));
                    }
                }
            }
        }
        Ok(())
    }

    /// Remove a pack and its installed assets.
    pub fn uninstall(&self, id: &str) -> Result<()> {
        let _ = std::fs::remove_file(self.presets_dir.join(format!("{id}.json")));
        let extracted = self.pack_sources.join(format!("{id}-extracted"));
        let _ = std::fs::remove_dir_all(extracted);
        self.db.remove_pack(id)?;
        Ok(())
    }

    /// Compare installed version with the catalog version.
    pub fn check_update(&self, id: &str) -> Result<PackUpdateStatus> {
        let item = self.find_item(id)?;
        let installed = self.db.installed_pack_version(id)?;
        match installed {
            Some(v) => {
                let newer = semver_gt(&item.version, &v);
                Ok(PackUpdateStatus {
                    update_available: newer,
                    version: if newer { Some(item.version) } else { Some(v) },
                })
            }
            None => Ok(PackUpdateStatus {
                update_available: false,
                version: None,
            }),
        }
    }
}

/* ------------------------------------------------------------- helpers -- */

fn emit(app: Option<&AppHandle>, id: &str, progress: f32, phase: LoadPhase, message: Option<&str>) {
    if let Some(app) = app {
        events::emit_pack(
            app,
            ModelLoadProgress {
                model_id: id.into(),
                progress,
                phase,
                message: message.map(|s| s.to_string()),
            },
        );
    }
}

fn kind_str(k: PackKind) -> &'static str {
    match k {
        PackKind::Effect => "effect",
        PackKind::PresetCollection => "preset-collection",
        PackKind::AiVoice => "ai-voice",
    }
}

fn sha256_hex(bytes: &[u8]) -> String {
    let mut h = Sha256::new();
    h.update(bytes);
    hex::encode(h.finalize())
}

fn read_entry(zip: &mut zip::ZipArchive<std::fs::File>, name: &str) -> Result<Vec<u8>> {
    let mut entry = zip
        .by_name(name)
        .map_err(|e| VomicError::Pack(format!("archive entry {name}: {e}")))?;
    let mut buf = Vec::new();
    entry
        .read_to_end(&mut buf)
        .map_err(|e| VomicError::Pack(format!("read {name}: {e}")))?;
    Ok(buf)
}

/// Extract every entry, rejecting any path that escapes `dest`.
fn extract_safely(zip: &mut zip::ZipArchive<std::fs::File>, dest: &Path) -> Result<()> {
    for i in 0..zip.len() {
        let mut entry = zip
            .by_index(i)
            .map_err(|e| VomicError::Pack(e.to_string()))?;
        let raw_name = entry.name().to_string();
        let safe_rel = sanitize_path(&raw_name)
            .ok_or_else(|| VomicError::Pack(format!("unsafe archive path: {raw_name}")))?;
        let out_path = dest.join(&safe_rel);
        // final guard: canonical prefix check
        if !out_path.starts_with(dest) {
            return Err(VomicError::Pack(format!("zip-slip blocked: {raw_name}")));
        }
        if entry.is_dir() {
            std::fs::create_dir_all(&out_path)?;
            continue;
        }
        if let Some(parent) = out_path.parent() {
            std::fs::create_dir_all(parent)?;
        }
        let mut out = std::fs::File::create(&out_path)?;
        std::io::copy(&mut entry, &mut out)?;
    }
    Ok(())
}

/// Return a normalized, safe relative path or `None` if it escapes.
fn sanitize_path(name: &str) -> Option<PathBuf> {
    let p = Path::new(name);
    let mut out = PathBuf::new();
    for comp in p.components() {
        match comp {
            Component::Normal(part) => out.push(part),
            Component::CurDir => {}
            // reject ParentDir, RootDir, Prefix (drive letters)
            _ => return None,
        }
    }
    if out.as_os_str().is_empty() {
        None
    } else {
        Some(out)
    }
}

fn semver_gt(a: &str, b: &str) -> bool {
    match (semver::Version::parse(a), semver::Version::parse(b)) {
        (Ok(va), Ok(vb)) => va > vb,
        _ => false,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn catalog_has_expected_items() {
        let c = default_catalog();
        assert_eq!(c.len(), 6);
        assert!(c.iter().any(|i| i.id == "pack-ai-narrator"));
    }

    #[test]
    fn sanitize_blocks_traversal() {
        assert!(sanitize_path("../../evil").is_none());
        assert!(sanitize_path("/etc/passwd").is_none());
        assert!(sanitize_path("C:\\Windows\\x").is_none());
        assert_eq!(sanitize_path("presets/a.json"), Some(PathBuf::from("presets/a.json")));
    }

    #[test]
    fn semver_compare() {
        assert!(semver_gt("2.0.0", "1.9.9"));
        assert!(!semver_gt("1.0.0", "1.0.0"));
    }
}
