"""Progress-reporting helpers for the Vomic RVC sidecar.

Emits the ``progress`` response frames described in
``src-tauri/src/rvc/sidecar.rs``::

    { "type": "progress", "id": "req-1", "progress": 0.5,
      "phase": "loading", "message": "..." }

The Rust ``RvcResponse::Progress`` variant has an optional ``message``
(``#[serde(default)]``), so it is always safe to include or omit.

:class:`ProgressReporter` is a tiny callback wrapper. The service thread owns
one and passes bound methods into the pipeline; there is no global mutable
state, which keeps the service testable and re-entrant.
"""

from __future__ import annotations

from typing import Callable, Optional

#: Phase strings understood by the Rust ``phase_from_str`` mapping in
#: ``src-tauri/src/commands/rvc.rs``.
PHASE_LOADING = "loading"
PHASE_WARMING = "warming"
PHASE_VERIFYING = "verifying"
PHASE_READY = "ready"
PHASE_ERROR = "error"

ProgressSink = Callable[[float, str, Optional[str]], None]


class ProgressReporter:
    """Fan a (progress, phase, message) tuple out to a sink.

    Parameters
    ----------
    request_id:
        Echoed back on every frame so the client can correlate it. The Rust
        client sends ``"load"`` as the id for load requests, but we accept any
        string.
    sink:
        Callable invoked as ``sink(progress, phase, message)``. If omitted the
        reporter is inert (useful in tests / headless runs).
    """

    def __init__(self, request_id: str, sink: Optional[ProgressSink] = None) -> None:
        self.request_id = request_id
        self._sink = sink
        self._last = -1.0

    def report(self, progress: float, phase: str, message: Optional[str] = None) -> None:
        """Emit a progress frame, clamping ``progress`` to ``0.0..1.0``."""
        p = max(0.0, min(1.0, float(progress)))
        # Suppress duplicate/backwards frames to keep the wire tidy.
        if p <= self._last and message is None:
            return
        self._last = p
        if self._sink is not None:
            self._sink(p, phase, message)

    def step(self, done: int, total: int, phase: str, message: Optional[str] = None) -> None:
        """Convenience: report ``done/total`` as a fraction."""
        total = max(1, int(total))
        self.report(int(done) / total, phase, message)

    # -- named phases ------------------------------------------------------ #

    def loading(self, message: Optional[str] = None, progress: float = 0.1) -> None:
        self.report(progress, PHASE_LOADING, message)

    def warming(self, message: Optional[str] = None, progress: float = 0.8) -> None:
        self.report(progress, PHASE_WARMING, message)

    def verifying(self, message: Optional[str] = None, progress: float = 0.5) -> None:
        self.report(progress, PHASE_VERIFYING, message)
