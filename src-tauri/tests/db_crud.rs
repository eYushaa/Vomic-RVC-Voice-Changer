//! Integration: SQLite CRUD round-trips for recordings, models and packs.

use vomic_lib::db::Db;
use vomic_lib::types::{AudioFormat, RecordingMeta, RvcModel};

fn temp_db() -> (Db, std::path::PathBuf) {
    let dir = std::env::temp_dir().join(format!("vomic-db-test-{}", uuid::Uuid::new_v4()));
    std::fs::create_dir_all(&dir).unwrap();
    let db = Db::open(&dir.join("test.db")).unwrap();
    (db, dir)
}

fn sample_recording(id: &str) -> RecordingMeta {
    RecordingMeta {
        id: id.into(),
        name: "take".into(),
        created_at: vomic_lib::util::now_iso(),
        duration_ms: 1234.0,
        effect_id: Some("studio".into()),
        accent: "#4F6E8C".into(),
        path: "/tmp/take.wav".into(),
        original_path: None,
        format: AudioFormat::Wav,
        sample_rate: 48000,
        bit_depth: 24,
        channels: 1,
        bytes: 4096,
        peaks: vec![0.1, 0.2, 0.3],
        favorite: false,
        tags: vec!["voice".into()],
    }
}

#[test]
fn recording_crud_roundtrip() {
    let (db, dir) = temp_db();
    let rec = sample_recording("rec-1");
    db.insert_recording(&rec).unwrap();

    let all = db.list_recordings().unwrap();
    assert_eq!(all.len(), 1);
    assert_eq!(all[0].id, "rec-1");
    assert_eq!(all[0].peaks, vec![0.1, 0.2, 0.3]);
    assert_eq!(all[0].tags, vec!["voice"]);

    assert!(db.get_recording("rec-1").unwrap().is_some());
    db.delete_recording("rec-1").unwrap();
    assert!(db.list_recordings().unwrap().is_empty());

    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn model_crud_roundtrip() {
    let (db, dir) = temp_db();
    let now = vomic_lib::util::now_iso();
    let model = RvcModel {
        id: "m1".into(),
        name: "Narrator".into(),
        description: "warm".into(),
        accent: "#5269E8".into(),
        icon: "chip".into(),
        width: 0.7,
        created_at: now.clone(),
        updated_at: now,
        model_path: "/models/x.pth".into(),
        index_path: None,
        sha256: "a".repeat(64),
        format: "rvc-v2".into(),
        sample_rate: 40000,
        loaded: false,
        pack_id: None,
        tags: vec![],
        favorite: true,
    };
    db.upsert_model(&model).unwrap();
    db.set_model_loaded("m1", true).unwrap();

    let list = db.list_models().unwrap();
    assert_eq!(list.len(), 1);
    assert!(list[0].loaded);
    assert!(list[0].favorite);

    db.delete_model("m1").unwrap();
    assert!(db.list_models().unwrap().is_empty());

    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn pack_version_tracking() {
    let (db, dir) = temp_db();
    db.upsert_pack("pack-x", "X", "1.0.0", "effect", "{}").unwrap();
    assert_eq!(db.installed_pack_version("pack-x").unwrap(), Some("1.0.0".into()));
    db.remove_pack("pack-x").unwrap();
    assert_eq!(db.installed_pack_version("pack-x").unwrap(), None);
    let _ = std::fs::remove_dir_all(&dir);
}
