"""Compatibility re-export of :mod:`vomic_rvc.pb`.

The service imports progress helpers from ``vomic_rvc.progress`` in a couple
of call sites and ``vomic_rvc.pb`` in others. Both names resolve to the same
implementation; ``pb`` is the canonical module and this file exists so neither
import style surprises a reader.
"""

from __future__ import annotations

from vomic_rvc.pb import (  # noqa: F401
    PHASE_ERROR,
    PHASE_LOADING,
    PHASE_READY,
    PHASE_VERIFYING,
    PHASE_WARMING,
    ProgressReporter,
    ProgressSink,
)

__all__ = [
    "ProgressReporter",
    "ProgressSink",
    "PHASE_LOADING",
    "PHASE_WARMING",
    "PHASE_VERIFYING",
    "PHASE_READY",
    "PHASE_ERROR",
]
