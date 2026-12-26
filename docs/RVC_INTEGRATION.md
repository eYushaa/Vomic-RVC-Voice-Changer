# RVC integration

How Vomic's AI voice conversion works: environment setup, model import, the
exact sidecar wire protocol, the safety stance, performance presets, and how
latency is measured and surfaced.

The authoritative protocol is defined in
[`src-tauri/src/rvc/sidecar.rs`](../src-tauri/src/rvc/sidecar.rs). The Python
implementation lives in [`python/`](../python/README.md). If the two ever
differ, the Rust file wins.

---

## 1. Overview

Vomic spawns a **separate Python process** (`python/rvc_service.py`) and talks
to it over **newline-delimited JSON on stdin/stdout**. The process runs a real
RVC inference pipeline (F0 → HuBERT features → index retrieval → net_g). It is
entirely off the audio and UI threads. When it is absent, unavailable, or lacks
the ML stack, Vomic reports the exact reason and **never fabricates output**.

```
rvc_load_model ─▶ RvcClient.load_model ─▶ sidecar "load"  ─▶ progress… ─▶ ready
audio block    ─▶ RvcClient.convert    ─▶ sidecar "convert" ─▶ audio { data, sampleRate, latencyMs }
progress is surfaced to the UI on the vomic://model event
```

---

## 2. Environment setup

In the app: open the AI Voice card and click **Set up AI Voice**. What that does is
described in [Windows packaging](WINDOWS_PACKAGING.md#8-the-ai-voice-service).

By hand, or on another system: follow the comments in
[`python/requirements.txt`](../python/requirements.txt).

### Point Vomic at it

Usually there is nothing to do. The backend looks for its own set-up, then for a
virtual environment next to the app, on `PATH`, in the registry and in the usual install folders,
and picks the first interpreter that has PyTorch (`src-tauri/src/rvc/python.rs`).
Another one can be chosen in Settings → AI & Performance, or set with
environment variables:

| Variable | Meaning | Default |
| --- | --- | --- |
| `RVC_PYTHON` | Absolute path to the interpreter. The app's own set-up wins over it. | found automatically |
| `RVC_SERVICE` | Absolute path to `rvc_service.py`. | `<app_data_dir>/python/rvc_service.py` |

You can check availability from the UI (or the `rvc_sidecar_status` command),
which returns a `SidecarAvailability` with a human reason.

### GPU vs CPU selection

The request `device` field is `auto` | `cuda` | `cpu` | `directml`:

- `auto` — CUDA when `torch.cuda.is_available()`, else CPU.
- `cuda` — GPU (falls back to CPU only if CUDA is genuinely absent).
- `cpu` — always CPU.
- `directml` — accepted for API compatibility, **degrades to CPU here** (no
  DirectML provider is shipped). The load progress states this explicitly.

The authoritative recommendation for the *UI* comes from the Rust hardware
probe (`rvc_hardware` → `HardwareInfo.recommendedDevice`/`recommendedPreset`),
which requires the Rust `cuda` feature to read VRAM via NVML.

---

## 3. Importing models

You choose a `.pth` checkpoint, optionally its `.index`, a name and an icon. Vomic's
importer does **not** execute or unpickle the file:

1. `rvc_import_model(path, indexPath, name, icon)` validates the extension (`.pth`/`.pt`/`.bin`).
2. It copies the checkpoint into `app_data_dir/models/<id>-<stem>.pth`, and the
   chosen `.index` to `app_data_dir/models/<id>-<index name>.index`.
3. It computes the **SHA-256** and sniffs the *declared* format & sample rate
   from the filename (`48k`/`40k`/…) or a non-executing header scan.
4. It stores a row in the `models` table and returns an `RvcModel`.

The `.pth` is only ever *loaded* — inside the sandboxed sidecar, on explicit
user action (`rvc_load_model`).

**Supported checkpoints:** RVC v1 (`…v1…`) and v2 (`…v2…`), at 40 kHz (v2
default), 48 kHz or 32 kHz. `.safetensors` checkpoints are also accepted by the
loader (they contain no pickle).

**Indices:** the `.index` of the model is filled in automatically when it lies
next to the checkpoint: `<model>.index`, or any index whose name contains the
model name, such as `added_IVF1186_Flat_nprobe_1_<model>_v2.index`. It enables
feature retrieval (controlled by `indexRate`). The flat formats RVC writes are
read directly; `faiss` is only needed for other index types. An index that
cannot be read is skipped with a message, the model still loads.

---

## 4. The sidecar JSON protocol

Every frame is **one JSON object on one line**. Request keys are camelCase
(matching the Rust `#[serde(rename_all = "camelCase")]` structs).

### Requests (client → service)

**ping**
```json
{ "type": "ping", "id": "req-3" }
```

**load**
```json
{ "type": "load", "id": "load", "modelPath": "C:\\...\\voice.pth",
  "indexPath": "C:\\...\\voice.index", "device": "cpu", "precision": "fp32",
  "chunkMs": 80, "crossfadeMs": 60, "filterRadius": 3, "f0Method": "rmvpe",
  "gpuFirst": false }
```
`indexPath` may be `null`. The last four fields are optional: they tell the
service which chunk lengths to prepare (section 7).

**convert**
```json
{ "type": "convert", "audioB64": "<base64 of f32 LE PCM>", "sampleRate": 40000,
  "transpose": 0, "indexRate": 0.5, "f0Method": "rmvpe", "filterRadius": 3,
  "rmsMixRate": 1.0, "protect": 0.33, "chunkMs": 80, "crossfadeMs": 60,
  "device": "cpu", "precision": "fp32", "reset": false }
```
Note: `convert` has **no `id`** field.

Consecutive requests form one continuous stream. The service keeps the recent
input as context, converts it together with the new samples and joins the result
to the previous reply (SOLA + crossfade). The voice is delayed by `crossfadeMs` +
2 ms: up to 20 ms of it (8 ms for chunks up to 20 ms) are crossfaded, the rest is look-ahead, because the
content encoder is unreliable for the newest ~40 ms. The reply has the
**same length and sample rate** as the request, so the client only has to play
the replies back to back. `reset: true` (optional) starts a new stream.
`corrected: n` (optional) says that the first `n` samples are not new: they
replace the last `n` sent before, and nothing is returned for them (§ noise
filter).

**unload**
```json
{ "type": "unload", "id": "unload" }
```

### Responses (service → client)

**pong** — reply to `ping`.
```json
{ "type": "pong", "id": "req-3" }
```

**progress** — zero or more during `load`. `message` is optional.
```json
{ "type": "progress", "id": "load", "progress": 0.5, "phase": "loading", "message": "…" }
```
`phase` ∈ `downloading | verifying | loading | warming | ready | error`
(mapped by `phase_from_str` in `commands/rvc.rs`).

**ready** — `load` finished.
```json
{ "type": "ready", "id": "load" }
```

**audio** — reply to `convert`.
```json
{ "type": "audio", "data": "<base64 of f32 LE PCM>", "sampleRate": 48000, "latencyMs": 42.5 }
```

**error** — any failure. `id` echoes the request id (empty `""` for `convert`,
which carries none).
```json
{ "type": "error", "id": "load", "message": "model not found: …" }
```

### Two client behaviours you MUST match

1. **`unload` is silent.** `RvcClient::unload_model` sends the request but never
   reads a reply, and `load_model` treats *any* `ready` frame as completion
   (regardless of `id`). The service therefore emits **no** frame for `unload`;
   emitting one would leave a stale frame that the next `load` would consume as
   its own `ready`. (`rvc_service.py::_handle_unload`.)
2. **`convert` errors use an empty id** because the request has no id field.

### Audio wire encoding

Raw mono PCM as **float32, little-endian**, concatenated, then base64-encoded
(standard alphabet, `=` padding). The Rust client packs it in `build_convert`
and decodes it in `base64_decode`. The Python side mirrors this exactly in
`vomic_rvc/audioframe.py` (and is unit-tested against a manual LE packing).

---

## 5. Safety stance

A `.pth` checkpoint is a Python pickle; loading a hostile one with
`torch.load(..., weights_only=False)` is a remote-code-execution primitive.
`vomic_rvc/model.py` never does that:

1. **Preferred:** `torch.load(path, weights_only=True)` (torch ≥ 2.6 default),
   which only permits tensors and an allowlist of primitives.
2. **Legacy:** a `RestrictedUnpickler` that raises `UnsafeCheckpointError` for
   any global outside a small, audited allowlist (tensor rebuild helpers, numpy
   reconstruct shims, `OrderedDict`, …). It refuses `os.system`,
   `subprocess.*`, `builtins.eval/exec`, and every other code-execution gadget.

There is **no** code path that passes `weights_only=False`. A refused
checkpoint becomes a clean `error` frame, never a crash and never silent
success. FAISS `.index` files are a binary format (not a pickle) and carry no
code-loading risk. The Rust importer adds a first layer by treating the file as
opaque bytes.

---

## 6. Performance presets

`PerfPreset` is `lowLatency | balanced | highQuality`. The Rust hardware probe
recommends one:

| VRAM / cores | Device | Preset |
| --- | --- | --- |
| CUDA, ≥ 8 GB VRAM | CUDA | High quality |
| CUDA, ≥ 4 GB VRAM | CUDA | Balanced |
| CUDA, < 4 GB VRAM | CUDA | Low latency |
| CPU, ≥ 8 cores | CPU | Balanced |
| CPU, < 8 cores | CPU | Low latency |

These map to `RvcSettings` values that include `chunkMs`, `crossfadeMs`,
`bufferMs`, `filterRadius` and `precision`. The backend clamps every value on
write (`Settings::sanitize`): `transpose ∈ [-24, 24]`, `indexRate ∈ [0, 1]`,
`filterRadius ∈ [0, 7]`, `rmsMixRate ∈ [0, 1]`, `protect ∈ [0, 0.5]`,
`chunkMs ∈ [10, 1000]`, `crossfadeMs ∈ [0, 200]`, `bufferMs ∈ [10, 1000]`.

---

## 7. Latency: measured, never fabricated

- The sidecar measures the **wall-clock elapsed time** of a `convert` call with
  `time.perf_counter()` and reports it as `latencyMs`.
- `RvcClient::convert` stores it; `rvc_perf_stats` surfaces it as
  `PerfStats.inferenceMs`, and `PerfStats.inferenceMs` is `null` (not `0`) when
  no model has run.
- The engine's `inference_ms` atomic uses NaN-bits to mean "unavailable".
- `src-tauri/src/audio/rvc_stream.rs` lets chunks grow while the service is
  busy, so no words are lost. `audio/playout.rs` hides varying inference times:
  a late reply is covered by mirrored audio that fades out, the delay grows by
  just as much as was missing, and audio that turns out not to be needed in
  reserve is cut out again, in a pause if possible.
- `audio/wasapi_out.rs` hands audio to Windows about 2.5 ms before it is
  collected instead of keeping a full buffer (22 ms) in front of the device.
  Devices that allow it are collected from every 2.67 ms instead of every 10.
- VB-CABLE is played into directly, past the Windows mixer (WASAPI exclusive
  mode), when no other program is playing into it. The cable delays by a number
  of samples, not of milliseconds, so the audio is sent at 192 kHz with every
  sample four times; the recording end at 48 kHz takes every fourth one and gets
  exactly what was sent. From the app to a program that records CABLE Output
  this takes 39 ms on average instead of 72 (18 starts each; it differs from
  start to start, 26 to 48 ms, and stays the same while running). In return no
  other program can play into the cable meanwhile. If any step fails, or the
  cable is in use, the audio goes through the mixer as for other devices.
  `latencyMs` does not contain the cable's delay.
- Chunks above 20 ms keep 30 ms of audio in reserve. With 10 or 20 ms the delay
  ended up at nearly the same length, only after several gaps.
- `crossfadeMs` (the look-ahead) decides how robotic the voice sounds. The app
  sets 8 for 10 ms chunks, where the delay counts most, 18 for 20 ms chunks and
  60 for longer ones. More of it still sounds better, at the price of delay.
- Live audio ends at "now", but the synthesizer depends on what comes after a
  sound: given 80 ms more of the true features, a live chunk would come within
  3.3 dB of the converted file. So two networks were trained for the live path
  (`scripts/train_live_content.py`, stored in `assets/live_content.pt`, 33 MB):
  - changes to ContentVec's transformer. The original judges the newest frames
    badly, because it cannot hear how they go on. The changed one says at once
    what the original says 640 ms later, and guesses the next 80 ms;
  - `PitchAhead` (`_vendor/foresight.py`), which corrects the newest pitch
    frames and goes on for 80 ms. It is only used with v2 models (768 features)
    and gains little (0.02 dB on average).

  The guessed frames are context for the synthesizer and never turned into
  audio that is played (`BEYOND`, `DECODED` in `live.py`). They were trained
  with RVC's own base voices and 16 languages, so they do not belong to any
  voice model; v1 and v2 models use them. Files are converted with the original
  ContentVec. Distance of the live voice from the converted file at 10 ms
  chunks, mean of nine pairs of voice (six models) and language (Turkish,
  English), none of these voices trained on:

  | look-ahead | former version | now |
  | --- | --- | --- |
  | 5 ms | - | 4.6 dB |
  | 8 ms | 4.7 dB | 4.4 dB |
  | 18 ms | 4.5 dB | - |

  Two conversions of the same file differ by about 1.4 dB. With recordings of
  real people the change was 6.1 to 5.5 (Turkish), 5.4 to 5.3 (English), 5.3 to
  4.7 (Italian) and 6.8 to 6.9 dB (Polish; the last two not trained on).
- Breathy and emotional recordings among the training data do no harm: trained
  for equally long with and without them, the results were the same within
  2 %, on calm speech too.
- The latent noise is 60 % of RVC's usual amount (`RANDOMNESS` in `live.py`):
  chunks agree a little better with each other.
- Silence is converted like speech on purpose. Skipping every other silent chunk
  halves the power drawn in pauses, but the card lowers its clock, and the first
  chunks of speech then take 8 to 11 ms instead of 6.
- The networks run in fp16. INT8 quantization promises little: feeding them 2 to
  12 times less data shortens each only by 5 to 50 %, because much of the time
  goes into launching ~1000 small operations.
- The networks need
  some audio after the point they work on; `live.py` replaces what is missing by
  a mirrored copy of the newest audio and lets the synthesizer run a few frames
  past the end.
- Chunks have one of a few lengths (1, 2, 4 or 8 × `chunkMs`, and 16 × for
  chunks up to 20 ms; `GROWTH` in `rvc_stream.rs` = `live_sizes` in `infer.py`). On CUDA the service records all
  networks as one CUDA graph per length when the model loads
  (`python/vomic_rvc/live.py`) and replays it for every chunk. RMVPE only
  measures the newest 320 ms; older pitch frames are remembered. For 10 ms
  chunks the content encoder remembers its older frames too (`RollingContent`).
  Independent parts (content and pitch, the vocoder's branches) run on several
  CUDA streams at once.
- On CUDA the networks run in rewritten, channels-last form
  (`_vendor/fast.py`): with so little data per call, most of the GPU's time went
  into converting memory layouts. `tests/test_fast.py` checks that they compute
  the same as the regular ones. A 10 ms chunk takes ~6 ms on an RTX 3060, so
  that setting keeps the card about 60 % busy; 40 ms and more leave most of it
  free, for example for a game.
- Changing
  `chunkMs`, `crossfadeMs` or `filterRadius` while speaking records again, which
  costs one gap of about 0.4 s.
- `python/vomic_rvc/priority.py` raises the service's CPU and GPU priority.
  Another program that keeps the card busy still doubles the inference time,
  unless "AI voice first on the graphics card" (`gpuFirst`) is on. It is off by
  default, because NVIDIA drivers can freeze with it.
- Engine `latencyMs` is measured: from the arrival of the microphone packet with
  a frame in it to the moment Windows collects that frame, look-ahead included.
  What the drivers and devices add is not in it. CPU load is an EMA of real
  processing time vs. block time.

The AI voice comes first in the signal path: input gain → gate and high-pass →
RVC → selected effect → output gain. Any effect can be used on the new voice.

### The noise filter in front of it

With "Noise filter" on, the path is input gain → high-pass → noise filter → RVC
(no gate: the filter needs to hear the noise). The network, DPDFNet-2, works in
overlapping 20 ms frames and is best when it knows the next 40 ms as well. RVC
does not wait for that:

- The newest 10 ms go on once the next 10 ms have been heard. For what the
  network would like to know beyond that, it hears two made-up frames: the past in
  a mirror, fading. This is the filter's whole delay, plus 2 to 3 ms of computing.
  With one such frame the start of every key press came through.
- The 20 ms before are sent again with every request, in the better versions that
  exist by now (`corrected`). They replace what was sent before, so everything
  RVC looks back at is clean (`RvcStream::push_filtered`,
  `test_corrected_audio_replaces_…`).

The live voice with 10 ms chunks. Wrong words: as Whisper large-v3 understood
two Turkish texts in four noises, 10 or 18 dB below the voice (about 200 words
per row, so a percent or two means nothing). Marks from 0 to 10: Gemini, without
knowing which version it heard, both texts with a fan, a keyboard and other
people talking.

| | wrong words | voice | words | quiet background |
| --- | --- | --- | --- | --- |
| no filter | – | 3.7 | 6.0 | 1.2 |
| DeepFilterNet3, no delay (the filter before this one) | 5.9 % | 6.3 | 8.2 | 6.8 |
| DPDFNet-2, 10 ms late, as built | 4.5 % | 8.2 | 9.2 | 8.5 |

The filter as built ranked first in all six. On the recording in `tests/data/` it
reaches 10.3 dB signal-to-noise ratio; the published model, 40 ms late, 10.8 dB.

DeepFilterNet3 took 3 to 7 dB off everything above 3 kHz in loud noise, which
sounded dull. Spectral distance to the clean voice is a poor judge here: it
preferred versions that left some noise, which listeners liked least.

The filter does not know whose voice it is to keep: a second person speaking
clearly near the microphone is speech and stays.

Every number the UI shows originates from real measurement. Where a value
cannot be probed (e.g. VRAM without the `cuda` feature), the field is **absent**
rather than invented.

---

## 8. Testing

### With a real model

`python/scripts/convert_file.py` converts a file with the code the app uses.
`--live` sends it through the real-time chunk path and prints the latency:

```bash
python python/scripts/convert_file.py in.wav out.wav --model voice.pth \
    --index voice.index --transpose 12 --device cuda --precision fp16 --live
```

### Without a GPU / without torch

The protocol can be exercised on any machine:

```bash
# stdlib only — no venv, no torch
python python/tests/test_protocol.py

# or with pytest
python -m pytest python/tests -q
```

Both spawn the service in `--mock` **passthrough** mode. Passthrough echoes
audio unchanged and is explicitly labelled `passthrough (no audio conversion)`;
it is a wire-level smoke test, **not** voice conversion. The tests assert the
`ping`→`pong` round-trip, the `load`→`progress`*→`ready` sequence, the `audio`
frame schema, and that a missing model returns a clean error.

---

## 9. Known limitations

- **Network weights are downloaded.** The network definitions (`net_g`,
  ContentVec, RMVPE) live in `vomic_rvc/_vendor/`; the ContentVec and RMVPE
  weights are fetched once and cached in the app data folder.
- **`fcpe` needs `torchfcpe`, `harvest` needs `pyworld`, `crepe` needs
  `torchcrepe`.** Without them the service uses RMVPE instead and says so on
  stderr, and the app does not offer the method. Only RMVPE and FCPE are fast
  enough for live chunks below 80 ms.
- **No 8-bit precision.** FP8 arithmetic needs an RTX 40 card or newer, and
  PyTorch has no INT8 convolutions on CUDA. Measured on an RTX 3060, 8-bit
  weights unpacked to FP16 make a layer 2 to 4 times slower, and INT8
  throughout ruins the voice.
- **DirectML is non-functional here** (no provider shipped) and locked in the
  settings as "Coming soon"; asked for over the protocol, it degrades to CPU
  with a stated reason.
- **GPU telemetry** needs the Rust `cuda` feature (`cargo build --features cuda`).
- **Passthrough performs no conversion** by design.
