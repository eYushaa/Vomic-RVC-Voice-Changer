"""Configuration for the Vomic RVC sidecar.

Centralises every constant the other modules need: the sample rates the Rust
engine exchanges, the RVC model rates this service supports, and the
snake_case keys of the wire protocol. Keeping the wire keys here (rather than
inlining string literals) makes it obvious that this file is the *only* place
that has to change if the Rust contract in ``src-tauri/src/rvc/sidecar.rs``
ever moves.

The protocol keys are copied verbatim from
``src-tauri/src/rvc/sidecar.rs`` — the Rust structs use
``#[serde(rename_all = "camelCase")]``, so the encoded JSON is camelCase even
though the Rust identifiers are snake_case.
"""

from __future__ import annotations

import os
from dataclasses import dataclass, field
from typing import Optional

# --------------------------------------------------------------------------- #
# Sample rates
# --------------------------------------------------------------------------- #

#: Device / DSP rates the Rust engine works at (see audio/resample.rs). The
#: engine resamples to/from these before handing audio to the sidecar.
ENGINE_SAMPLE_RATES = (48_000, 44_100, 32_000)

#: RVC v2 checkpoints are almost always 40 kHz; v1 checkpoints are 32 kHz. We
#: also accept 48 kHz checkpoints. The Rust side sniffs this from the filename
#: (``models::sniff_sample_rate``) and stores it on the model row.
SUPPORTED_MODEL_RATES = (40_000, 48_000, 32_000)

#: The rate at which the speech encoder (HuBERT / ContentVec) expects features.
CONTENT_ENCODER_RATE = 16_000

#: Fallback model rate when a checkpoint declares none (RVC's common default).
DEFAULT_MODEL_RATE = 40_000

#: Hop size of the content encoder's feature frames, in samples at 16 kHz.
#: HuBERT features are emitted every 320 samples (20 ms) at 16 kHz.
CONTENT_HOP = 320

# --------------------------------------------------------------------------- #
# F0 methods
# --------------------------------------------------------------------------- #

VALID_F0_METHODS = ("rmvpe", "fcpe", "harvest", "crepe")

#: Default F0 extraction hop (ms) per method. Mirrors the RVC-webui defaults.
F0_HOP_MS = {
    "rmvpe": 10.0,
    "fcpe": 10.0,
    "harvest": 10.0,
    "crepe": 10.0,
}

# --------------------------------------------------------------------------- #
# Devices / precision
# --------------------------------------------------------------------------- #

VALID_DEVICES = ("auto", "cuda", "cpu", "directml")
VALID_PRECISIONS = ("fp32", "fp16")


def resolve_device(requested: str) -> str:
    """Turn a requested device string into a concrete ``"cpu"``/``"cuda"``.

    ``auto`` prefers CUDA when the installed torch build exposes it, else CPU.
    ``directml`` is a Windows DirectML path that the torch/onnx backends do
    not provide here, so it degrades to CPU with a warning surfaced by the
    caller (see :meth:`vomic_rvc.pipeline.RvcPipeline.load`).
    """
    req = (requested or "auto").strip().lower()
    if req == "cpu":
        return "cpu"
    if req in ("cuda", "directml", "auto"):
        try:
            import torch  # noqa: WPS433 (lazy by design)

            if req != "directml" and torch.cuda.is_available():
                return "cuda"
        except Exception:  # pragma: no cover - torch absent or broken
            pass
        return "cpu"
    return "cpu"


def normalize_precision(requested: str) -> str:
    """Clamp an incoming precision string to a supported value."""
    p = (requested or "fp32").strip().lower()
    return p if p in VALID_PRECISIONS else "fp32"


# --------------------------------------------------------------------------- #
# Wire protocol keys (copied from sidecar.rs)
# --------------------------------------------------------------------------- #


@dataclass(frozen=True)
class RequestKeys:
    """Field names used on request frames (Rust ``RvcRequest``)."""

    type: str = "type"
    id: str = "id"
    # convert
    audio: str = "audioB64"
    sample_rate: str = "sampleRate"
    transpose: str = "transpose"
    index_rate: str = "indexRate"
    f0_method: str = "f0Method"
    filter_radius: str = "filterRadius"
    rms_mix_rate: str = "rmsMixRate"
    protect: str = "protect"
    chunk_ms: str = "chunkMs"
    crossfade_ms: str = "crossfadeMs"
    device: str = "device"
    precision: str = "precision"
    reset: str = "reset"
    corrected: str = "corrected"
    # load
    model_path: str = "modelPath"
    index_path: str = "indexPath"


@dataclass(frozen=True)
class ResponseKeys:
    """Field names used on response frames (Rust ``RvcResponse``)."""

    type: str = "type"
    id: str = "id"
    message: str = "message"
    # progress
    progress: str = "progress"
    phase: str = "phase"
    # audio
    data: str = "data"
    sample_rate: str = "sampleRate"
    latency_ms: str = "latencyMs"


#: Request ``type`` discriminants (camelCase, matching the Rust enum tags).
REQ_PING = "ping"
REQ_LOAD = "load"
REQ_CONVERT = "convert"
REQ_UNLOAD = "unload"

#: Response ``type`` discriminants.
RESP_PONG = "pong"
RESP_READY = "ready"
RESP_PROGRESS = "progress"
RESP_AUDIO = "audio"
RESP_ERROR = "error"


# --------------------------------------------------------------------------- #
# Conversion defaults (mirror Rust ``RvcSettings::default``)
# --------------------------------------------------------------------------- #


@dataclass
class ConvertParams:
    """Resolved, validated parameters for one ``convert`` request."""

    transpose: float = 0.0
    index_rate: float = 0.5
    f0_method: str = "rmvpe"
    filter_radius: int = 3
    rms_mix_rate: float = 1.0
    protect: float = 0.33
    chunk_ms: float = 80.0
    crossfade_ms: float = 18.0
    device: str = "cpu"
    precision: str = "fp32"
    #: Start a new stream: drop audio context left over from earlier chunks.
    reset: bool = False
    #: The first so many samples are not new: they replace the newest ones sent
    #: before, of which only a rough version existed (noise filter).
    corrected: int = 0

    @classmethod
    def from_request(cls, req: dict) -> "ConvertParams":
        """Build params from a raw request dict, applying the Rust clamps.

        The clamps mirror ``Settings::sanitize`` in
        ``src-tauri/src/settings.rs`` so a malformed caller cannot push the
        model out of range.
        """
        rk = RequestKeys()
        f0 = str(req.get(rk.f0_method, "rmvpe")).strip().lower()
        if f0 not in VALID_F0_METHODS:
            f0 = "rmvpe"
        return cls(
            transpose=_clampf(req.get(rk.transpose, 0.0), -24.0, 24.0),
            index_rate=_clampf(req.get(rk.index_rate, 0.5), 0.0, 1.0),
            f0_method=f0,
            filter_radius=int(round(_clampf(req.get(rk.filter_radius, 3.0), 0.0, 7.0))),
            rms_mix_rate=_clampf(req.get(rk.rms_mix_rate, 1.0), 0.0, 1.0),
            protect=_clampf(req.get(rk.protect, 0.33), 0.0, 0.5),
            chunk_ms=_clampf(req.get(rk.chunk_ms, 80.0), 10.0, 1000.0),
            crossfade_ms=_clampf(req.get(rk.crossfade_ms, 18.0), 0.0, 200.0),
            device=str(req.get(rk.device, "cpu")).strip().lower(),
            precision=normalize_precision(req.get(rk.precision, "fp32")),
            reset=bool(req.get(rk.reset, False)),
            corrected=int(_clampf(req.get(rk.corrected, 0), 0, 1_000_000)),
        )


@dataclass
class Paths:
    """Resolved runtime paths for the service.

    Everything is optional: the service does not require any on-disk asset to
    start and answer ``ping``. ``models_dir`` is only consulted to bound model
    paths to a known location (defence-in-depth against a caller passing an
    arbitrary path).
    """

    models_dir: Optional[str] = None
    assets_dir: Optional[str] = None

    @classmethod
    def from_env(cls) -> "Paths":
        return cls(
            models_dir=os.environ.get("VOMIC_MODELS_DIR") or None,
            assets_dir=os.environ.get("VOMIC_RVC_ASSETS") or None,
        )


@dataclass
class ServiceConfig:
    """Top-level configuration bundle passed to :class:`RvcPipeline`."""

    paths: Paths = field(default_factory=Paths.from_env)
    #: When true the service is forced into dependency-free passthrough mode,
    #: even if torch happens to be importable. Useful for protocol testing.
    force_passthrough: bool = False


def _clampf(value: object, lo: float, hi: float) -> float:
    try:
        v = float(value)  # type: ignore[arg-type]
    except (TypeError, ValueError):
        v = lo
    if v != v:  # NaN
        v = lo
    return max(lo, min(hi, v))
