"""Vendored RVC model definitions (synthesizer + HuBERT loader).

The real RVC inference network is defined in the upstream RVC webui
(``infer/lib/infer_pack/models.py`` and ``infer/lib/infer_pack/models_onnx.py``).
Those definitions are **not** copied here because that would be a large,
licence-sensitive payload to maintain. Instead, :mod:`vomic_rvc.infer` imports
them lazily at load time:

    from rvc_python.infer.lib.infer_pack.models import (
        SynthesizerTrnMs256NSFsid, SynthesizerTrnMs256NSFsid_nono,
    )

or from a locally vendored copy placed in this directory as
``synthesizer.py`` (exposing ``SynthesizerTrnMs256NSFsid``) and
``hubert.py`` (exposing ``load_hubert(device)``).

This package exists so that a deployment which *does* vendor those files can
drop them in under a stable import path without editing pipeline code. If the
modules are absent, :class:`vomic_rvc.infer.InferenceError` is raised with a
clear message — conversion is never silently skipped.

See docs/RVC_INTEGRATION.md → "Providing the synthesizer definition".
"""

from __future__ import annotations

__all__: list[str] = []
