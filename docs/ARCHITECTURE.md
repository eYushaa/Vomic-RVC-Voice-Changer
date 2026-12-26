# Vomic architecture

A module-by-module walkthrough of the desktop app: the frontend state, the IPC
contract, the real-time audio design, the DSP pipeline, the RVC data flow and
the storage layout. It reflects the actual code — read the linked files for the
source of truth.

---

## 1. Process & crate overview

Vomic is a **Tauri 2** app: a Rust process hosts a WebView running the React
UI, and the two communicate solely over Tauri's IPC (commands + events).

```
┌────────── Rust process ──────────┐        ┌──────── WebView ────────┐
│ src-tauri/src/lib.rs             │◀──────▶│ src/main.tsx, App.tsx   │
│  · #[tauri::command]s            │  IPC   │  · Zustand stores       │
│  · AppState (state.rs)           │        │  · core/audio/*         │
│  · audio/ dsp/ recording/ rvc/   │        │  · core/effects/*       │
└────────────┬─────────────────────┘        └─────────────────────────┘
             │ spawns
             ▼
   Python RVC sidecar (python/rvc_service.py) — stdio, newline JSON
```

Crate modules (`src-tauri/src/lib.rs`): `audio`, `commands`, `db`, `dsp`,
`error`, `events`, `pack`, `platform`, `recording`, `rvc`, `settings`,
`state`, `types`, `util`.

---

## 2. Frontend

### Entry & shell
- `src/main.tsx` mounts `src/App.tsx`.
- `src/App.tsx` composes the title bar, the effect strip, the analyser, the
  microphone visual and the Voice Lab surface.
- `src/components/voicelab/VoiceLabView.tsx` is the AI-voice / model surface.

### State (`src/state/`)
Zustand stores, mirrored to the backend:

| Store | Role |
| --- | --- |
| `useAppStore.ts` | Ephemeral UI: active view, toasts, transient flags. |
| `useSettingsStore.ts` | The `Settings` tree (§ `settings.rs`). Pushed to the backend with `put_settings`, pulled with `get_settings`. |
| `useLibraryStore.ts` | Recordings & models library state. |
| `state/persist.ts`, `state/index.ts` | Persistence helpers / barrel. |

The **backend `Settings` copy is authoritative**: `put_settings` validates and
clamps ranges (`Settings::sanitize`) so a malformed payload cannot poison the
audio or DSP config.

### Audio layer (`src/core/audio/`)
- `tauri-bridge.ts` — the **typed IPC boundary**. Every function maps to a
  `#[tauri::command]`; every event has a payload type. It dynamically imports
  `@tauri-apps/api` so the browser build (below) works without Tauri.
- `engine.ts` — the browser **WebAudio fallback** engine used by `npm run dev`.
- `useAudioController.ts` — orchestrates start/stop, effect pushes, recording.
- `useAnalysis.ts` — subscribes to `vomic://analysis` and feeds visualisers.
- `types.ts` — `AudioAnalysisSnapshot`, `DeviceList`, `PerfStats`, … and the
  `VOMIC_EVENTS` name map.

### Effects layer (`src/core/effects/`)
- `catalog.ts` — the built-in `EffectDefinition[]` (pure data: metadata + a
  `ChainModule[]` graph). See [ADDING_EFFECTS.md](ADDING_EFFECTS.md).
- `types.ts` — `ChainModule`, `ModuleParam`, `RvcSettings`, `PackManifest`, …
- `dspGraph.ts` — builds a browser-side graph from a chain (fallback path).
- `catalog.test.ts` — validates the catalog's shape/invariants.

### Design layer (`src/design/`, `src/styles/`)
- `design/colors.ts` — colour math incl. `readableInk`, `themeAccent`.
- `design/motion.ts` — the shared spring/variant vocabulary.
- `styles/tokens.css` — the single source of truth for colour, spacing type,
  radii and motion. See [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md).

---

## 3. IPC contract

Names below are verified against `src/core/audio/tauri-bridge.ts` (frontend),
`src-tauri/src/lib.rs` (command registry) and `src-tauri/src/events.rs`
(emitters). Tauri maps JS camelCase argument keys onto the snake_case Rust
parameters.

### Commands (frontend ⇄ backend)

| Frontend `bridge.*` | Rust command | Returns |
| --- | --- | --- |
| `listDevices` | `list_devices` | `DeviceList` |
| `startAudio(config)` | `start_audio` | `{ ok }` |
| `stopAudio` | `stop_audio` | — |
| `setEffect(effectId, chain, intensity)` | `set_effect` | — |
| `setMute` | `set_mute` | — |
| `setMonitoring` | `set_monitoring` | — |
| `setGain` | `set_gain` | — |
| `setNoiseFilter` | `set_noise_filter` | — |
| `startRecording(opts)` | `start_recording` | `RecordingMeta` |
| `pauseRecording` / `resumeRecording` | `pause_recording` / `resume_recording` | — |
| `stopRecording` | `stop_recording` | `RecordingMeta` |
| `listRecordings` | `list_recordings` | `RecordingMeta[]` |
| `deleteRecording(id)` | `delete_recording` | — |
| `trimRecording(id, start, end)` | `trim_recording` | `RecordingMeta` |
| `exportRecording(id, format, bitDepth, sampleRate)` | `export_recording` | `string` (path) |
| `setOutputFormat(...)` | `set_output_format` | — |
| `rvcFindIndex(path)` | `rvc_find_index` | `string \| null` |
| `rvcImportModel(path, look)` | `rvc_import_model` | `RvcModel` |
| `rvcUpdateModel(id, look)` | `rvc_update_model` | `RvcModel` |
| `rvcListModels` | `rvc_list_models` | `RvcModel[]` |
| `rvcLoadModel(id)` | `rvc_load_model` | — (progress on `vomic://model`) |
| `rvcUnloadModel(id)` | `rvc_unload_model` | — |
| `rvcUpdateSettings(settings)` | `rvc_update_settings` | — |
| `rvcPerfStats` | `rvc_perf_stats` | `PerfStats` |
| `rvcHardware` | `rvc_hardware` | `HardwareInfo` |
| `discoverCatalog` | `discover_catalog` | `DiscoverItem[]` |
| `installPack(id)` | `install_pack` | — |
| `uninstallPack(id)` | `uninstall_pack` | — |
| `checkPackUpdate(id)` | `check_pack_update` | `{ updateAvailable, version }` |
| `getSettings` | `get_settings` | `string` (JSON) |
| `putSettings(json)` | `put_settings` | — |
| `pickDirectory` | `pick_directory` | `string \| null` |
| `revealInFolder(path)` | `reveal_in_folder` | — |
| `globalShortcutsSet(list)` | `global_shortcuts_set` | — |
| `windowMinimize` / `windowMaximize` / `windowClose` | `window_minimize` / `window_maximize` / `window_close` | closing hides the window; Vomic stays in the tray (`tray.rs`) |

**Backend-only extension commands** (registered in `lib.rs`, not wrapped in the
current `bridge` object — available for future UI or diagnostics):

| Rust command | Purpose |
| --- | --- |
| `engine_status` | Live `EngineStatus` (running, virtual-mic status, latency). |
| `list_input_devices` / `list_output_devices` | Convenience splits of `list_devices`. |
| `rvc_sidecar_status` | `SidecarAvailability` — the honest reason AI voice is gated. |
| `open_url(url)` | Open an external URL via the opener plugin (docs/licenses). |
| `app_paths` | Report the resolved config/data directories. |

### Events (backend → frontend)

| Event | Payload | Emitter |
| --- | --- | --- |
| `vomic://analysis` | `AudioAnalysisSnapshot` | `events::emit_analysis` |
| `vomic://recording` | `RecordingEvent` | `events::emit_recording` |
| `vomic://perf` | `PerfStats` | `events::emit_perf` |
| `vomic://model` | `ModelLoadProgress` | `events::emit_model` |
| `vomic://devices` | `DeviceList` | `events::emit_devices` |

**Documented-but-unconsumed extension events:**

| Event | Payload | Notes |
| --- | --- | --- |
| `vomic://pack` | `ModelLoadProgress` | Emitted by `events::emit_pack` for pack install progress; not in `VOMIC_EVENTS`. |
| `vomic://shortcut` | `{ accelerator, state }` | Emitted from the global-shortcut handler in `lib.rs`; the in-window listener in `useHotkeys.ts` covers the fallback. |

---

## 4. The real-time audio engine (`src-tauri/src/audio/engine.rs`)

The graded requirement is **RT-safety**: the audio callback must never
allocate, lock, log, or touch disk.

```
CPAL in callback ──▶ [input ring] ──▶ processing thread ──▶ [monitor ring] ─▶ CPAL out
   (no alloc/lock)     (rtrb SPSC)      (owns DSP+analysis)  [virtual ring] ─▶ CPAL out
                                                            rec channel ────▶ recorder thread
```

- **Capture callback** pushes interleaved `f32` into an `rtrb` lock-free SPSC
  ring and nothing else.
- **Processing thread** pulls whole mono frames, applies input gain, swaps in
  the AI voice if it is on (inference runs in a worker thread), runs the
  `ChainEngine`, applies output gain + mute, fans out to monitoring, the
  virtual-mic ring and the recorder channel, then runs the `Analyzer` ~30 times a second.
- **Virtual cables** (`devices::is_virtual_cable`) chosen as the output device
  always get the voice, whether or not monitoring (the headphones button) is on:
  nobody hears a cable, it is there for other programs. Speakers and headphones
  only play the voice while monitoring is on.
- **Playback** (`audio/playout.rs`, `audio/wasapi_out.rs`) goes through one ring
  per device, which is empty most of the time. On Windows an own WASAPI thread
  fills each 10 ms period just before it is collected; CPAL is the fallback.
  VB-CABLE gets the audio directly, without the Windows mixer in between.
- **Stream-owner thread** builds/plays/drops the CPAL streams because
  `cpal::Stream` is not guaranteed `Send`; the shared `AudioEngineHandle`
  therefore contains only atomics + channels.
- **Control** (gains, mute, monitoring, intensity) lives in atomics
  (`AtomicBool`/`AtomicU64` with `f32::to_bits`), so commands never block the
  audio thread. Control *messages* (chain swaps, param sets) flow through a
  `crossbeam_channel`.
- **Metrics** (latency, CPU EMA, xruns, inference ms) are atomics; `PerfStats`
  reads them. `inference_ms` uses NaN-bits to mean "unavailable".

### Analysis (`audio/analysis.rs`)
A Hann-windowed 512-point `rustfft` transform feeds 16 log-spaced bands
(20 Hz–20 kHz) with a gentle perceptual curve, a 64-point decimated waveform
and decaying per-band peak-holds. Frames are emitted at ~60 Hz (16 ms period).

### Resampling (`audio/resample.rs`)
`rubato` windowed-sinc provides both a one-shot `resample` (offline/sidecar)
and a block `StreamResampler` (the audio path), so capture, DSP, output and the
RVC rate (16 k/40 k/48 k) can all differ.

### Devices & virtual mic
`audio/devices.rs` enumerates endpoints; `audio/virtual_mic.rs`
(`VirtualMicRouter`) detects a virtual device and exposes a status. Without a
signed driver there is simply no virtual endpoint — reported, never faked.

---

## 5. The DSP pipeline (`src-tauri/src/dsp/`)

- `mod.rs` defines the `Processor` trait (`prepare`/`process`/`reset`/
  `set_param`/`kind`) and shared helpers (`db_to_gain`, `soft_clip`, …).
- One module per block family: `biquad`, `filter_blocks`, `gate`, `dynamics`,
  `denoise`, `psola` (pitch), `pitch_track`, `pitch` (formants), `saturation`, `bitcrush`, `ring_mod`, `autowah`,
  `distortion`, `modulation`, `delay`, `reverb`, `spatial`, plus `smoothing`.
- `denoise.rs` is the noise filter: DPDFNet-2 (48 kHz), written out in
  `noise_net.rs` (no inference library; 4.4 MB of weights in `assets/`, one byte
  each for the large recurrent layers). It takes 2 to 3 ms of CPU per 10 ms and
  exists in two forms that share the network:
  - for the microphone (`audio.noiseFilter`, card "Noise filter" and the
    choice in the AI voice's area). It runs before everything else. A noise
    filter inside an effect is then left out. With the AI voice on, one of more
    than 50 % is moved here, since after the conversion it would come too late;
    lighter ones are left out.
  - as the `denoise` effect module.
  The published model answers 40 ms late. `NoiseFilter::new(rate, wait)` answers
  after `wait` blocks of 10 ms (the app: one; as an effect it is another 10 ms
  late to fill a block) and makes up for what it cannot know yet; see `docs/RVC_INTEGRATION.md`.
  `does_what_the_original_network_does` compares it with the published model on
  a recording in `tests/data/`.
- `psola.rs` shifts pitch, formants and sub-octave by re-spacing single pitch
  periods, so voices keep their timbre and consonants stay sharp.
- Effects that change loudness as a side effect run through
  `smoothing::LevelMatch`, so all voices play at about the same level. To check
  this, render the whole catalog over a WAV file:
  `node scripts/export-catalog.mjs catalog.json`, then
  `cargo run --release --example render_effects -- catalog.json voice.wav out`.
- `presets.rs` (`make_processor`) maps a `ChainModule` to a concrete
  `Processor`.
- `chain.rs` is the **interpreter**: `Chain::build` compiles a `ChainModule[]`
  into ordered `ChainLink`s; `Chain::process(buf, intensity)` runs them with
  per-node enable + `mix` and a global `intensity`. `ChainEngine` keeps the
  active **and** previous chains and **crossfades over 50 ms**
  (`CROSSFADE_MS`) so switching voices is click- and pop-free.

The same declarative schema is mirrored in TypeScript
(`src/core/effects/types.ts`) — one shape drives the UI controls, the Rust
graph, and marketplace packs.

---

## 6. Recording (`src-tauri/src/recording/`)

`recorder.rs` owns a thread + channel; the engine pushes `RecBlock`s
(processed + optional dry). `writer.rs` writes the container, `export.rs`
handles re-encode/export and `waveform.rs` builds the peak envelope. Container
support: WAV via `hound`; FLAC/OGG/MP3 decode via `symphonia`. Exporting
to a format without an encoder fails with an error; it never writes a broken file.

---

## 7. RVC data flow (`src-tauri/src/rvc/`)

```
rvc_load_model ──▶ RvcClient.load_model ──▶ sidecar "load" ──▶ progress/ready
                                                              │  (emitted on vomic://model)
audio block ─────▶ RvcClient.convert ─────▶ sidecar "convert" ──▶ audio (latencyMs)
```

- `sidecar.rs` — the client + wire protocol (the authoritative contract). It
  spawns `rvc_service.py` with `RVC_PYTHON`/`RVC_SERVICE` and speaks
  newline-JSON.
- `models.rs` — **non-executing** import of `.pth`/`.index`: SHA-256, copy into
  `app_data_dir/models`, filename/header sniff for sample rate & format. It
  never unpickles.
- `hardware.rs` — CPU/RAM via `sysinfo`; CUDA/VRAM via `nvml-wrapper` **only**
  under the `cuda` feature. Unprobed values are reported absent.
- `perf.rs` — a 1 Hz thread emitting `vomic://perf`, blending engine metrics
  with the last measured sidecar inference latency.

The Python side is documented in [RVC_INTEGRATION.md](RVC_INTEGRATION.md) and
[`python/README.md`](../python/README.md).

---

## 8. Packs (`src-tauri/src/pack/`)

- `manifest.rs` — parses & **validates** a `PackManifest`: `manifestVersion`
  must be `1`, versions must be semver, `accent` must be `#rrggbb`, `width`
  in `0..1`, every `integrity` digest must be a 64-char SHA-256 hex, and the
  payload matching `kind` must be present (`effect` / `preset` / `models`).
  There is **no code path that executes pack content**.
- `manager.rs` — installs/uninstalls packs, verifies integrity, records rows.

---

## 9. Storage layout

App directories resolve from `directories::ProjectDirs::from("com", "vomic",
"Vomic")` (`state.rs`):

| Dir | Contents |
| --- | --- |
| `config` | `settings.json` (atomic temp+rename write) |
| `data` | `vomic.db` (SQLite, WAL), `python/` (optional sidecar copy) |
| `data/recordings` | Recorded audio files |
| `data/models` | Imported `.pth` / `.index` |
| `data/logs` | Logs |

### SQLite schema (`db.rs`, one forward-only migration)

| Table | Key columns |
| --- | --- |
| `recordings` | `id`, `path`, `original_path`, `name`, `created_at`, `duration_ms`, `sample_rate`, `channels`, `format`, `bit_depth`, `effect_id`, `accent`, `favorite`, `tags_json`, `bytes`, `peaks_json`, `trimmed_of` |
| `models` | `id`, `name`, `description`, `accent`, `icon`, `width`, `model_path`, `index_path`, `sha256`, `format`, `sample_rate`, `pack_id`, `tags_json`, `favorite`, `created_at`, `updated_at`, `loaded` |
| `presets` | `id`, `name`, `description`, `accent`, `icon`, `width`, `chain_json`, `intensity`, timestamps |
| `installed_packs` | `id`, `name`, `version`, `kind`, `manifest_json`, `installed_at` |
| `collections` / `collection_items` | user groupings |

`user_version` tracks the applied migration count. The `Connection` is behind a
mutex and is **never** locked on the audio thread.

---

## 10. Errors

`error.rs` defines one `VomicError` enum. It serializes to the frontend as
`{ kind, message }` where `kind` is a stable discriminant (`Audio`, `Device`,
`Dsp`, `Io`, `Db`, `Rvc`, `Pack`, `Config`, `Serde`, `Permission`,
`Unsupported`), so the UI branches on `kind`, not on prose.
