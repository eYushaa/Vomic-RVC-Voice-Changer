"""Backend selection + the high-level load/convert façade.

:class:`RvcPipeline` is the single object the service talks to. It decides —
once, at ``load`` time — whether a *real* RVC conversion is possible in this
environment:

* **real** — torch (and faiss, when an index is supplied) import cleanly. The
  pipeline drives :class:`vomic_rvc.infer.RvcInferencer`.
* **passthrough** — the ML stack is absent (or ``--mock`` was passed). The
  pipeline drives :class:`vomic_rvc.passthrough.PassthroughBackend`, which
  returns audio unchanged. This is explicitly labelled and never pretends to
  convert.

Either way the *protocol* is identical, and a genuinely missing model file is
reported as a clean ``error`` frame — never faked.
"""

from __future__ import annotations

import gc
import sys
from dataclasses import dataclass, field
from pathlib import Path
from typing import Optional

from vomic_rvc.config import (
    ConvertParams,
    ServiceConfig,
    resolve_device,
)
from vomic_rvc.pb import (
    PHASE_LOADING,
    PHASE_VERIFYING,
    PHASE_WARMING,
    ProgressReporter,
)
from vomic_rvc.passthrough import PASSTHROUGH_LABEL, PassthroughBackend


class PipelineError(RuntimeError):
    """A load/convert failure the service turns into an ``error`` frame."""


@dataclass
class BackendStatus:
    """Machine-readable description of the active backend."""

    mode: str  # "real" | "passthrough"
    reason: str
    real_available: bool
    torch: bool
    faiss: bool
    cuda: bool = False
    gpu_name: Optional[str] = None

    def as_dict(self) -> dict:
        return {
            "mode": self.mode,
            "reason": self.reason,
            "realAvailable": self.real_available,
            "torch": self.torch,
            "faiss": self.faiss,
            "cuda": self.cuda,
            "gpuName": self.gpu_name,
        }


@dataclass
class RvcPipeline:
    """Owns the active backend and resolves requests against it."""

    config: ServiceConfig = field(default_factory=ServiceConfig)
    _mode: str = "unloaded"
    _reason: str = ""
    _inferencer: object = None  # vomic_rvc.infer.RvcInferencer
    _passthrough: Optional[PassthroughBackend] = None
    _torch: bool = False
    _faiss: bool = False
    _cuda: bool = False
    _gpu_name: Optional[str] = None
    _f0_cache: dict = field(default_factory=dict)

    # -- capability probe -------------------------------------------------- #

    def probe(self) -> None:
        """Detect which backend is available. Idempotent."""
        from vomic_rvc import model as model_mod

        self._torch = model_mod.torch_available()
        self._faiss = model_mod.faiss_available()
        self._cuda = False
        self._gpu_name = None
        if self._torch:
            try:
                import torch  # noqa: WPS433

                self._cuda = bool(torch.cuda.is_available())
                if self._cuda:
                    self._gpu_name = str(torch.cuda.get_device_name(0))
            except Exception:
                pass

        if self.config.force_passthrough:
            self._mode = "passthrough"
            self._reason = "forced by --mock/--passthrough"
        elif self._torch:
            self._mode = "real"
            self._reason = "torch available"
        else:
            self._mode = "passthrough"
            self._reason = (
                "PyTorch is not installed in this environment, so no voice "
                "can be loaded. Install python/requirements.txt to enable RVC."
            )

    def status(self) -> BackendStatus:
        if self._mode == "unloaded":
            self.probe()
        return BackendStatus(
            mode=self._mode,
            reason=self._reason,
            real_available=self._torch,
            torch=self._torch,
            faiss=self._faiss,
            cuda=self._cuda,
            gpu_name=self._gpu_name,
        )

    @property
    def is_real(self) -> bool:
        return self._mode == "real"

    # -- load -------------------------------------------------------------- #

    def load(
        self,
        model_path: str,
        index_path: Optional[str],
        device: str,
        precision: str,
        progress: ProgressReporter,
        live: Optional[ConvertParams] = None,
    ) -> None:
        """Load (or stage) a model and prepare it for chunks as in ``live``.

        A missing model file is always a hard error, in *both* backends — the
        passthrough path still validates the request so integration testing
        sees the same error the real path would raise.
        """
        if self._mode == "unloaded":
            self.probe()

        # --- validate the request path (both backends) -------------------
        model = Path(model_path) if model_path else None
        progress.report(0.05, PHASE_VERIFYING, f"checking {model_path!r}")
        if not model_path:
            raise PipelineError("load request is missing 'modelPath'")
        if not model.exists():
            raise PipelineError(f"model not found: {model_path}")
        if index_path and not Path(index_path).exists():
            raise PipelineError(f"index not found: {index_path}")

        resolved_device = resolve_device(device)
        progress.report(
            0.15,
            PHASE_LOADING,
            f"device={resolved_device} precision={precision}",
        )

        if not self.is_real and not self.config.force_passthrough:
            # Never pass a voice off as converted when it is not.
            raise PipelineError("AI Voice needs its one-time set-up: PyTorch is not installed")
        if not self.is_real:
            # Passthrough: record intent, emit a prominent label.
            self._passthrough = PassthroughBackend(strict=True)
            self._passthrough.load(model_path, index_path, progress)
            progress.report(1.0, PHASE_WARMING, PASSTHROUGH_LABEL)
            return

        # --- real path ----------------------------------------------------
        from vomic_rvc import model as model_mod
        from vomic_rvc.f0 import F0Config, F0Extractor
        from vomic_rvc.infer import RvcInferencer

        try:
            progress.report(0.25, PHASE_LOADING, "reading checkpoint (safe loader)")
            checkpoint = model_mod.load_checkpoint(model_path, device=resolved_device)
        except model_mod.UnsafeCheckpointError as exc:
            raise PipelineError(f"refused unsafe checkpoint: {exc}") from exc
        except model_mod.CheckpointFormatError as exc:
            raise PipelineError(str(exc)) from exc

        inferencer = RvcInferencer(device=resolved_device, precision=precision)
        try:
            progress.report(0.45, PHASE_LOADING, "constructing synthesizer + ContentVec")
            inferencer.load(checkpoint, index_path, progress=progress)
        except Exception as exc:
            raise PipelineError(str(exc)) from exc

        progress.report(0.9, PHASE_WARMING, "warming inference graph")
        method = live.f0_method if live else "rmvpe"
        inferencer.set_f0(self._f0_extractor(method, resolved_device))
        inferencer.warmup(live)
        self._inferencer = inferencer
        # A full garbage collection walks every object PyTorch and the model
        # brought along, which takes longer than a live chunk lasts. They stay
        # until the next model, so exclude them from now on.
        gc.unfreeze()
        gc.collect()
        gc.freeze()
        progress.report(1.0, PHASE_WARMING, "model ready")

    # -- convert ----------------------------------------------------------- #

    def convert(self, samples, sample_rate: int, params: ConvertParams):  # type: ignore[no-untyped-def]
        """Return ``(out_samples, latency_ms, out_rate)``.

        Latency is measured, never synthesised. Reuses cached F0 extractors so
        real-time chunks never reload weights from disk.
        """
        if self._mode == "unloaded":
            self.probe()

        if not self.is_real:
            if self._passthrough is None:
                # allow convert-without-load to fail clearly
                raise PipelineError("no model loaded; send a 'load' request first")
            return self._passthrough.convert(samples[params.corrected :], sample_rate, params)

        if self._inferencer is None:
            raise PipelineError("no model loaded; send a 'load' request first")

        self._inferencer.set_f0(
            self._f0_extractor(params.f0_method, resolve_device(params.device))
        )

        try:
            return self._inferencer.convert(samples, sample_rate, params)
        except Exception as exc:
            raise PipelineError(f"inference failed: {exc}") from exc

    def convert_file(self, samples, sample_rate: int, params: ConvertParams):  # type: ignore[no-untyped-def]
        """Convert a whole recording at best quality (no streaming state)."""
        if self._inferencer is None:
            raise PipelineError("no model loaded; send a 'load' request first")
        self._inferencer.set_f0(
            self._f0_extractor(params.f0_method, resolve_device(params.device))
        )
        return self._inferencer.convert_offline(samples, sample_rate, params)

    # -- f0 ---------------------------------------------------------------- #

    def _f0_extractor(self, method: str, device: str):  # type: ignore[no-untyped-def]
        """Cached F0 extractor for ``(method, device)``.

        A method whose package is missing falls back to another tracker: with a
        hard error every live chunk would fail and the voice would go silent.
        """
        from vomic_rvc.f0 import F0Config, F0Extractor

        errors = []
        for candidate in dict.fromkeys((method, "rmvpe", "harvest")):
            f0 = self._f0_cache.get((candidate, device))
            if f0 is None:
                f0 = F0Extractor(F0Config(method=candidate, device=device))
                try:
                    f0.warmup()
                except Exception as exc:
                    errors.append(f"{candidate}: {exc}")
                    continue
                self._f0_cache[(candidate, device)] = f0
            if candidate != method:
                print(
                    f"[vomic_rvc] f0 backend '{method}' unavailable, using '{candidate}'",
                    file=sys.stderr,
                )
                self._f0_cache[(method, device)] = f0
            return f0
        raise PipelineError("no f0 backend available: " + "; ".join(errors))

    def warm_default_f0(self) -> None:
        """Pre-load RMVPE on the device ``auto`` resolves to."""
        self._f0_extractor("rmvpe", resolve_device("auto"))

    # -- unload ------------------------------------------------------------ #

    def unload(self) -> None:
        if self._inferencer is not None:
            try:
                self._inferencer.unload()
            except Exception:
                pass
        self._inferencer = None
        if self._passthrough is not None:
            self._passthrough.unload()
        self._passthrough = None
