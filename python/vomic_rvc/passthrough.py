"""Dependency-free passthrough backend.

This is the fallback the service uses when torch/faiss are not installed. It
exists so the *protocol* (``ping``/``load``/``convert``/``unload``) can be
exercised end-to-end — and unit-tested — without an ML stack.

.. warning::

   Passthrough is **not** voice conversion. ``convert`` returns the input
   samples unchanged (only re-encoded on the wire). It is explicitly labelled
   as a passthrough in its ``load`` progress messages and *never* fabricates
   AI output. The Rust client surfaces this as a non-conversion backend so a
   user is never misled into thinking their voice was transformed.

When a real conversion is required the service refuses (via
:class:`RealBackendUnavailable`) rather than silently passing audio through.
"""

from __future__ import annotations

import time
from dataclasses import dataclass
from typing import Optional

from vomic_rvc.config import ConvertParams
from vomic_rvc.pb import PHASE_LOADING, PHASE_WARMING, ProgressReporter


class RealBackendUnavailable(RuntimeError):
    """Raised when a request needs the real ML backend but it is not present."""


#: Marker included in progress/ready messages so the client can tell the user
#: this is a smoke-test backend, not a conversion engine.
PASSTHROUGH_LABEL = "passthrough (no audio conversion)"


@dataclass
class PassthroughBackend:
    """A backend that echoes audio unchanged.

    Attributes
    ----------
    strict:
        When true (the default), :meth:`convert` still passes audio through but
        :meth:`require_real` raises. Callers that must not silently fake
        conversion use ``require_real`` to gate real requests.
    """

    strict: bool = True
    _loaded: bool = False
    _model_path: Optional[str] = None

    @property
    def name(self) -> str:
        return PASSTHROUGH_LABEL

    def load(
        self,
        model_path: str,
        index_path: Optional[str],
        progress: ProgressReporter,
    ) -> None:
        """Record the requested model and report a clear passthrough status."""
        progress.report(0.1, PHASE_LOADING, f"passthrough backend: model {model_path!r} not executed")
        progress.report(
            0.9,
            PHASE_WARMING,
            "passthrough backend active — audio is NOT converted",
        )
        self._model_path = model_path
        self._loaded = True

    def unload(self) -> None:
        self._loaded = False
        self._model_path = None

    def require_real(self) -> None:
        """Raise when a real conversion was requested but unavailable."""
        if self.strict:
            raise RealBackendUnavailable(
                "real RVC conversion is unavailable: the ML stack (torch/faiss) "
                "is not installed in this environment. Install the requirements "
                "in python/requirements.txt (see docs/RVC_INTEGRATION.md)."
            )

    def convert(self, samples, sample_rate: int, params: ConvertParams):  # type: ignore[no-untyped-def]
        """Return ``samples`` unchanged. Recorded latency is the real elapsed time."""
        t0 = time.perf_counter()
        # No processing: hand back a copy so callers cannot mutate our input.
        try:
            out = samples.copy()  # numpy arrays
        except AttributeError:
            out = list(samples)
        latency_ms = (time.perf_counter() - t0) * 1000.0
        return out, latency_ms, sample_rate
