//! Integration: pack manifest validation + SHA-256 verification semantics.

use vomic_lib::pack::manifest;
use vomic_lib::rvc::models;
use std::io::Write;

#[test]
fn rejects_unmatched_schema() {
    let bad = r#"{ "manifestVersion": 2, "id": "", "name": "", "version": "x" }"#;
    assert!(manifest::parse(bad).is_err());
}

#[test]
fn valid_manifest_passes() {
    // `r##"…"##` so the `#112233` colour literals do not terminate the string.
    let good = r##"{
      "manifestVersion": 1,
      "id": "pack-ok",
      "name": "OK",
      "version": "1.2.3",
      "description": "d",
      "author": { "name": "A" },
      "license": "MIT",
      "kind": "preset-collection",
      "minAppVersion": "0.1.0",
      "accent": "#112233",
      "icon": "spark",
      "width": 0.5,
      "preset": {
        "name": "P", "description": "d", "accent": "#112233",
        "icon": "spark", "width": 0.5, "chain": [], "intensity": 0.5
      },
      "integrity": { "a.json": "0000000000000000000000000000000000000000000000000000000000000000" }
    }"##;
    assert!(manifest::parse(good).is_ok());
}

#[test]
fn sha256_verification_detects_tampering() {
    let dir = std::env::temp_dir().join(format!("vomic-sha-{}", uuid::Uuid::new_v4()));
    std::fs::create_dir_all(&dir).unwrap();
    let f = dir.join("data.bin");
    let mut fh = std::fs::File::create(&f).unwrap();
    fh.write_all(b"hello world").unwrap();
    drop(fh);

    let digest = models::sha256_file(&f).unwrap();
    assert!(models::verify(&f, &digest).unwrap());

    // flip a byte
    std::fs::write(&f, b"hello worlD").unwrap();
    assert!(!models::verify(&f, &digest).unwrap());

    let _ = std::fs::remove_dir_all(&dir);
}
