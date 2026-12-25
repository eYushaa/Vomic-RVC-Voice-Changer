//! `PackManifest` parsing + validation.
//!
//! A manifest is **pure declarative data**. Validation enforces the schema and
//! rejects anything that does not match it — there is no code path that
//! executes pack content. Every payload file referenced by `integrity` must
//! carry a well-formed SHA-256 digest.
//!
//! matches frontend contract in src/core/effects/types.ts (`PackManifest`)

use crate::error::{Result, VomicError};
use crate::types::{ChainModule, PackManifest};
use semver::Version;

/// Parse JSON into a manifest and validate it.
pub fn parse(json: &str) -> Result<PackManifest> {
    let m: PackManifest =
        serde_json::from_str(json).map_err(|e| VomicError::Pack(format!("manifest json: {e}")))?;
    validate(&m)?;
    Ok(m)
}

/// Validate a manifest against the schema rules.
pub fn validate(m: &PackManifest) -> Result<()> {
    if m.manifest_version != 1 {
        return Err(VomicError::Pack(format!(
            "unsupported manifestVersion {} (expected 1)",
            m.manifest_version
        )));
    }
    if m.id.trim().is_empty() {
        return Err(VomicError::Pack("manifest id is empty".into()));
    }
    if m.name.trim().is_empty() {
        return Err(VomicError::Pack("manifest name is empty".into()));
    }
    Version::parse(&m.version)
        .map_err(|e| VomicError::Pack(format!("manifest version not semver: {e}")))?;
    if !m.min_app_version.is_empty() {
        Version::parse(&m.min_app_version)
            .map_err(|e| VomicError::Pack(format!("minAppVersion not semver: {e}")))?;
    }
    if !is_hex_color(&m.accent) {
        return Err(VomicError::Pack(format!("accent is not #rrggbb: {}", m.accent)));
    }
    if !(0.0..=1.0).contains(&m.width) {
        return Err(VomicError::Pack(format!("width out of range: {}", m.width)));
    }

    // integrity digests must be valid sha256 hex
    for (file, digest) in &m.integrity {
        if file.trim().is_empty() {
            return Err(VomicError::Pack("integrity has an empty filename".into()));
        }
        if !is_sha256_hex(digest) {
            return Err(VomicError::Pack(format!(
                "integrity digest for {file} is not a sha256 hex string"
            )));
        }
    }

    // model refs
    if let Some(models) = &m.models {
        for mr in models {
            if !is_sha256_hex(&mr.sha256) {
                return Err(VomicError::Pack(format!(
                    "model {} has an invalid sha256",
                    mr.filename
                )));
            }
        }
    }

    // kind-specific payload requirement
    match m.kind {
        crate::types::PackKind::Effect => {
            let eff = m
                .effect
                .as_ref()
                .ok_or_else(|| VomicError::Pack("effect pack missing `effect` payload".into()))?;
            validate_chain(&eff.chain, "effect.chain")?;
        }
        crate::types::PackKind::PresetCollection => {
            if m.effect.is_none() && m.preset.is_none() {
                return Err(VomicError::Pack(
                    "preset-collection pack has neither `preset` nor `effect`".into(),
                ));
            }
            if let Some(p) = &m.preset {
                validate_chain(&p.chain, "preset.chain")?;
            }
        }
        crate::types::PackKind::AiVoice => {
            let models = m
                .models
                .as_ref()
                .ok_or_else(|| VomicError::Pack("ai-voice pack declares no models".into()))?;
            if models.is_empty() {
                return Err(VomicError::Pack("ai-voice pack model list is empty".into()));
            }
        }
    }

    Ok(())
}

fn validate_chain(chain: &[ChainModule], what: &str) -> Result<()> {
    for node in chain {
        if node.id.trim().is_empty() {
            return Err(VomicError::Pack(format!("{what}: a node has an empty id")));
        }
        for p in &node.params {
            if p.id.trim().is_empty() {
                return Err(VomicError::Pack(format!("{what}: param with empty id")));
            }
            if p.min > p.max {
                return Err(VomicError::Pack(format!(
                    "{what}: param {} has min > max",
                    p.id
                )));
            }
        }
    }
    Ok(())
}

/// App version compatibility check.
pub fn meets_min_app_version(min_app: &str, app_version: &str) -> bool {
    match (Version::parse(min_app), Version::parse(app_version)) {
        (Ok(min), Ok(app)) => app >= min,
        // If either fails to parse, be permissive so a bad tag cannot brick.
        _ => true,
    }
}

fn is_hex_color(s: &str) -> bool {
    let b = s.as_bytes();
    b.len() == 7 && b[0] == b'#' && b[1..].iter().all(|c| c.is_ascii_hexdigit())
}

fn is_sha256_hex(s: &str) -> bool {
    s.len() == 64 && s.bytes().all(|b| b.is_ascii_hexdigit())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn good_manifest() -> String {
        r##"{
          "manifestVersion": 1,
          "id": "pack-test",
          "name": "Test Pack",
          "version": "1.0.0",
          "description": "test",
          "author": { "name": "Me" },
          "license": "MIT",
          "kind": "effect",
          "minAppVersion": "0.1.0",
          "accent": "#4FA84F",
          "icon": "spark",
          "width": 0.6,
          "effect": {
            "name": "Test FX",
            "description": "d",
            "category": "basic",
            "accent": "#4FA84F",
            "width": 0.6,
            "icon": "spark",
            "chain": [],
            "intensity": 0.5
          },
          "integrity": {
            "preset.json": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
          }
        }"##
        .to_string()
    }

    #[test]
    fn accepts_valid_manifest() {
        assert!(parse(&good_manifest()).is_ok());
    }

    #[test]
    fn rejects_bad_version() {
        let mut m: serde_json::Value = serde_json::from_str(&good_manifest()).unwrap();
        m["version"] = serde_json::json!("not-semver");
        let r = parse(&m.to_string());
        assert!(r.is_err());
    }

    #[test]
    fn rejects_bad_integrity() {
        let mut m: serde_json::Value = serde_json::from_str(&good_manifest()).unwrap();
        m["integrity"] = serde_json::json!({ "x.json": "zzz" });
        assert!(parse(&m.to_string()).is_err());
    }

    #[test]
    fn version_compare() {
        assert!(meets_min_app_version("0.1.0", "0.2.0"));
        assert!(!meets_min_app_version("1.0.0", "0.2.0"));
    }
}
