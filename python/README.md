# Vomic RVC sidecar (`python/`)

The Python side of Vomic's AI voice conversion. It is a small, isolated
**inference service** that the Rust/Tauri backend spawns and talks to over
**newline-delimited JSON on stdin/stdout**. It never touches the audio or UI
threads and it never executes model code.

> The authoritative wire contract lives in
> `src-tauri/src/rvc/sidecar.rs`. This directory *implements* it. If the two
> ever disagree, the Rust file wins — read it, then match it here.

---

## TL;DR

In the app, open the AI Voice card and click **Set up AI Voice**. By hand: follow
the comments in [`requirements.txt`](requirements.txt).

You do **not** need any of this to run Vomic. Without it the app simply
reports that AI voice conversion is unavailable; everything else works.

---

## What works without installing anything

The service starts, answers `ping`, and returns a **clear error** for
`load`/`convert` on a machine with no torch/faiss. It **never fabricates
audio**. For integration smoke-testing there is an explicitly-labelled
**passthrough** mode that echoes audio unchanged:

```bash
python python/rvc_service.py --mock      # or --passthrough / --selftest
```

`--mock` is *not* voice conversion; it is a wire-level smoke test. The service
labels every load it performs as `passthrough (no audio conversion)` so a user
can never be misled.

Other entry-point flags:

| Flag        | Effect                                                        |
| ----------- | ------------------------------------------------------------- |
| `--mock`    | Force the passthrough backend (no torch needed).              |
| `--check`   | Print a JSON capability report (torch/faiss/python) to stderr. |
| `--version` | Print the sidecar version and exit.                           |

---

## How the Rust backend launches it

`src-tauri/src/commands/rvc.rs` configures the client from the environment on
the first RVC command:

* **`RVC_PYTHON`** — absolute path to the interpreter. If unset, the app
  searches the machine for one that has PyTorch.
* **`RVC_SERVICE`** — absolute path to `rvc_service.py`. Defaults to
  `<app_data_dir>/python/rvc_service.py`.

The working directory is set to the script's parent, so the sibling
`vomic_rvc/` package is importable. The Rust client spawns one long-lived
process per app session and communicates as follows:

```
Rust (sidecar.rs)                         Python (rvc_service.py)
   │  {"type":"ping","id":"req-3"}  ───────▶  main read loop
   │  ◀───────  {"type":"pong","id":"req-3"}
   │  {"type":"load","id":"load", ...}  ────▶  pipeline.load()
   │  ◀───  {"type":"progress", ...} (0..n)     ProgressReporter
   │  ◀───────  {"type":"ready","id":"load"}
   │  {"type":"convert", ...}  ─────────────▶  pipeline.convert()
   │  ◀───  {"type":"audio","data":..,"latencyMs":..}
   │  {"type":"unload","id":"unload"}  ─────▶  pipeline.unload()  (no reply!)
```

**Important client quirk:** `RvcClient::unload_model` sends `unload` but never
reads a reply, and `load_model` treats *any* `ready` frame as completion
(regardless of `id`). The service therefore emits **no** frame for `unload` —
emitting one would desync the next `load`. See `rvc_service.py` (`_handle_unload`).

---

## Layout

```
python/
├── rvc_service.py          # entry point: stdin/stdout JSON loop
├── vomic_rvc/
│   ├── __init__.py
│   ├── config.py           # sample rates, defaults, device/precision, wire keys
│   ├── audioframe.py       # float32 <-> base64 wire encoding
│   ├── pb.py / progress.py # progress reporting
│   ├── model.py            # SAFE .pth load (restricted unpickler) + .index
│   ├── f0.py               # rmvpe / fcpe / harvest / crepe
│   ├── infer.py            # the RVC convert pipeline
│   ├── live.py             # one recorded GPU graph per live chunk length
│   ├── resample.py         # sample-rate conversion
│   ├── passthrough.py      # dependency-free echo backend (labelled)
│   ├── pipeline.py         # backend selection + load/convert façade
│   └── _vendor/            # drop-in punto for synthesizer/HuBERT definitions
├── scripts/                # convert a file, train the live network
├── requirements.lock       # what the app's one-click set-up installs
├── requirements.txt        # for installing by hand
└── tests/test_protocol.py  # protocol + codec tests (run without pytest too)
```

---

## Running the tests

With pytest (installed by `requirements.txt`):

```bash
python -m pytest python/tests -q
```

Without any third-party packages (standard library only — this is the path the
project's verification uses, since it needs no network or venv):

```bash
python python/tests/test_protocol.py
```

Both paths spawn `rvc_service.py` as a real subprocess in `--mock` mode and
assert on the exact JSON frames, so they validate the wire contract end-to-end.

---

## Security stance

A `.pth` file is a Python pickle. `vomic_rvc/model.py` **never** calls
`torch.load(..., weights_only=False)`. It prefers `weights_only=True` (torch
≥ 2.6 default) and otherwise uses a `RestrictedUnpickler` that refuses every
global outside a small, audited allowlist. A hostile checkpoint raises
`UnsafeCheckpointError` and is reported as a clean protocol error. FAISS
`.index` files are a binary format, not a pickle, so they carry no code-load
risk. See `docs/RVC_INTEGRATION.md` for the full rationale.

---

## GPU (CUDA) and CPU selection

* **CPU** works everywhere, but slower.
* **CUDA** needs the CUDA build of PyTorch (see `requirements.txt`). The
  `device` field on a request is `auto` | `cuda` | `cpu` | `directml`.
  `auto` picks CUDA when `torch.cuda.is_available()`, else CPU. The Rust
  hardware probe (`rvc_hardware`) is the authoritative source for what the UI
  recommends; this service only honours the requested device.

`directml` is accepted for API compatibility but degrades to CPU here (there is
no DirectML provider in the torch/onnx paths this project ships); the load
progress messages say so rather than pretending.

---

## Where models and indices live

The Rust importer copies a user-supplied `.pth` (and sibling `.index`) into
`app_data_dir/models` and stores the row in SQLite. The sidecar simply receives
absolute `modelPath`/`indexPath` strings and loads them. See
`docs/RVC_INTEGRATION.md` for the import flow and the storage layout.

---

## Known limitations

* The network definitions are in `vomic_rvc/_vendor/`; the ContentVec and RMVPE
  weights are downloaded on first use and cached.
* Only `rmvpe`, `fcpe`, `harvest`, `crepe` F0 backends are wired. `fcpe` needs
  `torchfcpe`, `harvest` needs `pyworld` and `crepe` needs `torchcrepe`; without
  them RMVPE is used and the app does not offer them.
* DirectML is not a functional backend here (see above).
* The passthrough backend performs no conversion by design.
