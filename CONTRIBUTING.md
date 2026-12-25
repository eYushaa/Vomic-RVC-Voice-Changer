# Contributing to Vomic

Thanks for helping improve Vomic. This guide covers setup, the quality gates,
and the conventions that keep the real-time engine and the declarative data
model sound.

---

## Project layout

- `src/**` — React + TypeScript frontend (UI, Zustand state, the browser
  WebAudio fallback engine).
- `src-tauri/**` — Rust/Tauri backend (audio engine, DSP, recording, RVC client,
  packs, SQLite).
- `python/**` — the optional RVC inference sidecar.
- `docs/**` — architecture and integration documentation.

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the full walkthrough.

---

## Setup

```bash
npm install            # frontend deps
npm run tauri:dev      # native app (needs the Rust toolchain + MSVC build tools)
npm run dev            # browser demo (WebAudio fallback; no native audio)
```

Prerequisites: Node 18+, Rust 1.77+ with the MSVC toolchain, and (on Windows)
the Visual Studio C++ Build Tools + Windows SDK.

---

## Quality gates

Run these before opening a PR. All must pass.

```bash
# Frontend
npm run typecheck      # tsc --noEmit
npm test               # vitest run
npm run build          # tsc --noEmit && vite build

# Backend
cd src-tauri
cargo check
cargo test

# Sidecar (optional; works without a venv/torch)
python python/tests/test_protocol.py
```

---

## Conventions

### Rust
- Keep the **audio callback RT-safe**: no allocation, locks, logging or disk
  I/O on the realtime path. Heavy work belongs on the processing/stream-owner
  threads or a background thread.
- Prefer atomics + lock-free rings for control; use a channel for structural
  changes (e.g. chain swaps).
- Every serde type that crosses the IPC boundary uses
  `#[serde(rename_all = "camelCase")]` and mirrors the TypeScript type exactly.
- Return `crate::error::Result<T>`; the error `kind` discriminant is part of the
  frontend contract — do not change existing strings.

### TypeScript
- No `any` in public APIs; keep the bridge (`src/core/audio/tauri-bridge.ts`)
  and the shared types (`src/core/audio/types.ts`,
  `src/core/effects/types.ts`) authoritative.
- The backend `Settings` copy is authoritative; push with `put_settings`, read
  with `get_settings`.
- Pull colours, spacing, type and motion from tokens (`src/styles/tokens.css`,
  `src/design/motion.ts`); do not hard-code hex values or durations.

### Python (sidecar)
- **stdout is the wire.** All logging goes to stderr. Never `print()` to stdout.
- Newline-delimited JSON only; every response frame is one line.
- Import `torch`/`faiss` lazily; the service must start and answer `ping`
  without them.
- Never fake audio or latency. Missing capability ⇒ a clear `error` frame.
- Never unpickle a checkpoint with `weights_only=False`; use the safe loader in
  `vomic_rvc/model.py`.

---

## Adding an effect or a pack

See [docs/ADDING_EFFECTS.md](docs/ADDING_EFFECTS.md). In short: effects are pure
declarative data in `src/core/effects/catalog.ts` (a `ChainModule[]` plus
metadata); packs are declarative manifests validated by
`src-tauri/src/pack/manifest.rs`. Neither executes code.

---

## Changing the IPC contract

Command names, argument names and event names are a public contract. If you add
or change one:

1. Update the Rust `#[tauri::command]` and register it in `src-tauri/src/lib.rs`.
2. Update the corresponding wrapper/type in `src/core/audio/tauri-bridge.ts`.
3. Update [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)'s command/event tables.

Do not rename existing commands/events without a documented migration.

---

## Security

- Never load or execute user-supplied code. Packs and models are data; they are
  validated and integrity-checked, and models are only loaded inside the
  sandboxed sidecar on explicit user action.
- The checkpoint loader must remain restricted; any addition to the allowlist in
  `python/vomic_rvc/model.py` needs justification in the PR.

---

## Commit & PR

- Keep changes focused; one concern per PR where practical.
- Describe **what** changed and **why**, and note any contract/doc updates.
- Confirm the quality gates above pass, and paste their results in the PR.

## License

By contributing you agree your contributions are licensed under the project's
[MIT License](LICENSE).
