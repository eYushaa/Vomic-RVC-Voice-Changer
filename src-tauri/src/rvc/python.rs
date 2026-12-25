//! Finds a Python interpreter that can run the voice sidecar.
//!
//! Windows machines often have several (Store launcher, uv, python.org, …) and
//! the first one on PATH is rarely the one PyTorch was installed into. So all
//! of them are collected and the best one wins. Nothing is executed: whether
//! PyTorch is there shows in the file system.

use super::sidecar::launcher_shim_reason;
use std::collections::HashSet;
use std::path::{Path, PathBuf};

#[cfg(windows)]
const EXE: &str = "python.exe";
#[cfg(not(windows))]
const EXE: &str = "python3";

/// The best interpreter on this machine; `roots` may hold a project venv.
pub fn find(roots: &[PathBuf]) -> Option<PathBuf> {
    best(candidates(roots))
}

/// First of the highest-ranked candidates.
fn best(candidates: Vec<PathBuf>) -> Option<PathBuf> {
    let mut seen = HashSet::new();
    let mut top: Option<(u8, PathBuf)> = None;
    for path in candidates {
        if launcher_shim_reason(&path).is_some() || !path.is_file() {
            continue;
        }
        if !seen.insert(path.to_string_lossy().to_lowercase()) {
            continue;
        }
        let rank = if has_torch(&path) { 1 } else { 0 };
        if top.as_ref().map_or(true, |(r, _)| rank > *r) {
            top = Some((rank, path));
        }
    }
    top.map(|(_, path)| path)
}

/// Whether PyTorch is installed for this interpreter.
pub fn has_torch(python: &Path) -> bool {
    let Some(dir) = python.parent() else { return false };
    let mut packages = vec![dir.join("Lib/site-packages")];
    if let Some(prefix) = dir.parent() {
        packages.push(prefix.join("Lib/site-packages")); // venv\Scripts\python.exe
        // Unix: prefix/lib/python3.x/site-packages
        for lib in subdirs(&prefix.join("lib")) {
            packages.push(lib.join("site-packages"));
        }
    }
    // `pip install --user`: %APPDATA%\Python\Python312\site-packages
    if let (Some(name), Some(roaming)) = (dir.file_name(), std::env::var_os("APPDATA")) {
        packages.push(PathBuf::from(roaming).join("Python").join(name).join("site-packages"));
    }
    packages.iter().any(|p| p.join("torch/__init__.py").is_file())
}

/// Every interpreter worth looking at, preferred ones first.
fn candidates(roots: &[PathBuf]) -> Vec<PathBuf> {
    let mut found = Vec::new();
    for root in roots {
        for venv in ["python/.venv", "python/venv", ".venv", "venv"] {
            found.push(root.join(venv).join("Scripts/python.exe"));
            found.push(root.join(venv).join("bin/python"));
        }
    }
    for var in ["VIRTUAL_ENV", "CONDA_PREFIX"] {
        if let Some(dir) = std::env::var_os(var).map(PathBuf::from) {
            found.push(dir.join("Scripts/python.exe"));
            found.push(dir.join("bin/python"));
            found.push(dir.join(EXE));
        }
    }
    if let Some(paths) = std::env::var_os("PATH") {
        for dir in std::env::split_paths(&paths) {
            found.push(dir.join(EXE));
        }
    }
    #[cfg(windows)]
    found.extend(registered());
    for home in install_dirs() {
        // Newest version first.
        let mut versions = subdirs(&home);
        versions.sort_by_key(|d| std::cmp::Reverse(version_of(d)));
        found.extend(versions.iter().map(|d| d.join(EXE)));
    }
    found
}

/// Folders that hold one folder per Python installation.
fn install_dirs() -> Vec<PathBuf> {
    let env = |name: &str| std::env::var_os(name).map(PathBuf::from);
    let mut dirs = Vec::new();
    if let Some(local) = env("LOCALAPPDATA") {
        dirs.push(local.join("Programs/Python"));
        dirs.push(local.join("Python"));
    }
    if let Some(roaming) = env("APPDATA") {
        dirs.push(roaming.join("uv/python"));
    }
    if let Some(home) = env("USERPROFILE").or_else(|| env("HOME")) {
        for conda in ["miniconda3", "anaconda3", "miniforge3"] {
            dirs.push(home.join(conda).join("envs"));
        }
        dirs.push(home.join(".pyenv/pyenv-win/versions"));
        dirs.push(home); // ~/miniconda3/python.exe itself
    }
    dirs.extend(env("ProgramFiles"));
    dirs.extend(env("SystemDrive").map(|d| PathBuf::from(format!("{}\\", d.display()))));
    dirs
}

/// `Python312`, `pythoncore-3.12-64`, `3.12.4` -> (3, 12).
fn version_of(dir: &Path) -> (u32, u32) {
    let name = dir.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default();
    let digits = name.trim_start_matches(|c: char| !c.is_ascii_digit());
    let mut parts = digits.split(|c: char| !c.is_ascii_digit());
    let major = parts.next().unwrap_or("");
    match (major.len(), parts.next().and_then(|m| m.parse().ok())) {
        (1, Some(minor)) => (major.parse().unwrap_or(0), minor),
        (n, _) if n > 1 && n < 5 => {
            (major[..1].parse().unwrap_or(0), major[1..].parse().unwrap_or(0))
        }
        _ => (0, 0),
    }
}

fn subdirs(dir: &Path) -> Vec<PathBuf> {
    std::fs::read_dir(dir)
        .map(|entries| entries.flatten().map(|e| e.path()).filter(|p| p.is_dir()).collect())
        .unwrap_or_default()
}

/// Installations the python.org and conda installers registered (PEP 514).
#[cfg(windows)]
fn registered() -> Vec<PathBuf> {
    use winreg::enums::{HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE};
    let mut found = Vec::new();
    for hive in [HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE] {
        let Ok(python) = winreg::RegKey::predef(hive).open_subkey("Software\\Python") else {
            continue;
        };
        for company in python.enum_keys().flatten() {
            let Ok(company) = python.open_subkey(company) else { continue };
            for tag in company.enum_keys().flatten() {
                let Ok(key) = company.open_subkey(format!("{tag}\\InstallPath")) else { continue };
                if let Ok(exe) = key.get_value::<String, _>("ExecutablePath") {
                    found.push(PathBuf::from(exe));
                } else if let Ok(dir) = key.get_value::<String, _>("") {
                    found.push(PathBuf::from(dir).join(EXE));
                }
            }
        }
    }
    found
}

#[cfg(test)]
mod tests {
    use super::*;

    fn touch(path: PathBuf) -> PathBuf {
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(&path, b"").unwrap();
        path
    }

    #[test]
    fn prefers_the_interpreter_that_has_torch() {
        let dir = std::env::temp_dir().join(format!("vomic-py-{}", uuid::Uuid::new_v4()));
        let bare = touch(dir.join("Python315/python.exe"));
        let shim = touch(dir.join("WindowsApps/python.exe"));
        touch(dir.join("WindowsApps/Lib/site-packages/torch/__init__.py"));
        let good = touch(dir.join("Python312/python.exe"));
        touch(dir.join("Python312/Lib/site-packages/torch/__init__.py"));
        let venv = touch(dir.join("venv/Scripts/python.exe"));
        touch(dir.join("venv/Lib/site-packages/torch/__init__.py"));
        let missing = dir.join("gone/python.exe");

        let pick = |list: &[&PathBuf]| best(list.iter().map(|p| (*p).clone()).collect());
        assert_eq!(pick(&[&missing, &shim, &bare, &good]), Some(good.clone()));
        assert_eq!(pick(&[&venv, &good]), Some(venv));
        assert_eq!(pick(&[&shim, &bare]), Some(bare));
        assert_eq!(pick(&[&shim, &missing]), None);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn reads_versions_from_folder_names() {
        for (name, version) in [
            ("Python312", (3, 12)),
            ("Python39", (3, 9)),
            ("pythoncore-3.15-64", (3, 15)),
            ("cpython-3.12.15-windows", (3, 12)),
            ("3.11.4", (3, 11)),
            ("Tools", (0, 0)),
        ] {
            assert_eq!(version_of(Path::new(name)), version, "{name}");
        }
    }
}
