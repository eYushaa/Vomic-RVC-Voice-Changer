//! Platform-specific shims. On Windows this documents and lightly wraps WASAPI
//! concerns; on other targets the module is empty (CPAL abstracts the host).

#[cfg(target_os = "windows")]
pub mod windows;
