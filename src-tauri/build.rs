//! Build script: hands control to Tauri's code generator.
//!
//! `tauri_build::build()` emits the capability/permission schemas and the
//! Windows resource metadata. It requires `tauri.conf.json` and the icon set
//! referenced from `bundle.icon` to exist (see `icons/README.md`).

use std::path::Path;

fn main() {
    private_parts();
    tauri_build::build()
}

/// `private/` holds parts that are not in the public source. With it, the app
/// has them (`cfg(vomic_private)`); without it, or with `VOMIC_PRIVATE=0`, the
/// app is complete but for them.
fn private_parts() {
    println!("cargo:rustc-check-cfg=cfg(vomic_private)");
    println!("cargo:rerun-if-env-changed=VOMIC_PRIVATE");
    println!("cargo:rerun-if-env-changed=VOMIC_PRIVATE_CONFIG");
    let here = std::env::var("CARGO_MANIFEST_DIR").expect("set by cargo");
    let folder = Path::new(&here).join("private");
    let config = std::env::var("VOMIC_PRIVATE_CONFIG").map_or(folder.join("config.json"), Into::into);
    if !folder.join("mod.rs").is_file() || std::env::var("VOMIC_PRIVATE").as_deref() == Ok("0") {
        return;
    }
    println!("cargo:rustc-cfg=vomic_private");
    println!("cargo:rustc-env=VOMIC_PRIVATE_CONFIG={}", config.display());
}
