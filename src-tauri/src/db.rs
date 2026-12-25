//! SQLite persistence layer (rusqlite, bundled).
//!
//! One database at `app_data_dir/vomic.db`. Migrations run on open and are
//! forward-only. All CRUD used by the command layer lives here as typed
//! methods returning the shared serde types, so commands never touch SQL.

use crate::error::{Result, VomicError};
use crate::types::{AudioFormat, RecordingMeta, RvcModel};
use parking_lot::Mutex;
use rusqlite::{params, Connection};
use std::path::Path;

/// Embedded schema. `user_version` tracks the applied migration count.
const MIGRATIONS: &[&str] = &[
    // 0 → 1
    r#"
    CREATE TABLE IF NOT EXISTS recordings (
        id           TEXT PRIMARY KEY,
        path         TEXT NOT NULL,
        original_path TEXT,
        name         TEXT NOT NULL,
        created_at   TEXT NOT NULL,
        duration_ms  REAL NOT NULL,
        sample_rate  INTEGER NOT NULL,
        channels     INTEGER NOT NULL,
        format       TEXT NOT NULL,
        bit_depth    INTEGER NOT NULL,
        effect_id    TEXT,
        accent       TEXT NOT NULL DEFAULT '#343432',
        favorite     INTEGER NOT NULL DEFAULT 0,
        tags_json    TEXT NOT NULL DEFAULT '[]',
        bytes        INTEGER NOT NULL DEFAULT 0,
        peaks_json   TEXT NOT NULL DEFAULT '[]',
        trimmed_of   TEXT
    );
    CREATE TABLE IF NOT EXISTS models (
        id           TEXT PRIMARY KEY,
        name         TEXT NOT NULL,
        description  TEXT NOT NULL DEFAULT '',
        accent       TEXT NOT NULL DEFAULT '#6D6AE0',
        icon         TEXT NOT NULL DEFAULT 'circuit',
        width        REAL NOT NULL DEFAULT 0.7,
        model_path   TEXT NOT NULL,
        index_path   TEXT,
        sha256       TEXT NOT NULL,
        format       TEXT NOT NULL,
        sample_rate  INTEGER NOT NULL,
        pack_id      TEXT,
        tags_json    TEXT NOT NULL DEFAULT '[]',
        favorite     INTEGER NOT NULL DEFAULT 0,
        created_at   TEXT NOT NULL,
        updated_at   TEXT NOT NULL,
        loaded       INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS presets (
        id           TEXT PRIMARY KEY,
        name         TEXT NOT NULL,
        description  TEXT NOT NULL DEFAULT '',
        accent       TEXT NOT NULL DEFAULT '#343432',
        icon         TEXT NOT NULL DEFAULT 'sliders',
        width        REAL NOT NULL DEFAULT 0.7,
        chain_json   TEXT NOT NULL,
        intensity    REAL NOT NULL DEFAULT 0.5,
        created_at   TEXT NOT NULL,
        updated_at   TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS installed_packs (
        id            TEXT PRIMARY KEY,
        name          TEXT NOT NULL,
        version       TEXT NOT NULL,
        kind          TEXT NOT NULL,
        manifest_json TEXT NOT NULL,
        installed_at  TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS collections (
        id         TEXT PRIMARY KEY,
        name       TEXT NOT NULL,
        created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS collection_items (
        collection_id TEXT NOT NULL,
        item_id       TEXT NOT NULL,
        item_kind     TEXT NOT NULL,
        PRIMARY KEY (collection_id, item_id, item_kind)
    );
    "#,
];

/// Thread-safe database handle. rusqlite `Connection` is `Send` but not `Sync`,
/// so we guard it with a mutex; every call is short and never made from the
/// realtime audio thread.
pub struct Db {
    conn: Mutex<Connection>,
}

impl Db {
    /// Open (creating if needed) and migrate the database.
    pub fn open(path: &Path) -> Result<Self> {
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent)?;
        }
        let conn = Connection::open(path).map_err(|e| VomicError::Db(e.to_string()))?;
        conn.pragma_update(None, "journal_mode", "WAL")
            .map_err(|e| VomicError::Db(e.to_string()))?;
        conn.pragma_update(None, "foreign_keys", "ON")
            .map_err(|e| VomicError::Db(e.to_string()))?;
        let db = Self {
            conn: Mutex::new(conn),
        };
        db.migrate()?;
        Ok(db)
    }

    fn migrate(&self) -> Result<()> {
        let conn = self.conn.lock();
        let applied: i64 = conn
            .query_row("PRAGMA user_version", [], |r| r.get(0))
            .map_err(|e| VomicError::Db(e.to_string()))?;
        for (i, stmt) in MIGRATIONS.iter().enumerate() {
            let version = (i + 1) as i64;
            if applied < version {
                conn.execute_batch(stmt)
                    .map_err(|e| VomicError::Db(e.to_string()))?;
                conn.pragma_update(None, "user_version", version)
                    .map_err(|e| VomicError::Db(e.to_string()))?;
            }
        }
        Ok(())
    }

    /* ------------------------------------------------------- recordings */

    pub fn insert_recording(&self, m: &RecordingMeta) -> Result<()> {
        let conn = self.conn.lock();
        conn.execute(
            "INSERT OR REPLACE INTO recordings
             (id, path, original_path, name, created_at, duration_ms, sample_rate,
              channels, format, bit_depth, effect_id, accent, favorite, tags_json,
              bytes, peaks_json, trimmed_of)
             VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,?16,?17)",
            params![
                m.id,
                m.path,
                m.original_path,
                m.name,
                m.created_at,
                m.duration_ms,
                m.sample_rate,
                m.channels,
                format_to_str(m.format),
                m.bit_depth,
                m.effect_id,
                m.accent,
                m.favorite as i32,
                serde_json::to_string(&m.tags).unwrap_or_else(|_| "[]".into()),
                m.bytes as i64,
                serde_json::to_string(&m.peaks).unwrap_or_else(|_| "[]".into()),
                Option::<String>::None,
            ],
        )
        .map_err(|e| VomicError::Db(e.to_string()))?;
        Ok(())
    }

    pub fn list_recordings(&self) -> Result<Vec<RecordingMeta>> {
        let conn = self.conn.lock();
        let mut stmt = conn
            .prepare(
                "SELECT id,path,original_path,name,created_at,duration_ms,sample_rate,
                        channels,format,bit_depth,effect_id,accent,favorite,tags_json,
                        bytes,peaks_json
                 FROM recordings ORDER BY created_at DESC",
            )
            .map_err(|e| VomicError::Db(e.to_string()))?;
        let rows = stmt
            .query_map([], |r| {
                Ok(RecordingMeta {
                    id: r.get(0)?,
                    path: r.get(1)?,
                    original_path: r.get(2)?,
                    name: r.get(3)?,
                    created_at: r.get(4)?,
                    duration_ms: r.get(5)?,
                    sample_rate: r.get(6)?,
                    channels: r.get(7)?,
                    format: str_to_format(&r.get::<_, String>(8)?),
                    bit_depth: r.get(9)?,
                    effect_id: r.get(10)?,
                    accent: r.get(11)?,
                    favorite: r.get::<_, i64>(12)? != 0,
                    tags: parse_json_strings(&r.get::<_, String>(13)?),
                    bytes: r.get::<_, i64>(14)? as u64,
                    peaks: parse_json_floats(&r.get::<_, String>(15)?),
                })
            })
            .map_err(|e| VomicError::Db(e.to_string()))?;
        let mut out = Vec::new();
        for row in rows {
            out.push(row.map_err(|e| VomicError::Db(e.to_string()))?);
        }
        Ok(out)
    }

    pub fn get_recording(&self, id: &str) -> Result<Option<RecordingMeta>> {
        Ok(self.list_recordings()?.into_iter().find(|r| r.id == id))
    }

    pub fn delete_recording(&self, id: &str) -> Result<()> {
        let conn = self.conn.lock();
        conn.execute("DELETE FROM recordings WHERE id = ?1", params![id])
            .map_err(|e| VomicError::Db(e.to_string()))?;
        Ok(())
    }

    /* ------------------------------------------------------------ models */

    pub fn upsert_model(&self, m: &RvcModel) -> Result<()> {
        let conn = self.conn.lock();
        conn.execute(
            "INSERT OR REPLACE INTO models
             (id,name,description,accent,icon,width,model_path,index_path,sha256,
              format,sample_rate,pack_id,tags_json,favorite,created_at,updated_at,loaded)
             VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,?16,?17)",
            params![
                m.id,
                m.name,
                m.description,
                m.accent,
                m.icon,
                m.width,
                m.model_path,
                m.index_path,
                m.sha256,
                m.format,
                m.sample_rate,
                m.pack_id,
                serde_json::to_string(&m.tags).unwrap_or_else(|_| "[]".into()),
                m.favorite as i32,
                m.created_at,
                m.updated_at,
                m.loaded as i32,
            ],
        )
        .map_err(|e| VomicError::Db(e.to_string()))?;
        Ok(())
    }

    pub fn list_models(&self) -> Result<Vec<RvcModel>> {
        let conn = self.conn.lock();
        let mut stmt = conn
            .prepare(
                "SELECT id,name,description,accent,icon,width,model_path,index_path,
                        sha256,format,sample_rate,pack_id,tags_json,favorite,
                        created_at,updated_at,loaded
                 FROM models ORDER BY created_at DESC",
            )
            .map_err(|e| VomicError::Db(e.to_string()))?;
        let rows = stmt
            .query_map([], |r| {
                Ok(RvcModel {
                    id: r.get(0)?,
                    name: r.get(1)?,
                    description: r.get(2)?,
                    accent: r.get(3)?,
                    icon: r.get(4)?,
                    width: r.get(5)?,
                    model_path: r.get(6)?,
                    index_path: r.get(7)?,
                    sha256: r.get(8)?,
                    format: r.get(9)?,
                    sample_rate: r.get(10)?,
                    pack_id: r.get(11)?,
                    tags: parse_json_strings(&r.get::<_, String>(12)?),
                    favorite: r.get::<_, i64>(13)? != 0,
                    created_at: r.get(14)?,
                    updated_at: r.get(15)?,
                    loaded: r.get::<_, i64>(16)? != 0,
                })
            })
            .map_err(|e| VomicError::Db(e.to_string()))?;
        let mut out = Vec::new();
        for row in rows {
            out.push(row.map_err(|e| VomicError::Db(e.to_string()))?);
        }
        Ok(out)
    }

    pub fn set_model_loaded(&self, id: &str, loaded: bool) -> Result<()> {
        let conn = self.conn.lock();
        let now = crate::util::now_iso();
        if loaded {
            conn.execute("UPDATE models SET loaded = 0", [])
                .map_err(|e| VomicError::Db(e.to_string()))?;
        }
        conn.execute(
            "UPDATE models SET loaded = ?2, updated_at = ?3 WHERE id = ?1",
            params![id, loaded as i32, now],
        )
        .map_err(|e| VomicError::Db(e.to_string()))?;
        Ok(())
    }

    pub fn delete_model(&self, id: &str) -> Result<()> {
        let conn = self.conn.lock();
        conn.execute("DELETE FROM models WHERE id = ?1", params![id])
            .map_err(|e| VomicError::Db(e.to_string()))?;
        Ok(())
    }

    pub fn get_model(&self, id: &str) -> Result<Option<RvcModel>> {
        Ok(self.list_models()?.into_iter().find(|m| m.id == id))
    }

    /* ----------------------------------------------------------- packs */

    pub fn upsert_pack(
        &self,
        id: &str,
        name: &str,
        version: &str,
        kind: &str,
        manifest_json: &str,
    ) -> Result<()> {
        let conn = self.conn.lock();
        conn.execute(
            "INSERT OR REPLACE INTO installed_packs
             (id,name,version,kind,manifest_json,installed_at)
             VALUES (?1,?2,?3,?4,?5,?6)",
            params![id, name, version, kind, manifest_json, crate::util::now_iso()],
        )
        .map_err(|e| VomicError::Db(e.to_string()))?;
        Ok(())
    }

    pub fn remove_pack(&self, id: &str) -> Result<()> {
        let conn = self.conn.lock();
        conn.execute("DELETE FROM installed_packs WHERE id = ?1", params![id])
            .map_err(|e| VomicError::Db(e.to_string()))?;
        Ok(())
    }

    pub fn installed_pack_version(&self, id: &str) -> Result<Option<String>> {
        let conn = self.conn.lock();
        let mut stmt = conn
            .prepare("SELECT version FROM installed_packs WHERE id = ?1")
            .map_err(|e| VomicError::Db(e.to_string()))?;
        let mut rows = stmt.query(params![id]).map_err(|e| VomicError::Db(e.to_string()))?;
        match rows.next().map_err(|e| VomicError::Db(e.to_string()))? {
            Some(row) => Ok(Some(row.get(0).map_err(|e| VomicError::Db(e.to_string()))?)),
            None => Ok(None),
        }
    }

    pub fn list_installed_packs(&self) -> Result<Vec<(String, String)>> {
        let conn = self.conn.lock();
        let mut stmt = conn
            .prepare("SELECT id, version FROM installed_packs")
            .map_err(|e| VomicError::Db(e.to_string()))?;
        let rows = stmt
            .query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))
            .map_err(|e| VomicError::Db(e.to_string()))?;
        let mut out = Vec::new();
        for row in rows {
            out.push(row.map_err(|e| VomicError::Db(e.to_string()))?);
        }
        Ok(out)
    }
}

fn format_to_str(f: AudioFormat) -> &'static str {
    match f {
        AudioFormat::Wav => "wav",
        AudioFormat::Flac => "flac",
        AudioFormat::Mp3 => "mp3",
        AudioFormat::Ogg => "ogg",
    }
}

fn str_to_format(s: &str) -> AudioFormat {
    match s {
        "flac" => AudioFormat::Flac,
        "mp3" => AudioFormat::Mp3,
        "ogg" => AudioFormat::Ogg,
        _ => AudioFormat::Wav,
    }
}

fn parse_json_floats(raw: &str) -> Vec<f32> {
    serde_json::from_str(raw).unwrap_or_default()
}

fn parse_json_strings(raw: &str) -> Vec<String> {
    serde_json::from_str(raw).unwrap_or_default()
}
