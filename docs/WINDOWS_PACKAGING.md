# Windows packaging

How to build, bundle, sign and ship Vomic on Windows. This reflects the actual
configuration in [`src-tauri/tauri.conf.json`](../src-tauri/tauri.conf.json) and
[`package.json`](../package.json).

---

## 1. Product identity

| Field | Value |
| --- | --- |
| Product name | `Vomic` |
| Identifier | `com.vomic.app` |
| Version | `2.0.2` (from `tauri.conf.json` / `Cargo.toml`) |
| Category | `Music` |
| Bundle target | `nsis` |
| WebView2 install mode | `embedBootstrapper`, silent |

These come straight from the config; keep them in sync when bumping a release.

---

## 2. Build prerequisites

1. **Node.js 18+** and npm.
2. **Rust** 1.77+ (`rustup`, stable) with the `x86_64-pc-windows-msvc` target.
3. **Microsoft Visual Studio Build Tools** with the *Desktop development with
   C++* workload (provides the MSVC linker + Windows SDK).
4. **Real app icons** present in `src-tauri/icons` (see §5) — the Windows
   resource step embeds `icon.ico` into the executable.

> `cargo check` can succeed without icons, but `cargo build`/bundling on
> Windows **requires** `icon.ico`.

---

## 3. Build commands

Defined in [`package.json`](../package.json):

| Command | Effect |
| --- | --- |
| `npm run dev` | Vite dev server (browser demo, WebAudio fallback). |
| `npm run build` | `tsc --noEmit && vite build` → `dist/`. |
| `npm run tauri:dev` | Native dev app (runs `beforeDevCommand: npm run dev`). |
| `npm run tauri:build` | Production build → installers. |
| `npm run build:windows` | `tauri build --bundles nsis` (explicit). |

`tauri.conf.json` wires the lifecycle so the frontend is built automatically:

- `beforeDevCommand: npm run dev`, `devUrl: http://localhost:1420`
- `beforeBuildCommand: npm run build`, `frontendDist: ../dist`

So a plain `npm run tauri:build` builds the frontend, compiles Rust in release,
and produces the NSIS installer.

### Release profile

`Cargo.toml` sets an aggressive release profile: `lto = true`,
`codegen-units = 1`, `opt-level = "s"`, `strip = true`, `panic = "abort"`. This
yields small, fast binaries; note the app is a single process and the audio
threads are Rust threads, so `panic = "abort"` is intentional.

### Optional CUDA build

GPU **telemetry** (VRAM / GPU name via NVML) is behind the `cuda` feature:

```powershell
cd src-tauri
cargo build --release --features cuda
```

The default build links nothing GPU-specific and must compile on a plain
Windows box with no CUDA and no DirectML.

---

## 4. Installer

`Vomic_<version>_x64-setup.exe` (NSIS) lands in
`src-tauri/target/release/bundle/nsis/`.

- `installMode: "currentUser"`: no administrator rights, installed under
  `%LOCALAPPDATA%`.
- English and Turkish, following the language of Windows.

An MSI for group policy can still be made with `npx tauri build --bundles msi`.

---

## 5. Icons

The bundler reads the icon list from `tauri.conf.json`:

```jsonc
"icon": [
  "icons/32x32.png",
  "icons/128x128.png",
  "icons/128x128@2x.png",
  "icons/icon.icns",
  "icons/icon.ico"
]
```

| File | Purpose |
| --- | --- |
| `32x32.png` | Small taskbar / list icon |
| `128x128.png` | Window / alt-tab icon |
| `128x128@2x.png` | HiDPI variant |
| `icon.ico` | **Required on Windows** (exe resource) |
| `icon.icns` | macOS bundle (harmless on Windows) |

All of them are in the repository. To change the drawing, see
[`src-tauri/icons/README.md`](../src-tauri/icons/README.md).

---

## 6. WebView2

`webviewInstallMode` is `embedBootstrapper`: WebView2 is part of Windows 10/11,
and where it is missing the installer downloads it. `offlineInstaller` would add
some 200 MB to every download for computers that have neither WebView2 nor a
network.

---

## 7. Code signing

Unsigned installers trigger SmartScreen warnings and may be blocked by
enterprise policy. For distribution:

1. **Obtain a code-signing certificate** (OV or, ideally for SmartScreen
   reputation, EV). Import it into the Windows certificate store.
2. **Sign the installer(s)** after bundling, e.g. with `signtool`:
   ```powershell
   signtool sign /tr http://timestamp.digicert.com /td sha256 /fd sha256 ^
       "src-tauri\target\release\bundle\nsis\Vomic_2.0.2_x64-setup.exe"
   ```
3. **Sign the main executable** too (`Vomic.exe`) for consistency.
4. Tauri 2 can perform signing during the bundle step via its Windows signing
   configuration (`bundle.windows.certificateThumbprint` / custom sign command
   through `TAURI_SIGNING_*` env vars). Configure it in CI so every release is
   signed reproducibly.

For **updater** support you would additionally generate a minisign key pair
(`tauri signer generate`) and publish signed update artifacts; the updater is
not enabled in the current `tauri.conf.json`.

---

## 8. The AI voice service

The installer contains the service itself (`python/`, listed under
`bundle.resources`), but not Python and PyTorch: those are gigabytes and depend
on the graphics card. The **Set up AI Voice** button installs them
(`src-tauri/src/rvc/setup.rs`):

1. It looks at the NVIDIA card and driver and picks the PyTorch build: CUDA 12.8
   from the GTX 16 / RTX 20 series on, CUDA 12.6 for older cards, or CPU.
2. `curl.exe`, part of Windows, downloads uv, PyTorch and the two networks every
   voice needs. Each has a fixed address, size and SHA-256; a download that broke
   off goes on where it stopped.
3. uv installs a private Python and the packages of `python/requirements.lock`,
   with their hashes checked.

Everything goes to `%LOCALAPPDATA%\vomic\Vomic\data\engine`, except the networks
(`%APPDATA%\vomic\Vomic\data\models\pretrained`). A file named `ready` is written
last; without it the folder is ignored. Deleting the folder undoes the set-up.

To move to another PyTorch, change the constants in `setup.rs`, regenerate
`requirements.lock` and run the real set-up once:

```powershell
$env:VOMIC_SETUP_DIR = "D:\setup-test"
cargo test --lib real_setup -- --ignored --nocapture
```

---

## 9. Distribution checklist

- [ ] Version bumped consistently in `package.json`, `src-tauri/tauri.conf.json`
      and `src-tauri/Cargo.toml`.
- [ ] `npm run typecheck`, `npm test`, `npm run build` all pass.
- [ ] `cargo check` and `cargo test` pass in `src-tauri`.
- [ ] Real icons present in `src-tauri/icons` (including `icon.ico`).
- [ ] `npm run build:windows` produces the installer.
- [ ] Installer(s) **code-signed** with a timestamp.
- [ ] WebView2 mode chosen deliberately (`embedBootstrapper`).
- [ ] Smoke-test the installed app on a clean VM: launch, select a device,
      hear monitoring, record, export.
- [ ] AI Voice: `python/` lies next to the installed `vomic.exe`, and
      *Set up AI Voice* finishes on a computer without Python.
- [ ] SHA-256 the installers and publish checksums alongside the release.

---

## 10. CI notes

- Build on `windows-latest` with Rust stable + the MSVC toolchain (GitHub's
  runners include the VS Build Tools).
- Cache `~/.cargo` and `src-tauri/target` to keep incremental builds fast.
- Keep the code-signing certificate in a secret and sign in a post-bundle step.
- The default build has no GPU dependency, so the standard runner needs nothing
  special; only a `--features cuda` build would require the NVML headers/SDK.
