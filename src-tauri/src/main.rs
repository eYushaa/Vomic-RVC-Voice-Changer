// Prevents an extra console window on Windows in release builds.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

//! Vomic desktop entry point. All logic lives in the library so the same code
//! powers the mobile target.

fn main() {
    vomic_lib::run();
}
