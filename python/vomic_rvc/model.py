"""Safe loading of RVC ``.pth`` checkpoints and FAISS ``.index`` files.

Security stance
---------------
A ``.pth`` file saved by ``torch.save`` is a **Python pickle**. A plain
``torch.load(path)`` (equivalently ``pickle.load`` with ``weights_only=False``)
executes arbitrary code embedded in the file — that is a remote-code-execution
primitive if a user imports a hostile voice model.

This module therefore *never* unpickles with ``weights_only=False``:

1. **Preferred path** — ``torch.load(..., weights_only=True)``. Modern torch
   (>= 2.0, default-from-true in 2.6) loads only tensors and a small allowlist
   of primitives and refuses anything else. This is the safest option and is
   used whenever the installed torch supports the keyword.
2. **Legacy fallback** — a :class:`RestrictedUnpickler` that raises
   :class:`UnsafeCheckpointError` for *any* global not explicitly allowlisted
   (tensor rebuild helpers, numpy reconstruct shims, ``OrderedDict`` …). This
   still refuses ``os.system``, ``subprocess.*``, ``builtins.eval``,
   ``builtins.exec`` and every other code-execution gadget.

There is **no** code path that passes ``weights_only=False``. If neither safe
path is available the load fails loudly and the user is told to upgrade torch.

The Rust importer (``src-tauri/src/rvc/models.rs``) already treats the file as
opaque bytes and never imports it into Python; this module is the *second*
layer, applied only when the user explicitly loads a model into the sandboxed
sidecar.
"""

from __future__ import annotations

import io
import pickle
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Optional

# --------------------------------------------------------------------------- #
# Errors
# --------------------------------------------------------------------------- #


class UnsafeCheckpointError(RuntimeError):
    """Raised when a checkpoint asks to load a global we refuse to import."""


class CheckpointFormatError(RuntimeError):
    """Raised when a checkpoint is structurally unreadable."""


# --------------------------------------------------------------------------- #
# Restricted unpickler
# --------------------------------------------------------------------------- #

#: Global symbols permitted inside a checkpoint pickle. Everything here is
#: either pure data plumbing or a tensor-reconstruction helper. Additions must
#: be reviewed: any entry that can *execute* code re-opens the RCE hole.
ALLOWED_GLOBALS: frozenset[str] = frozenset(
    {
        # torch tensor rebuild helpers (pure constructors over storage)
        "torch._utils._rebuild_tensor_v2",
        "torch._utils._rebuild_tensor",
        "torch._utils._rebuild_parameter",
        "torch._utils._rebuild_qtensor",
        "torch._utils._rebuild_sparse_tensor",
        "torch._utils._rebuild_wrapper_subclass",
        "torch.storage._load_from_bytes",
        # torch dtypes / devices
        "torch.float32",
        "torch.float16",
        "torch.float64",
        "torch.bfloat16",
        "torch.int64",
        "torch.int32",
        "torch.int16",
        "torch.uint8",
        "torch.bool",
        "torch.device",
        "torch.Size",
        # numpy reconstruct shims (data only)
        "numpy.core.multiarray._reconstruct",
        "numpy.core.multiarray.scalar",
        "numpy.ndarray",
        "numpy.dtype",
        "numpy.dtypes.Float32DType",
        "numpy.dtypes.Float64DType",
        # stdlib data containers / primitives
        "collections.OrderedDict",
        "collections.defaultdict",
        "builtins.slice",
        "builtins.bytes",
        "builtins.bytearray",
        "builtins.complex",
        "builtins.frozenset",
        "builtins.set",
    }
)


class RestrictedUnpickler(pickle.Unpickler):
    """An ``Unpickler`` that only resolves globals from :data:`ALLOWED_GLOBALS`."""

    def find_class(self, module: str, name: str) -> Any:  # noqa: D102
        key = f"{module}.{name}"
        if key in ALLOWED_GLOBALS:
            return super().find_class(module, name)
        raise UnsafeCheckpointError(
            f"refusing to load global '{key}' from checkpoint; it is not in the "
            "safe allowlist (this guards against embedded code execution)"
        )


class _RestrictedPickleModule:
    """A minimal ``pickle``-compatible shim for ``torch.load(pickle_module=...)``.

    ``torch.load`` expects an object exposing ``Unpickler`` and ``load``. We
    expose the restricted versions plus pass-throughs for ``dump``/``dumps``
    (unused on the load path but present for API compatibility).
    """

    Unpickler = RestrictedUnpickler
    UnpicklingError = pickle.UnpicklingError
    PickleError = pickle.PickleError

    @staticmethod
    def load(file, **kwargs):  # noqa: D102
        return RestrictedUnpickler(file).load()

    @staticmethod
    def loads(data: bytes, **kwargs):  # noqa: D102
        return RestrictedUnpickler(io.BytesIO(data)).load()

    @staticmethod
    def dump(obj, file, protocol=None, **kwargs):  # noqa: D102
        return pickle.dump(obj, file, protocol)

    @staticmethod
    def dumps(obj, protocol=None, **kwargs):  # noqa: D102
        return pickle.dumps(obj, protocol)


restricted_pickle = _RestrictedPickleModule()


# --------------------------------------------------------------------------- #
# Lazy torch import
# --------------------------------------------------------------------------- #


def _import_torch():  # type: ignore[no-untyped-def]
    try:
        import torch  # noqa: WPS433
    except Exception as exc:  # pragma: no cover - exercised when torch absent
        raise CheckpointFormatError(
            "PyTorch is not available in this environment. Install the ML "
            "requirements (see python/requirements.txt) to load real models."
        ) from exc
    return torch


def torch_available() -> bool:
    """True when torch imports cleanly."""
    try:
        import torch  # noqa: F401,WPS433

        return True
    except Exception:
        return False


def faiss_available() -> bool:
    """True when a faiss index implementation imports cleanly."""
    try:
        import faiss  # noqa: F401,WPS433

        return True
    except Exception:
        return False


# --------------------------------------------------------------------------- #
# Checkpoint loading
# --------------------------------------------------------------------------- #


def load_checkpoint(path: str | Path, device: str = "cpu") -> dict[str, Any]:
    """Safely load a ``.pth`` checkpoint into a plain dict.

    Tries ``weights_only=True`` first; on older torch builds without that
    keyword it falls back to the :class:`RestrictedUnpickler`. It **never**
    falls back to an unrestricted unpickle.
    """
    p = Path(path)
    if not p.exists():
        raise CheckpointFormatError(f"checkpoint not found: {p}")
    if p.suffix.lower() not in (".pth", ".pt", ".bin", ".safetensors"):
        raise CheckpointFormatError(f"unsupported checkpoint extension: {p.suffix}")

    # safetensors is inherently code-free; prefer it when asked for one.
    if p.suffix.lower() == ".safetensors":
        return _load_safetensors(p)

    torch = _import_torch()

    # 1) safest: weights_only=True
    try:
        return torch.load(str(p), map_location=device, weights_only=True)
    except TypeError:
        # torch build without the weights_only kwarg → legacy restricted path
        pass
    except Exception as exc:
        # weights_only refused the file. We must NOT retry unsafely. Retry with
        # the restricted unpickler, which is still safe, in case the refusal was
        # merely an allowlist miss on a legitimate tensor-rebuild helper.
        try:
            return _load_with_restricted_unpickler(torch, p, device)
        except UnsafeCheckpointError:
            raise
        except Exception as exc2:
            raise CheckpointFormatError(
                f"checkpoint rejected by the safe loader: {exc2}"
            ) from exc

    # 2) legacy torch: restricted unpickler
    return _load_with_restricted_unpickler(torch, p, device)


def _load_with_restricted_unpickler(torch, p: Path, device: str):  # type: ignore[no-untyped-def]
    try:
        return torch.load(
            str(p),
            map_location=device,
            pickle_module=restricted_pickle,
        )
    except UnsafeCheckpointError:
        raise
    except Exception as exc:
        raise CheckpointFormatError(f"cannot load checkpoint {p.name}: {exc}") from exc


def _load_safetensors(p: Path) -> dict[str, Any]:
    try:
        from safetensors.torch import load_file  # noqa: WPS433
    except Exception as exc:  # pragma: no cover
        raise CheckpointFormatError(
            "safetensors requested but the 'safetensors' package is not installed"
        ) from exc
    try:
        return dict(load_file(str(p)))
    except Exception as exc:
        raise CheckpointFormatError(f"cannot load safetensors {p.name}: {exc}") from exc


# --------------------------------------------------------------------------- #
# Checkpoint introspection
# --------------------------------------------------------------------------- #


@dataclass
class CheckpointInfo:
    """The declarative facts we can read out of a checkpoint without running it."""

    sample_rate: int
    f0: bool
    version: str
    n_speakers: int
    has_index: bool = False

    def as_dict(self) -> dict[str, Any]:
        return {
            "sampleRate": self.sample_rate,
            "f0": self.f0,
            "version": self.version,
            "nSpeakers": self.n_speakers,
        }


def extract_state_dict(checkpoint: dict[str, Any]) -> dict[str, Any]:
    """Return the inner ``state_dict`` from an RVC checkpoint dict.

    RVC checkpoints wrap the tensors under ``"weight"`` (webui) or ``"model"``.
    Returns the outer dict unchanged if neither key is present (some exports
    are already flat).
    """
    for key in ("weight", "model", "state_dict"):
        inner = checkpoint.get(key)
        if isinstance(inner, dict):
            return inner
    return checkpoint


def read_info(checkpoint: dict[str, Any]) -> CheckpointInfo:
    """Read declared sample-rate / f0 / version / speaker count.

    Every field is read defensively; a missing or malformed value falls back
    to a conservative default rather than raising.
    """
    from vomic_rvc.config import DEFAULT_MODEL_RATE

    sr = DEFAULT_MODEL_RATE
    raw_sr = checkpoint.get("sr") or checkpoint.get("sample_rate")
    cfg = checkpoint.get("config")
    if isinstance(raw_sr, str):
        s = raw_sr.strip().lower()
        sr_map = {"48k": 48000, "40k": 40000, "32k": 32000, "44k": 44100, "44.1k": 44100, "16k": 16000}
        if s in sr_map:
            sr = sr_map[s]
        else:
            try:
                sr = int(float(s.rstrip("hz ")))
            except (TypeError, ValueError):
                sr = DEFAULT_MODEL_RATE
    elif raw_sr is not None:
        try:
            sr = int(raw_sr)
        except (TypeError, ValueError):
            sr = DEFAULT_MODEL_RATE
    elif isinstance(cfg, (list, tuple)) and len(cfg) >= 18:
        try:
            sr = int(cfg[-1])
        except (TypeError, ValueError):
            sr = DEFAULT_MODEL_RATE

    version = str(checkpoint.get("version") or "").strip()
    state = extract_state_dict(checkpoint)
    if not version:
        emb = state.get("enc_p.emb_phone.weight")
        if hasattr(emb, "shape") and len(emb.shape) >= 2 and int(emb.shape[1]) == 768:
            version = "v2"
        else:
            version = "v1"

    f0_raw = checkpoint.get("f0")
    if f0_raw is None:
        f0 = "enc_p.emb_pitch.weight" in state
    else:
        f0 = int(f0_raw) == 1

    # speaker id map is stored as a JSON dict string in webui exports, or inferred from emb_g
    n_speakers = 1
    spk = checkpoint.get("speakers_id") or checkpoint.get("speakers")
    if isinstance(spk, dict):
        n_speakers = max(1, len(spk))
    elif isinstance(spk, str):
        try:
            import json

            parsed = json.loads(spk)
            if isinstance(parsed, dict):
                n_speakers = max(1, len(parsed))
        except Exception:
            pass
    emb_g = state.get("emb_g.weight")
    if hasattr(emb_g, "shape") and len(emb_g.shape) >= 1:
        n_speakers = max(n_speakers, int(emb_g.shape[0]))

    return CheckpointInfo(sample_rate=sr, f0=f0, version=version, n_speakers=n_speakers)


# --------------------------------------------------------------------------- #
# FAISS index
# --------------------------------------------------------------------------- #


def read_flat_index(path: str | Path):  # type: ignore[no-untyped-def]
    """Read the stored vectors of a FAISS ``IVF,Flat`` / ``Flat`` L2 index.

    RVC trains exactly these two index types, and both store the raw float32
    vectors. Reading them directly removes the need for the ``faiss`` package
    and lets the search run on the GPU. Returns an ``(n, dim)`` float32 array,
    or ``None`` when the file uses another index type.
    """
    import struct

    import numpy as np  # noqa: WPS433

    data = Path(path).read_bytes()

    def header(off: int):  # type: ignore[no-untyped-def]
        dim, total = struct.unpack_from("<iq", data, off)
        metric = struct.unpack_from("<i", data, off + 29)[0]
        return dim, total, off + 33 + (4 if metric > 1 else 0)

    def flat(off: int):  # type: ignore[no-untyped-def]
        if data[off : off + 4] not in (b"IxF2", b"IxFI"):
            return None
        dim, total, off = header(off + 4)
        count = struct.unpack_from("<Q", data, off)[0]
        off += 8
        vecs = np.frombuffer(data, "<f4", count, off).reshape(total, dim)
        return vecs, off + 4 * count

    try:
        if data[:4] != b"IwFl":
            res = flat(0)
            return None if res is None else res[0].copy()
        dim, total, off = header(4)
        off += 16  # nlist, nprobe
        quant = flat(off)
        if quant is None:
            return None
        off = quant[1]
        map_type = data[off]
        n_map = struct.unpack_from("<Q", data, off + 1)[0]
        off += 9 + 8 * n_map
        if map_type == 2:  # hashtable direct map: not produced by RVC
            return None
        if data[off : off + 4] != b"ilar":
            return None
        n_list, code_size = struct.unpack_from("<QQ", data, off + 4)
        kind = data[off + 20 : off + 24]
        n_sizes = struct.unpack_from("<Q", data, off + 24)[0]
        sizes = np.frombuffer(data, "<u8", n_sizes, off + 32).astype(np.int64)
        off += 32 + 8 * n_sizes
        if kind == b"sprs":  # (list, size) pairs for the non-empty lists
            sizes = sizes.reshape(-1, 2)[:, 1]
        elif kind != b"full":
            return None
        if code_size != 4 * dim:
            return None
        parts = []
        for size in sizes.tolist():
            parts.append(np.frombuffer(data, "<f4", size * dim, off).reshape(size, dim))
            off += size * (code_size + 8)
        vecs = np.concatenate(parts) if parts else np.zeros((0, dim), np.float32)
        return vecs if len(vecs) == total else None
    except (struct.error, ValueError, IndexError):
        return None


def load_index(path: str | Path):  # type: ignore[no-untyped-def]
    """Load the feature vectors of a retrieval ``.index`` file.

    Returns an ``(n, dim)`` float32 array. RVC's own index types are read
    directly; anything else goes through ``faiss`` when it is installed. The
    format is not a pickle, so it carries no code-execution risk.
    """
    p = Path(path)
    if not p.exists():
        raise CheckpointFormatError(f"index not found: {p}")
    vecs = read_flat_index(p)
    if vecs is not None and len(vecs):
        return vecs
    try:
        import faiss  # noqa: WPS433
    except Exception as exc:
        raise CheckpointFormatError(
            f"{p.name} is not an IVF-Flat/Flat index; reading other FAISS index "
            "types needs the 'faiss-cpu' package"
        ) from exc
    try:
        index = faiss.read_index(str(p))
        return index.reconstruct_n(0, index.ntotal)
    except Exception as exc:
        raise CheckpointFormatError(f"cannot read FAISS index {p.name}: {exc}") from exc
