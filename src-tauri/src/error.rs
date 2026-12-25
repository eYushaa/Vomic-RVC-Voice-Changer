//! Error plumbing for the Vomic backend.
//!
//! Every fallible path returns [`Result<T>`] = `std::result::Result<T, VomicError>`.
//! Errors serialize to the frontend as `{ "kind": "...", "message": "..." }`
//! so the UI can branch on a stable `kind` without string-matching prose.

use serde::ser::SerializeStruct;
use serde::{Serialize, Serializer};

/// The single error type used across the whole native backend.
#[derive(Debug, thiserror::Error)]
pub enum VomicError {
    #[error("audio error: {0}")]
    Audio(String),
    #[error("device error: {0}")]
    Device(String),
    #[error("dsp error: {0}")]
    Dsp(String),
    #[error("io error: {0}")]
    Io(String),
    #[error("database error: {0}")]
    Db(String),
    #[error("rvc error: {0}")]
    Rvc(String),
    #[error("pack error: {0}")]
    Pack(String),
    #[error("config error: {0}")]
    Config(String),
    #[error("serde error: {0}")]
    Serde(String),
    #[error("permission error: {0}")]
    Permission(String),
    #[error("unsupported: {0}")]
    Unsupported(String),
}

impl VomicError {
    /// Stable, machine-readable discriminant surfaced to the frontend.
    pub fn kind(&self) -> &'static str {
        match self {
            VomicError::Audio(_) => "Audio",
            VomicError::Device(_) => "Device",
            VomicError::Dsp(_) => "Dsp",
            VomicError::Io(_) => "Io",
            VomicError::Db(_) => "Db",
            VomicError::Rvc(_) => "Rvc",
            VomicError::Pack(_) => "Pack",
            VomicError::Config(_) => "Config",
            VomicError::Serde(_) => "Serde",
            VomicError::Permission(_) => "Permission",
            VomicError::Unsupported(_) => "Unsupported",
        }
    }
}

impl Serialize for VomicError {
    fn serialize<S>(&self, serializer: S) -> std::result::Result<S::Ok, S::Error>
    where
        S: Serializer,
    {
        let mut st = serializer.serialize_struct("VomicError", 2)?;
        st.serialize_field("kind", self.kind())?;
        st.serialize_field("message", &self.to_string())?;
        st.end()
    }
}

impl From<std::io::Error> for VomicError {
    fn from(e: std::io::Error) -> Self {
        VomicError::Io(e.to_string())
    }
}

impl From<serde_json::Error> for VomicError {
    fn from(e: serde_json::Error) -> Self {
        VomicError::Serde(e.to_string())
    }
}

impl From<rusqlite::Error> for VomicError {
    fn from(e: rusqlite::Error) -> Self {
        VomicError::Db(e.to_string())
    }
}

impl From<zip::result::ZipError> for VomicError {
    fn from(e: zip::result::ZipError) -> Self {
        VomicError::Pack(e.to_string())
    }
}

impl From<tauri::Error> for VomicError {
    fn from(e: tauri::Error) -> Self {
        VomicError::Config(e.to_string())
    }
}

impl From<anyhow::Error> for VomicError {
    fn from(e: anyhow::Error) -> Self {
        VomicError::Config(e.to_string())
    }
}

/// Convenience alias used throughout the crate.
pub type Result<T> = std::result::Result<T, VomicError>;
