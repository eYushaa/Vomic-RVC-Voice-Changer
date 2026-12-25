"""vomic_rvc — the Python RVC (Retrieval-based Voice Conversion) inference backend.

This package implements the *server* side of the Vomic RVC sidecar. It is
spawned by the Rust backend (``src-tauri/src/rvc/sidecar.rs``) and speaks
**newline-delimited JSON** over stdin/stdout. All human-readable logging goes
to **stderr** so the stdout stream stays a pure wire.

Nothing in this package is import-time heavy: ``torch``/``faiss`` are imported
lazily inside :mod:`vomic_rvc.model`, :mod:`vomic_rvc.f0` and
:mod:`vomic_rvc.infer`. That means the package imports cleanly (and the service
starts, answers ``ping`` and reports a *clear* error for ``load``/``convert``)
even on a machine with no ML stack installed — see the passthrough backend.

Modules
-------
``config``      Paths, sample rates, defaults, device/precision selection.
``audioframe``  float32 <-> the base64 wire encoding used on the protocol.
``pb``          Progress-bar reporting helpers (protocol ``progress`` frames).
``progress``    Thin re-export of :mod:`vomic_rvc.pb`.
``model``       Safe (non-executing) ``.pth`` + ``.index`` loading.
``f0``          F0 extraction: rmvpe / fcpe / harvest / crepe.
``infer``       The full RVC convert pipeline.
``passthrough`` Dependency-free backend used when torch is unavailable.
``pipeline``    Backend selection + the high-level load/convert facade.
"""

from __future__ import annotations

__all__ = ["__version__"]

#: Package version. Kept in lock-step with the app's 0.x line.
__version__ = "0.1.0"
