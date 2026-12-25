//! One-click set-up of the AI voice engine.
//!
//! The voice service needs Python and PyTorch, which are too large for the
//! installer (PyTorch for NVIDIA cards alone is 2.7 GB). When asked to, the app
//! fetches a private copy into one folder of its own: nothing else on the
//! computer changes, and deleting the folder undoes it.
//!
//! Every file has a fixed address, size and SHA-256. Windows' own `curl.exe`
//! fetches them, so an interrupted download goes on where it stopped; `uv`
//! installs Python and the packages of `python/requirements.lock`.

use crate::error::{Result, VomicError};
use parking_lot::Mutex;
use serde::Serialize;
use sha2::{Digest, Sha256};
use std::io::Read;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;

const PYTHON: &str = "3.12.10";
/// Written last: a folder without it is an unfinished set-up.
const DONE: &str = "ready";
/// NVIDIA drivers from this one on run every CUDA 12 build of PyTorch.
const OLDEST_DRIVER: f64 = 528.33;
/// Graphics cards before the RTX 20 / GTX 16 series need the CUDA 12.6 build.
const NEWEST_BUILD_FROM: f64 = 7.0;

/// A file to download.
#[derive(Debug, Clone, Copy)]
pub struct Download {
    label: &'static str,
    file: &'static str,
    url: &'static str,
    sha256: &'static str,
    size: u64,
}

const UV: Download = Download {
    label: "the installer",
    file: "uv.zip",
    url: "https://github.com/astral-sh/uv/releases/download/0.13.1/uv-x86_64-pc-windows-msvc.zip",
    sha256: "3b2661a463a5baea7f5076ea2b25ab71d77f36a6c0d809e5350651792f80a672",
    size: 15_308_685,
};
const TORCH_CU128: Download = Download {
    label: "PyTorch",
    file: "torch-2.11.0+cu128-cp312-cp312-win_amd64.whl",
    url: "https://download.pytorch.org/whl/cu128/torch-2.11.0%2Bcu128-cp312-cp312-win_amd64.whl",
    sha256: "7c78215c3af4f62e63f2b2e360f1722fc719b0853c7ac22666483d9810613a4c",
    size: 2_753_189_216,
};
const TORCH_CU126: Download = Download {
    label: "PyTorch",
    file: "torch-2.11.0+cu126-cp312-cp312-win_amd64.whl",
    url: "https://download.pytorch.org/whl/cu126/torch-2.11.0%2Bcu126-cp312-cp312-win_amd64.whl",
    sha256: "1b7d728ddcf84b12f64ca10ec5f6ce91dd9edcc5e62ed5f0a7260ca00f029e8b",
    size: 2_596_453_924,
};
const TORCH_CPU: Download = Download {
    label: "PyTorch",
    file: "torch-2.11.0+cpu-cp312-cp312-win_amd64.whl",
    url: "https://download.pytorch.org/whl/cpu/torch-2.11.0%2Bcpu-cp312-cp312-win_amd64.whl",
    sha256: "1abeaa46fa7532ed35ed79146f4de5d7a9d4b30462c98052ea4ddfe781ea3eca",
    size: 114_469_197,
};
/// The networks every voice uses. `hubert.py` and `rmvpe.py` look for these names.
const NETWORKS: [Download; 2] = [
    Download {
        label: "the speech model",
        file: "contentvec_base.bin",
        url: "https://huggingface.co/lengyue233/content-vec-best/resolve/ab04aa7067b99ee05cc82499bc64916b980a1967/pytorch_model.bin",
        sha256: "d8dd400e054ddf4e6be75dab5a2549db748cc99e756a097c496c099f65a4854e",
        size: 378_342_945,
    },
    Download {
        label: "the pitch model",
        file: "rmvpe.pt",
        url: "https://huggingface.co/lj1995/VoiceConversionWebUI/resolve/e6d0c1a17da07c33557852f9dfa2bd44cc75737d/rmvpe.pt",
        sha256: "6d62215f4306e3ca278246188607209f09af3dc77ed4232efdd069798c4ec193",
        size: 181_184_272,
    },
];

/// Which PyTorch fits this computer, and what to tell the user about it.
fn choose_torch(gpu: Option<&Gpu>) -> (Download, Option<String>) {
    match gpu {
        None => (
            TORCH_CPU,
            Some("No NVIDIA graphics card found: AI Voice will run on the processor, with clearly more delay.".into()),
        ),
        Some(gpu) if gpu.driver < OLDEST_DRIVER => (
            TORCH_CPU,
            Some(format!(
                "The NVIDIA driver ({}) is too old for AI Voice. Update it first, or AI Voice will run on the processor, with clearly more delay.",
                gpu.driver
            )),
        ),
        Some(gpu) if gpu.compute < NEWEST_BUILD_FROM => (TORCH_CU126, None),
        Some(_) => (TORCH_CU128, None),
    }
}

/// First card of `nvidia-smi --query-gpu=name,compute_cap,driver_version`.
#[derive(Debug, Clone, PartialEq)]
struct Gpu {
    name: String,
    compute: f64,
    driver: f64,
}

fn parse_gpu(text: &str) -> Option<Gpu> {
    let line = text.lines().map(str::trim).find(|l| !l.is_empty())?;
    let mut fields = line.rsplitn(3, ',').map(str::trim);
    let driver = fields.next()?;
    let compute = fields.next()?.parse().ok()?;
    let name = fields.next()?.to_string();
    // "617.42", and "535.104.05" on Linux.
    let driver = driver.splitn(3, '.').take(2).collect::<Vec<_>>().join(".").parse().ok()?;
    Some(Gpu { name, compute, driver })
}

/// What setting up would do on this computer.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SetupPlan {
    /// An interpreter with PyTorch is there: nothing needs to be installed.
    pub ready: bool,
    pub running: bool,
    pub graphics: Option<String>,
    pub note: Option<String>,
    pub download_bytes: u64,
    pub disk_bytes: u64,
    pub free_bytes: u64,
    pub folder: String,
    pub progress: Option<SetupProgress>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SetupProgress {
    /// 0..1 over the whole set-up.
    pub progress: f64,
    pub message: String,
}

/// The engine folder and the set-up running in it, if any.
pub struct Setup {
    dir: PathBuf,
    /// Where the voice service looks for the networks it shares between voices.
    networks: PathBuf,
    running: AtomicBool,
    cancelled: AtomicBool,
    progress: Mutex<Option<SetupProgress>>,
}

struct Step<'a> {
    setup: &'a Setup,
    report: &'a (dyn Fn(SetupProgress) + Sync),
    done: f64,
    total: f64,
}

impl Step<'_> {
    fn at(&self, weight: f64, message: String) {
        let progress = ((self.done + weight) / self.total).clamp(0.0, 1.0);
        let now = SetupProgress { progress, message };
        *self.setup.progress.lock() = Some(now.clone());
        (self.report)(now);
    }
}

impl Setup {
    pub fn new(dir: PathBuf, networks: PathBuf) -> Self {
        Self {
            dir,
            networks,
            running: AtomicBool::new(false),
            cancelled: AtomicBool::new(false),
            progress: Mutex::new(None),
        }
    }

    /// The interpreter, once the set-up is complete.
    pub fn python(&self) -> Option<PathBuf> {
        let python = self.interpreter();
        (self.dir.join(DONE).is_file() && python.is_file()).then_some(python)
    }

    fn interpreter(&self) -> PathBuf {
        self.dir.join(".venv").join("Scripts").join("python.exe")
    }

    pub fn cancel(&self) {
        self.cancelled.store(true, Ordering::SeqCst);
    }

    /// `ready`: whether the interpreter in use has PyTorch.
    pub fn plan(&self, ready: bool) -> SetupPlan {
        let gpu = find_gpu();
        let (torch, note) = choose_torch(gpu.as_ref());
        let downloads = self.downloads(torch);
        SetupPlan {
            ready,
            running: self.running.load(Ordering::SeqCst),
            graphics: gpu.map(|g| g.name),
            note,
            download_bytes: downloads.iter().map(|(d, dir)| missing(d, dir)).sum(),
            disk_bytes: disk_needed(&torch),
            free_bytes: free_space(&self.dir),
            folder: self.dir.to_string_lossy().to_string(),
            progress: self.progress.lock().clone(),
        }
    }

    fn downloads(&self, torch: Download) -> Vec<(Download, PathBuf)> {
        let temp = self.dir.join("downloads");
        let mut all = vec![(UV, temp.clone()), (torch, temp)];
        all.extend(NETWORKS.map(|d| (d, self.networks.clone())));
        all
    }

    /// Install everything. Blocks until done; `lock` is `requirements.lock`.
    pub fn run(&self, lock: &Path, report: &(dyn Fn(SetupProgress) + Sync)) -> Result<()> {
        if self.running.swap(true, Ordering::SeqCst) {
            return Err(VomicError::Rvc("the set-up is already running".into()));
        }
        self.cancelled.store(false, Ordering::SeqCst);
        let result = self.install(lock, report);
        *self.progress.lock() = None;
        self.running.store(false, Ordering::SeqCst);
        result
    }

    fn install(&self, lock: &Path, report: &(dyn Fn(SetupProgress) + Sync)) -> Result<()> {
        if !cfg!(all(windows, target_arch = "x86_64")) {
            return Err(VomicError::Unsupported("automatic set-up needs 64-bit Windows; see python/README.md".into()));
        }
        if !lock.is_file() {
            return Err(VomicError::Rvc(format!("{} is missing; install Vomic again", lock.display())));
        }
        std::fs::create_dir_all(&self.dir)?;
        let (torch, _) = choose_torch(find_gpu().as_ref());
        let downloads = self.downloads(torch);
        let (needed, free) = (disk_needed(&torch), free_space(&self.dir));
        // What an interrupted set-up has already fetched takes no more room.
        let fetched: u64 = downloads.iter().map(|(d, dir)| d.size - missing(d, dir)).sum();
        if free > 0 && free + fetched < needed {
            return Err(VomicError::Rvc(format!(
                "not enough room on the disk: {} are needed, {} are free",
                gigabytes(needed),
                gigabytes(free)
            )));
        }

        // Installing takes about as long as downloading a third as much.
        let fetch: u64 = downloads.iter().map(|(d, _)| d.size).sum();
        let work = fetch as f64 / 3.0;
        let mut step = Step { setup: self, report, done: 0.0, total: fetch as f64 + work };
        for (download, dir) in &downloads {
            self.fetch(download, dir, &step)?;
            step.done += download.size as f64;
        }

        let uv = self.dir.join("uv.exe");
        extract(&self.dir.join("downloads").join(UV.file), "uv.exe", &uv)?;
        let venv = self.dir.join(".venv");
        let python = self.interpreter();
        let wheel = self.dir.join("downloads").join(torch.file);
        let text = |p: &Path| p.to_string_lossy().to_string();
        let base = self.dir.join("python").join(format!("cpython-{PYTHON}-windows-x86_64-none")).join("python.exe");
        let steps: [(&str, Vec<String>, f64); 5] = [
            (
                "Installing Python…",
                vec!["python".into(), "install".into(), "--no-bin".into(), "--no-registry".into(), PYTHON.into()],
                0.08,
            ),
            // Named by its path: uv would otherwise go through a link between
            // folders, which not every disk or packaged parent process allows.
            ("Preparing Python…", vec!["venv".into(), "--clear".into(), "--python".into(), text(&base), text(&venv)], 0.02),
            (
                "Installing PyTorch…",
                vec!["pip".into(), "install".into(), "--python".into(), text(&python), "--no-deps".into(), text(&wheel)],
                0.6,
            ),
            (
                "Installing the last packages…",
                vec![
                    "pip".into(), "install".into(), "--python".into(), text(&python),
                    "--no-deps".into(), "--require-hashes".into(), "-r".into(), text(lock),
                ],
                0.1,
            ),
            ("Checking the installation…", vec![], 0.2),
        ];
        for (message, args, share) in steps {
            step.at(0.0, message.into());
            let mut cmd = if args.is_empty() {
                let mut check = Command::new(&python);
                check.args(["-c", "import torch, numpy, scipy.signal; torch.zeros(1)"]);
                check
            } else {
                let mut uv = Command::new(&uv);
                uv.args(&args);
                uv
            };
            cmd.env("UV_CACHE_DIR", self.dir.join("cache"))
                .env("UV_PYTHON_INSTALL_DIR", self.dir.join("python"))
                .env("UV_PYTHON_BIN_DIR", self.dir.join("bin"))
                .env("UV_NO_CONFIG", "1")
                // Unpacking on every core at once takes the computer away
                // from whoever is using it, for a minute less of waiting.
                .env("UV_CONCURRENT_INSTALLS", "2")
                .env("UV_CONCURRENT_DOWNLOADS", "4")
                .env("UV_HTTP_TIMEOUT", "120")
                .env_remove("VIRTUAL_ENV")
                .env_remove("PYTHONPATH")
                .env_remove("PYTHONHOME")
                .current_dir(&self.dir);
            if let Err(e) = self.execute(cmd, || ()) {
                self.check_cancelled()?;
                // Python itself is there when only that link could not be made.
                if !(args.first().is_some_and(|a| a == "python") && base.is_file()) {
                    let words = match e {
                        VomicError::Rvc(words) => words,
                        other => other.to_string(),
                    };
                    return Err(VomicError::Rvc(format!("{} {words}", message.trim_end_matches('…'))));
                }
            }
            step.done += work * share;
        }

        std::fs::write(self.dir.join(DONE), torch.file)?;
        // Only needed for installing, and as large as the result.
        for leftover in ["downloads", "cache"] {
            let _ = std::fs::remove_dir_all(self.dir.join(leftover));
        }
        Ok(())
    }

    /// Download into `dir`, going on with a part that is already there.
    fn fetch(&self, download: &Download, dir: &Path, step: &Step) -> Result<()> {
        let target = dir.join(download.file);
        if size_of(&target) == download.size {
            return Ok(());
        }
        std::fs::create_dir_all(dir)?;
        let part = part_of(download, dir);
        let message = |have: u64| {
            format!("Downloading {} · {} of {}", download.label, megabytes(have), megabytes(download.size))
        };
        let mut failure = None;
        for attempt in 0..5 {
            if size_of(&part) >= download.size {
                break;
            }
            if attempt > 0 {
                self.pause(Duration::from_secs(2 * attempt))?;
            }
            let mut cmd = Command::new(curl());
            cmd.args(["--fail", "--location", "--silent", "--show-error"])
                .args(["--connect-timeout", "20", "--speed-limit", "1000", "--speed-time", "60"])
                .args(["--continue-at", "-", "--output"])
                .arg(&part)
                .arg(download.url);
            failure = self
                .execute(cmd, || {
                    let have = size_of(&part);
                    step.at(have as f64, message(have));
                })
                .err();
            if self.cancelled.load(Ordering::SeqCst) {
                break;
            }
        }
        if size_of(&part) < download.size {
            return Err(failure.unwrap_or_else(|| VomicError::Rvc(format!("the download of {} broke off", download.label))));
        }
        step.at(download.size as f64, format!("Checking {}…", download.label));
        if self.sha256(&part)? != download.sha256 {
            let _ = std::fs::remove_file(&part);
            return Err(VomicError::Rvc(format!("the download of {} is damaged; please try again", download.label)));
        }
        std::fs::rename(&part, &target)?;
        Ok(())
    }

    fn sha256(&self, path: &Path) -> Result<String> {
        let mut file = std::fs::File::open(path)?;
        let mut hash = Sha256::new();
        let mut buffer = vec![0u8; 1 << 20];
        loop {
            self.check_cancelled()?;
            let n = file.read(&mut buffer)?;
            if n == 0 {
                return Ok(hex::encode(hash.finalize()));
            }
            hash.update(&buffer[..n]);
        }
    }

    fn check_cancelled(&self) -> Result<()> {
        if self.cancelled.load(Ordering::SeqCst) {
            return Err(VomicError::Rvc("set-up cancelled".into()));
        }
        Ok(())
    }

    fn pause(&self, time: Duration) -> Result<()> {
        let until = std::time::Instant::now() + time;
        while std::time::Instant::now() < until {
            self.check_cancelled()?;
            std::thread::sleep(Duration::from_millis(100));
        }
        Ok(())
    }

    /// Run to the end, or until cancelled. An error holds the program's last words.
    fn execute(&self, mut cmd: Command, tick: impl Fn()) -> Result<()> {
        in_background(&mut cmd);
        let mut child = cmd
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::piped())
            .spawn()
            .map_err(|e| VomicError::Rvc(format!("could not start {:?}: {e}", cmd.get_program())))?;
        let mut pipe = child.stderr.take();
        let words = std::thread::spawn(move || {
            let mut bytes = Vec::new();
            if let Some(pipe) = pipe.as_mut() {
                let _ = pipe.read_to_end(&mut bytes);
            }
            String::from_utf8_lossy(&bytes).trim().to_string()
        });
        let status = loop {
            if let Some(status) = child.try_wait()? {
                break status;
            }
            if self.cancelled.load(Ordering::SeqCst) {
                let _ = child.kill();
                let _ = child.wait();
                return self.check_cancelled();
            }
            tick();
            std::thread::sleep(Duration::from_millis(250));
        };
        let words = words.join().unwrap_or_default();
        if status.success() {
            return Ok(());
        }
        let last: Vec<&str> = words.lines().rev().take(4).collect();
        let last = last.into_iter().rev().collect::<Vec<_>>().join(" ");
        Err(VomicError::Rvc(format!("failed: {last}")))
    }
}

fn find_gpu() -> Option<Gpu> {
    parse_gpu(&super::hardware::nvidia_smi("name,compute_cap,driver_version")?)
}

/// Without a window, and behind everything the user is doing.
#[cfg(windows)]
pub(crate) fn in_background(cmd: &mut Command) {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    const BELOW_NORMAL_PRIORITY_CLASS: u32 = 0x0000_4000;
    cmd.creation_flags(CREATE_NO_WINDOW | BELOW_NORMAL_PRIORITY_CLASS);
}

#[cfg(not(windows))]
pub(crate) fn in_background(_cmd: &mut Command) {}

/// The one that comes with Windows; others on PATH may be too old or too odd.
pub(crate) fn curl() -> PathBuf {
    std::env::var_os("SystemRoot")
        .map(|root| PathBuf::from(root).join("System32").join("curl.exe"))
        .filter(|p| p.is_file())
        .unwrap_or_else(|| "curl".into())
}

fn part_of(download: &Download, dir: &Path) -> PathBuf {
    dir.join(format!("{}.part", download.file))
}

/// Bytes of `download` that are still to be fetched.
fn missing(download: &Download, dir: &Path) -> u64 {
    let have = size_of(&dir.join(download.file)).max(size_of(&part_of(download, dir)));
    download.size.saturating_sub(have)
}

fn size_of(path: &Path) -> u64 {
    std::fs::metadata(path).map(|m| m.len()).unwrap_or(0)
}

/// Room for the downloads and, before they are removed, for what they unpack to.
fn disk_needed(torch: &Download) -> u64 {
    let networks: u64 = NETWORKS.iter().map(|d| d.size).sum();
    let packages = 600_000_000;
    // The CUDA builds unpack to 1.8 times their size, the CPU build to 4.5 times.
    let unpacked = if torch.size > 1_000_000_000 { torch.size * 9 / 5 } else { torch.size * 9 / 2 };
    torch.size + unpacked + networks + packages
}

/// Free bytes on the disk that holds `path`; 0 when unknown.
fn free_space(path: &Path) -> u64 {
    let disks = sysinfo::Disks::new_with_refreshed_list();
    disks
        .iter()
        .filter(|d| path.starts_with(d.mount_point()))
        .max_by_key(|d| d.mount_point().as_os_str().len())
        .map(|d| d.available_space())
        .unwrap_or(0)
}

fn megabytes(bytes: u64) -> String {
    if bytes >= 1_000_000_000 {
        gigabytes(bytes)
    } else {
        format!("{} MB", bytes / 1_000_000)
    }
}

fn gigabytes(bytes: u64) -> String {
    format!("{:.1} GB", bytes as f64 / 1e9)
}

fn extract(archive: &Path, name: &str, to: &Path) -> Result<()> {
    let bad = |e: zip::result::ZipError| VomicError::Rvc(format!("cannot unpack {}: {e}", archive.display()));
    let mut zip = zip::ZipArchive::new(std::fs::File::open(archive)?).map_err(bad)?;
    let mut entry = zip.by_name(name).map_err(bad)?;
    std::io::copy(&mut entry, &mut std::fs::File::create(to)?)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn gpu(line: &str) -> Option<Gpu> {
        parse_gpu(line)
    }

    #[test]
    fn picks_the_pytorch_that_fits_the_graphics_card() {
        let file = |line: &str| choose_torch(gpu(line).as_ref()).0.file;
        assert!(file("NVIDIA GeForce RTX 3060, 8.6, 617.42\r\n").contains("cu128"));
        assert!(file("NVIDIA GeForce RTX 5090, 12.0, 610.10").contains("cu128"));
        assert!(file("NVIDIA GeForce GTX 1080 Ti, 6.1, 535.104.05").contains("cu126"));
        assert!(file("NVIDIA GeForce RTX 3060, 8.6, 472.12").contains("cpu"));
        assert!(file("").contains("cpu"));
        assert!(choose_torch(None).1.unwrap().contains("NVIDIA"));
        assert_eq!(gpu("NVIDIA T4, 7.5, 550.90").unwrap().name, "NVIDIA T4");
    }

    fn in_temp(test: impl Fn(&Path, &Setup)) {
        let dir = std::env::temp_dir().join(format!("vomic-setup-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        test(&dir, &Setup::new(dir.join("engine"), dir.join("networks")));
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// curl also reads files, so this needs no network.
    fn local(dir: &Path, bytes: &[u8]) -> Download {
        let source = dir.join("source.bin");
        std::fs::write(&source, bytes).unwrap();
        let url = format!("file:///{}", source.to_string_lossy().replace('\\', "/"));
        Download {
            label: "a test",
            file: "a.bin",
            url: Box::leak(url.into_boxed_str()),
            sha256: Box::leak(hex::encode(Sha256::digest(bytes)).into_boxed_str()),
            size: bytes.len() as u64,
        }
    }

    #[test]
    fn a_download_goes_on_where_it_stopped_and_is_checked() {
        in_temp(|dir, setup| {
            let bytes: Vec<u8> = (0..300_000u32).map(|i| (i * 7 % 251) as u8).collect();
            let download = local(dir, &bytes);
            let to = dir.join("to");
            std::fs::create_dir_all(&to).unwrap();
            std::fs::write(to.join("a.bin.part"), &bytes[..100_000]).unwrap();
            assert_eq!(missing(&download, &to), 200_000);
            let report = |_: SetupProgress| ();
            let step = Step { setup, report: &report, done: 0.0, total: 1.0 };
            setup.fetch(&download, &to, &step).unwrap();
            assert_eq!(std::fs::read(to.join("a.bin")).unwrap(), bytes);
            assert_eq!(missing(&download, &to), 0);

            // The start is not from this file: refused, and not kept.
            std::fs::remove_file(to.join("a.bin")).unwrap();
            std::fs::write(to.join("a.bin.part"), vec![9u8; 100_000]).unwrap();
            assert!(setup.fetch(&download, &to, &step).unwrap_err().to_string().contains("damaged"));
            assert!(!to.join("a.bin").exists() && !to.join("a.bin.part").exists());
        });
    }

    #[test]
    fn cancelling_stops_a_running_program_and_keeps_the_folder_unready() {
        in_temp(|_, setup| {
            let mut slow = Command::new(if cfg!(windows) { "ping" } else { "sleep" });
            slow.args(if cfg!(windows) { &["-n", "30", "127.0.0.1"][..] } else { &["30"][..] });
            let begin = std::time::Instant::now();
            let error = setup.execute(slow, || setup.cancel()).unwrap_err();
            assert!(error.to_string().contains("cancelled"));
            assert!(begin.elapsed() < Duration::from_secs(5));
            assert!(setup.python().is_none());
        });
    }

    /// The real thing: downloads 3.3 GB and installs it. Run by hand with
    /// `VOMIC_SETUP_DIR=<empty folder> cargo test --lib real_setup -- --ignored --nocapture`.
    #[test]
    #[ignore = "downloads several gigabytes"]
    fn real_setup() {
        let dir = PathBuf::from(std::env::var_os("VOMIC_SETUP_DIR").expect("VOMIC_SETUP_DIR"));
        let setup = Setup::new(dir.join("engine"), dir.join("networks"));
        println!("{:?}", setup.plan(false));
        let lock = Path::new(env!("CARGO_MANIFEST_DIR")).join("../python/requirements.lock");
        let last = Mutex::new((String::new(), std::time::Instant::now()));
        setup
            .run(&lock, &|p| {
                let mut last = last.lock();
                let step = p.message.split('·').next().unwrap_or_default().to_string();
                if last.0 != step || last.1.elapsed() > Duration::from_secs(20) {
                    println!("{:5.1} %  {}", p.progress * 100.0, p.message);
                    *last = (step, std::time::Instant::now());
                }
            })
            .unwrap();
        assert!(super::super::python::has_torch(&setup.python().unwrap()));
    }
}
