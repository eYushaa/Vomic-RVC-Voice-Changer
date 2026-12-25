//! Effect package manager (Discover / marketplace).
//!
//! Packs are declarative-only. [`manifest`] validates the descriptor;
//! [`manager`] serves the bundled (offline) catalog and installs archives with
//! SHA-256 verification and zip-slip protection.

pub mod manager;
pub mod manifest;

pub use manager::PackManager;
