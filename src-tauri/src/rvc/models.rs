//! RVC model import + storage.
//!
//! ## Security stance
//!
//! `.pth` checkpoints are PyTorch pickles. **This module never unpickles,
//! never executes torch code, and never imports the file into a Python
//! process during import.** The bytes are treated as opaque: we compute their
//! SHA-256, copy them into `app_data_dir/models`, and infer the *declared*
//! format + sample rate from the filename and a tiny, non-executing header
//! sniff (looking for a plain `sample_rate=` / `sr=` token or a `v2`/`40k`/`48k`
//! marker in the name). Anything unrecognised is recorded as `format: "pth"`.
//!
//! Actual loading into the inference runtime happens only inside the sandboxed
//! sidecar, on explicit user action.

use crate::error::{Result, VomicError};
use crate::types::RvcModel;
use crate::util;
use sha2::{Digest, Sha256};
use std::path::{Path, PathBuf};

/// Compute the SHA-256 hex digest of a file (streamed, constant memory).
pub fn sha256_file(path: &Path) -> Result<String> {
    use std::io::Read;
    let mut file = std::fs::File::open(path)?;
    let mut hasher = Sha256::new();
    // `Sha256` implements neither `io::Write` nor `io::copy`'s sink in all
    // configurations, so feed it explicit chunks.
    let mut buf = [0u8; 64 * 1024];
    loop {
        let n = file.read(&mut buf)?;
        if n == 0 {
            break;
        }
        hasher.update(&buf[..n]);
    }
    Ok(hex::encode(hasher.finalize()))
}

/// Sniff a declared sample rate from the filename or a short byte prefix,
/// without executing anything.
pub fn sniff_sample_rate(path: &Path) -> u32 {
    let name = path
        .file_name()
        .map(|s| s.to_string_lossy().to_lowercase())
        .unwrap_or_default();
    for (needle, sr) in [
        ("48k", 48000u32),
        ("40k", 40000),
        ("44k", 44100),
        ("32k", 32000),
        ("16k", 16000),
    ] {
        if name.contains(needle) {
            return sr;
        }
    }
    // non-executing header sniff: scan the first 4 KiB for a rate token
    if let Ok(mut f) = std::fs::File::open(path) {
        use std::io::Read;
        let mut buf = [0u8; 4096];
        if let Ok(n) = f.read(&mut buf) {
            let text = String::from_utf8_lossy(&buf[..n]).to_lowercase();
            for (needle, sr) in [
                ("sample_rate=48000", 48000u32),
                ("sample_rate=40000", 40000),
                ("sr=48000", 48000),
                ("sr=40000", 40000),
            ] {
                if text.contains(needle) {
                    return sr;
                }
            }
        }
    }
    40000 // RVC's common default
}

/// Guess the checkpoint format string from the filename.
pub fn sniff_format(path: &Path) -> String {
    let name = path
        .file_name()
        .map(|s| s.to_string_lossy().to_lowercase())
        .unwrap_or_default();
    if name.contains("v2") {
        "rvc-v2".into()
    } else if name.contains("v1") {
        "rvc-v1".into()
    } else {
        "pth".into()
    }
}

/// Whether a file can serve as a retrieval index, judged by the head every
/// FAISS index starts with: a type beginning with `I`, dimensions, vector count.
///
/// RVC also leaves a `trained_….index` behind that holds no vectors. It looks
/// right by name and would silently do nothing.
pub fn check_index(path: &Path) -> Result<()> {
    use std::io::Read;
    let mut head = [0u8; 16];
    let whole = std::fs::File::open(path)?.read_exact(&mut head).is_ok();
    let dim = i32::from_le_bytes([head[4], head[5], head[6], head[7]]);
    if !whole || head[0] != b'I' || !(1..=65_536).contains(&dim) {
        return Err(VomicError::Rvc("This is not an RVC index file.".into()));
    }
    if head[8..16] == [0; 8] {
        return Err(VomicError::Rvc(
            "This index is empty. Choose the one whose name starts with added_.".into(),
        ));
    }
    Ok(())
}

/// Copy an index next to the model it belongs to. The name stays readable,
/// and an index that is being replaced is not overwritten.
pub fn store_index(id: &str, index_path: &Path, models_dir: &Path) -> Result<String> {
    check_index(index_path)?;
    let stem: String = index_path
        .file_stem()
        .map(|s| s.to_string_lossy().chars().take(80).collect())
        .unwrap_or_default();
    let mut dest = models_dir.join(format!("{id}-{stem}.index"));
    if dest.exists() {
        let unique = uuid::Uuid::new_v4().simple().to_string();
        dest = models_dir.join(format!("{id}-{stem}-{}.index", &unique[..6]));
    }
    std::fs::copy(index_path, &dest)?;
    Ok(dest.to_string_lossy().to_string())
}

/// Import a `.pth` (and optional `.index`) into the models directory.
///
/// Returns the [`RvcModel`] row that should be persisted by the caller.
pub fn import(
    model_path: &Path,
    index_path: Option<&Path>,
    models_dir: &Path,
    pack_id: Option<String>,
) -> Result<RvcModel> {
    if !model_path.exists() {
        return Err(VomicError::Rvc(format!(
            "model not found: {}",
            model_path.display()
        )));
    }
    let ext = model_path
        .extension()
        .map(|e| e.to_string_lossy().to_lowercase())
        .unwrap_or_default();
    if !matches!(ext.as_str(), "pth" | "pt" | "bin") {
        return Err(VomicError::Rvc(format!(
            "unsupported checkpoint extension: .{ext} (expected .pth/.pt)"
        )));
    }
    if let Some(index) = index_path {
        check_index(index)?; // before a large checkpoint is copied for nothing
    }
    std::fs::create_dir_all(models_dir)?;

    let id = uuid::Uuid::new_v4().to_string();
    let stem = model_path
        .file_stem()
        .map(|s| s.to_string_lossy().to_string())
        .unwrap_or_else(|| id.clone());

    let dest_model = models_dir.join(format!("{id}-{stem}.pth"));
    std::fs::copy(model_path, &dest_model)?;
    let sha256 = sha256_file(&dest_model)?;

    let dest_index = match index_path {
        Some(index) => Some(store_index(&id, index, models_dir)?),
        None => None,
    };

    let now = util::now_iso();
    Ok(RvcModel {
        id,
        name: stem.clone(),
        description: String::new(),
        accent: "#6D6AE0".into(),
        icon: "mic".into(),
        width: 0.7,
        created_at: now.clone(),
        updated_at: now,
        model_path: dest_model.to_string_lossy().to_string(),
        index_path: dest_index,
        sha256,
        format: sniff_format(&dest_model),
        sample_rate: sniff_sample_rate(&dest_model),
        loaded: false,
        pack_id,
        tags: Vec::new(),
        favorite: false,
    })
}

/// Delete a voice's files, but only Vomic's own copies.
pub fn remove(model: &RvcModel, models_dir: &Path) -> Result<()> {
    for path in model.index_path.iter().chain([&model.model_path]).map(Path::new) {
        if !path.starts_with(models_dir) {
            continue;
        }
        match std::fs::remove_file(path) {
            Err(e) if e.kind() != std::io::ErrorKind::NotFound => {
                return Err(VomicError::Rvc(format!("Could not delete \"{}\": {e}", model.name)));
            }
            _ => {}
        }
    }
    Ok(())
}

/// Validate a stored model's integrity against a known digest.
pub fn verify(path: &Path, expected_sha256: &str) -> Result<bool> {
    let actual = sha256_file(path)?;
    Ok(actual.eq_ignore_ascii_case(expected_sha256))
}

/// Resolve the models directory inside an app data dir.
pub fn models_dir(app_data: &Path) -> PathBuf {
    app_data.join("models")
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;

    #[test]
    fn import_copies_and_hashes() {
        let tmp = std::env::temp_dir().join(format!("vomic-test-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&tmp).unwrap();
        let src = tmp.join("MyVoice_40k.pth");
        let mut f = std::fs::File::create(&src).unwrap();
        f.write_all(b"not-a-real-checkpoint").unwrap();
        drop(f);

        let models = tmp.join("models");
        let m = import(&src, None, &models, None).unwrap();
        assert_eq!(m.sample_rate, 40000);
        assert!(!m.sha256.is_empty());
        assert!(Path::new(&m.model_path).exists());
        let _ = std::fs::remove_dir_all(&tmp);
    }

    /// The head of a FAISS index: type, dimensions, vector count.
    fn index_bytes(kind: &[u8; 4], total: i64) -> Vec<u8> {
        [&kind[..], &768i32.to_le_bytes(), &total.to_le_bytes(), &[0; 32]].concat()
    }

    #[test]
    fn stores_a_chosen_index_and_refuses_useless_ones() {
        let tmp = std::env::temp_dir().join(format!("vomic-test-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&tmp).unwrap();
        let (src, models) = (tmp.join("voice.pth"), tmp.join("models"));
        std::fs::write(&src, b"x").unwrap();
        let index = |name: &str, bytes: &[u8]| {
            let path = tmp.join(name);
            std::fs::write(&path, bytes).unwrap();
            path
        };
        let good = index("added_other name.index", &index_bytes(b"IwFl", 9));
        let empty = index("trained_voice.index", &index_bytes(b"IwFl", 0));
        let text = index("notes.index", b"this is only a text file");

        let model = import(&src, Some(&good), &models, None).unwrap();
        let stored = model.index_path.unwrap();
        assert!(stored.ends_with("-added_other name.index"));
        assert_eq!(std::fs::read(&stored).unwrap(), std::fs::read(&good).unwrap());
        // The same name again leaves the first file alone.
        let second = store_index(&model.id, &good, &models).unwrap();
        assert!(second != stored && Path::new(&second).exists());

        let before = std::fs::read_dir(&models).unwrap().count();
        assert!(import(&src, Some(&empty), &models, None).unwrap_err().to_string().contains("added_"));
        assert!(import(&src, Some(&text), &models, None).is_err());
        assert!(import(&src, Some(&tmp.join("gone.index")), &models, None).is_err());
        assert_eq!(std::fs::read_dir(&models).unwrap().count(), before);
        let _ = std::fs::remove_dir_all(&tmp);
    }

    #[test]
    fn deleting_a_voice_leaves_the_files_it_came_from() {
        let tmp = std::env::temp_dir().join(format!("vomic-test-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&tmp).unwrap();
        let (src, index, models) = (tmp.join("voice.pth"), tmp.join("voice.index"), tmp.join("models"));
        std::fs::write(&src, b"x").unwrap();
        std::fs::write(&index, index_bytes(b"IwFl", 9)).unwrap();
        let voice = import(&src, Some(&index), &models, None).unwrap();
        let other = import(&src, None, &models, None).unwrap();

        remove(&voice, &models).unwrap();
        assert!(!Path::new(&voice.model_path).exists());
        assert!(!Path::new(voice.index_path.as_ref().unwrap()).exists());
        assert!(src.exists() && index.exists() && Path::new(&other.model_path).exists());
        remove(&voice, &models).unwrap(); // already gone is fine

        // A file outside of Vomic's folder is not its to delete.
        let foreign = RvcModel { model_path: src.to_string_lossy().to_string(), ..other };
        remove(&foreign, &models).unwrap();
        assert!(src.exists());
        let _ = std::fs::remove_dir_all(&tmp);
    }

    #[test]
    fn rejects_wrong_extension() {
        let tmp = std::env::temp_dir().join(format!("vomic-test-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&tmp).unwrap();
        let src = tmp.join("voice.txt");
        std::fs::write(&src, b"x").unwrap();
        let r = import(&src, None, &tmp, None);
        assert!(r.is_err());
        let _ = std::fs::remove_dir_all(&tmp);
    }
}
