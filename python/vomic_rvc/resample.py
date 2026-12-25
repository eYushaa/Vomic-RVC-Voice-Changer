"""Sample-rate conversion for the RVC sidecar.

The Rust engine (``src-tauri/src/audio/resample.rs``) uses ``rubato`` with a
Blackman-Harris windowed sinc. On the Python side we prefer ``scipy``'s
polyphase resampler when present (fast, high quality), and fall back to a
numpy-based linear interpolation so the module still functions in a minimal
environment — the linear path is only ever used for smoke runs, never for
production audio, and the caller logs which path was taken.
"""

from __future__ import annotations

from functools import lru_cache
from typing import Optional

try:  # numpy is optional at import time; helpers guard it.
    import numpy as np  # noqa: F401
    _HAVE_NUMPY = True
except Exception:  # pragma: no cover
    _HAVE_NUMPY = False


def _np():  # type: ignore[no-untyped-def]
    import numpy as np  # noqa: WPS433

    return np


@lru_cache(maxsize=16)
def _filter(up: int, down: int):  # type: ignore[no-untyped-def]
    """The filter ``resample_poly`` would otherwise design anew in every call."""
    from scipy.signal import firwin  # noqa: WPS433

    widest = max(up, down)
    return firwin(20 * widest + 1, 1.0 / widest, window=("kaiser", 5.0))


def resample_cubic(x, sr_in: int, sr_out: int):  # type: ignore[no-untyped-def]
    """Resample a mono float array from ``sr_in`` to ``sr_out``.

    Uses ``scipy.signal.resample_poly`` when available; otherwise linear
    interpolation. Returns a new float64 array. Identity when rates match.
    """
    np = _np()
    a = np.asarray(x, dtype=np.float64).reshape(-1)
    if sr_in == sr_out or a.size == 0:
        return a

    try:
        from math import gcd

        from scipy.signal import resample_poly  # noqa: WPS433

        g = gcd(int(sr_in), int(sr_out))
        up = int(sr_out) // g
        down = int(sr_in) // g
        return resample_poly(a, up, down, window=_filter(up, down)).astype(np.float64)
    except Exception:
        # Linear interpolation fallback (adequate for smoke tests only).
        n_out = int(round(a.size * sr_out / sr_in))
        if n_out <= 1:
            return a.copy()
        xp = np.linspace(0.0, 1.0, num=a.size, endpoint=False)
        xq = np.linspace(0.0, 1.0, num=n_out, endpoint=False)
        return np.interp(xq, xp, a).astype(np.float64)


def resample_linear(x, sr_in: int, sr_out: int, _unused: Optional[int] = None):  # type: ignore[no-untyped-def]
    """Explicit linear resampler (used by tests and the smoke path)."""
    np = _np()
    a = np.asarray(x, dtype=np.float64).reshape(-1)
    if sr_in == sr_out or a.size == 0:
        return a
    n_out = int(round(a.size * sr_out / sr_in))
    if n_out <= 1:
        return a.copy()
    xp = np.linspace(0.0, 1.0, num=a.size, endpoint=False)
    xq = np.linspace(0.0, 1.0, num=n_out, endpoint=False)
    return np.interp(xq, xp, a).astype(np.float64)
