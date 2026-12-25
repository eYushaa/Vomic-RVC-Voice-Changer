"""float32 <-> the base64 wire encoding used by the RVC protocol.

The Rust client packs raw little-endian ``f32`` PCM samples into a base64
string (see ``build_convert`` / ``base64_decode`` in
``src-tauri/src/rvc/sidecar.rs``). This module is the exact inverse and is
deliberately numpy-free so it can be unit-tested on a bare interpreter.

Wire format (identical on both directions)
------------------------------------------
* samples are IEEE-754 ``float32``,
* little-endian byte order,
* concatenated with no header or separator,
* the whole byte blob base64-encoded (standard alphabet, ``=`` padding).

The Rust decoder is tolerant: it strips whitespace and ignores ``=`` padding
and any trailing partial group. This encoder always emits canonical padding,
which the Rust decoder accepts.
"""

from __future__ import annotations

import base64
import struct
from typing import Sequence

_F32 = struct.Struct("<f")


def encode_samples(samples: Sequence[float]) -> str:
    """Pack an iterable of floats into a base64 string.

    Non-finite values (NaN/inf) are passed through unchanged — the Rust side
    interprets the same IEEE-754 layout, so round-tripping is exact. Callers
    that care about clean audio should sanitise beforehand.
    """
    # ``array('f')`` would honour host endianness; struct with explicit "<f"
    # is endianness-independent and marshals one value at a time.
    buf = bytearray(len(samples) * 4)
    mv = memoryview(buf)
    for i, s in enumerate(samples):
        _F32.pack_into(mv, i * 4, float(s))
    return base64.b64encode(bytes(buf)).decode("ascii")


def decode_samples(data: str) -> "list[float]":
    """Decode a base64 string into a list of floats.

    Raises :class:`ValueError` if the payload is not valid base64 or its length
    is not a whole number of 4-byte samples.
    """
    try:
        raw = base64.b64decode(data, validate=True)
    except Exception as exc:  # binascii.Error and friends
        raise ValueError(f"invalid base64 audio payload: {exc}") from exc
    if len(raw) % 4 != 0:
        raise ValueError(
            f"audio payload length {len(raw)} is not a multiple of 4 bytes"
        )
    count = len(raw) // 4
    mv = memoryview(raw)
    return [_F32.unpack_from(mv, i * 4)[0] for i in range(count)]


def encode_to_ndarray(data: str):  # type: ignore[no-untyped-def]
    """Decode into a 1-D ``numpy.float32`` array (requires numpy).

    Kept separate from :func:`decode_samples` so the pure-Python helpers stay
    importable without numpy installed.
    """
    import numpy as np  # noqa: WPS433 (lazy by design)

    raw = base64.b64decode(data, validate=True)
    if len(raw) % 4 != 0:
        raise ValueError("audio payload length is not a multiple of 4 bytes")
    # The wire is little-endian regardless of host; force "<f4".
    return np.frombuffer(raw, dtype="<f4").astype(np.float32, copy=True)


def encode_from_ndarray(arr) -> str:  # type: ignore[no-untyped-def]
    """Encode a 1-D float array (numpy or sequence) to base64."""
    import numpy as np  # noqa: WPS433 (lazy by design)

    a = np.asarray(arr, dtype="<f4").reshape(-1)
    return base64.b64encode(a.tobytes()).decode("ascii")
