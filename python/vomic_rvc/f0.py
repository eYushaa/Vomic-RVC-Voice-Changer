"""F0 (fundamental frequency) extraction for the RVC pipeline.

Supports the methods the Rust settings allow (``RvcSettings.f0_method``):
``rmvpe``, ``fcpe``, ``harvest`` and ``crepe``. Each backend is imported lazily so the
service still starts without any of them installed; selecting a method whose
dependency is missing raises a clear :class:`F0BackendError` instead of
returning fake contours.

Output convention
-----------------
Extractors return a 1-D ``numpy.float32`` array, one value per hop, in Hz.
Unvoiced frames are ``0.0``. The array is length ``ceil(n_samples / hop)``
which is what the RVC feature stack expects after interpolation.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Optional

from vomic_rvc.config import F0_HOP_MS, VALID_F0_METHODS

#: The package a method needs, if it is not part of Vomic.
PACKAGES = {"fcpe": "torchfcpe", "harvest": "pyworld", "crepe": "torchcrepe"}


def installed_methods() -> list[str]:
    """The methods that work here; any other one is replaced by RMVPE."""
    from importlib.util import find_spec

    return [m for m in VALID_F0_METHODS if m not in PACKAGES or find_spec(PACKAGES[m])]


class F0BackendError(RuntimeError):
    """Raised when the requested F0 backend is unavailable or fails."""


def _numpy():  # type: ignore[no-untyped-def]
    try:
        import numpy as np  # noqa: WPS433

        return np
    except Exception as exc:  # pragma: no cover
        raise F0BackendError("numpy is required for F0 extraction") from exc


@dataclass
class F0Config:
    """Per-method F0 parameters.

    ``hop_ms`` is the frame hop; ``f0_min``/``f0_max`` bound the search range.
    Defaults follow the RVC webui (50–1100 Hz, 10 ms hop).
    """

    method: str = "rmvpe"
    hop_ms: float = 10.0
    f0_min: float = 50.0
    f0_max: float = 1100.0
    device: str = "cpu"

    def hop_samples(self, sample_rate: int) -> int:
        return max(1, int(round(sample_rate * self.hop_ms / 1000.0)))


class F0Extractor:
    """Selects and runs one F0 backend, caching the loaded model."""

    def __init__(self, cfg: Optional[F0Config] = None) -> None:
        self.cfg = cfg or F0Config()
        if self.cfg.method not in VALID_F0_METHODS:
            raise F0BackendError(
                f"unknown f0 method '{self.cfg.method}' "
                f"(expected one of {', '.join(VALID_F0_METHODS)})"
            )
        self._model = None  # backend handle, populated by warmup()/extract()

    # -- lifecycle --------------------------------------------------------- #

    def warmup(self) -> None:
        """Pre-load the backend so the first convert is not slower.

        Safe to call repeatedly. Raises :class:`F0BackendError` when the
        backend's dependency is missing — the caller turns this into a clear
        protocol error.
        """
        method = self.cfg.method
        if method == "rmvpe":
            self._warmup_rmvpe()
        elif method == "fcpe":
            self._warmup_fcpe()
        elif method == "crepe":
            self._warmup_crepe()
        elif method == "harvest":
            self._warmup_harvest()

    # -- extraction -------------------------------------------------------- #

    def extract(self, audio, sample_rate: int):  # type: ignore[no-untyped-def]
        """Return an f0 contour (Hz) for ``audio`` (mono float array @ rate)."""
        method = self.cfg.method
        if method == "rmvpe":
            return self._extract_rmvpe(audio, sample_rate)
        if method == "fcpe":
            return self._extract_fcpe(audio)
        if method == "crepe":
            return self._extract_crepe(audio, sample_rate)
        if method == "harvest":
            return self._extract_harvest(audio, sample_rate)
        raise F0BackendError(f"unhandled f0 method '{method}'")

    # -- rmvpe ------------------------------------------------------------- #

    def _warmup_rmvpe(self) -> None:
        try:
            from vomic_rvc._vendor.rmvpe import RMVPE  # noqa: WPS433

            is_half = self.cfg.device == "cuda"
            self._model = RMVPE(is_half=is_half, device=self.cfg.device)
            return
        except Exception:
            pass
        try:
            from rmvpe import RMVPE  # noqa: WPS433

            self._model = RMVPE("rmvpe.pt", is_half=False, device=self.cfg.device)
        except Exception as exc:
            raise F0BackendError(
                f"rmvpe backend unavailable: {exc}"
            ) from exc

    def _extract_rmvpe(self, audio, sample_rate: int):  # type: ignore[no-untyped-def]
        np = _numpy()
        if self._model is None:
            self._warmup_rmvpe()
        try:
            # RMVPE operates on 16 kHz mono; the caller resamples before this.
            f0 = self._model.infer_from_audio(np.asarray(audio, dtype=np.float32),
                                              thred=0.03)
            return np.asarray(f0, dtype=np.float32)
        except Exception as exc:
            raise F0BackendError(f"rmvpe extraction failed: {exc}") from exc

    # -- fcpe -------------------------------------------------------------- #

    def _warmup_fcpe(self) -> None:
        try:
            from vomic_rvc._vendor.fcpe import FCPE  # noqa: WPS433

            self._model = FCPE(is_half=self.cfg.device == "cuda", device=self.cfg.device)
        except Exception as exc:
            raise F0BackendError(f"fcpe backend unavailable: {exc}") from exc

    def _extract_fcpe(self, audio):  # type: ignore[no-untyped-def]
        if self._model is None:
            self._warmup_fcpe()
        try:
            return self._model.infer_from_audio(audio)
        except Exception as exc:
            raise F0BackendError(f"fcpe extraction failed: {exc}") from exc

    # -- crepe ------------------------------------------------------------- #

    def _warmup_crepe(self) -> None:
        try:
            import torchcrepe  # noqa: F401,WPS433
        except Exception as exc:
            raise F0BackendError(
                "crepe backend requested but 'torchcrepe' is not installed "
                "(pip install torchcrepe, see python/requirements.txt)"
            ) from exc
        self._model = "torchcrepe"

    def _extract_crepe(self, audio, sample_rate: int):  # type: ignore[no-untyped-def]
        np = _numpy()
        try:
            import torch  # noqa: WPS433
            import torchcrepe  # noqa: WPS433
        except Exception as exc:
            raise F0BackendError(f"torchcrepe unavailable: {exc}") from exc

        audio_t = torch.from_numpy(np.asarray(audio, dtype=np.float32)).unsqueeze(0)
        hop = self.cfg.hop_samples(sample_rate)
        with torch.no_grad():
            f0, pd = torchcrepe.predict(
                audio_t,
                sample_rate,
                hop_length=hop,
                fmin=self.cfg.f0_min,
                fmax=self.cfg.f0_max,
                model="full",
                batch_size=512,
                device=self.cfg.device,
                return_periodicity=True,
            )
            # median-filter the periodicity, zero out unvoiced frames
            pd = torchcrepe.filter.median(pd, 3)
            f0 = torchcrepe.filter.mean(f0, 3)
            f0[pd < 0.1] = 0.0
        return f0.squeeze(0).cpu().numpy().astype(np.float32)

    # -- harvest ----------------------------------------------------------- #

    def _warmup_harvest(self) -> None:
        # pyworld is the real harvest. Without it RMVPE is the most accurate
        # tracker available; the NumPy YIN is only a last resort.
        try:
            import pyworld  # noqa: F401,WPS433

            self._model = "pyworld"
            return
        except Exception:
            pass
        try:
            self._warmup_rmvpe()
            return
        except F0BackendError:
            pass
        try:
            import parselmouth  # noqa: F401,WPS433

            self._model = "parselmouth"
            return
        except Exception:
            pass
        _numpy()
        self._model = "numpy_yin"

    def _extract_harvest(self, audio, sample_rate: int):  # type: ignore[no-untyped-def]
        np = _numpy()
        if self._model is None:
            self._warmup_harvest()
        if not isinstance(self._model, str):
            return self._extract_rmvpe(audio, sample_rate)
        x = np.asarray(audio, dtype=np.float64)
        frame_period = self.cfg.hop_ms

        if self._model == "pyworld":
            import pyworld  # noqa: WPS433

            f0, _t = pyworld.harvest(
                x, sample_rate, f0_floor=self.cfg.f0_min,
                f0_ceil=self.cfg.f0_max, frame_period=frame_period,
            )
            f0 = pyworld.stonemask(x, f0, _t, sample_rate)
            return f0.astype(np.float32)

        if self._model == "parselmouth":
            import parselmouth  # noqa: WPS433

            snd = parselmouth.Sound(x, sampling_frequency=sample_rate)
            pitch = snd.to_pitch_ac(
                time_step=frame_period / 1000.0,
                pitch_floor=self.cfg.f0_min,
                pitch_ceiling=self.cfg.f0_max,
            )
            times = pitch.xs()
            values = pitch.selected_array["frequency"]
            return np.interp(
                np.arange(0, len(x) / sample_rate, frame_period / 1000.0),
                np.asarray(times, dtype=np.float64),
                np.asarray(values, dtype=np.float64),
                left=0.0,
                right=0.0,
            ).astype(np.float32)

        return self._extract_yin(x, sample_rate)

    def _extract_yin(self, audio, sample_rate: int):  # type: ignore[no-untyped-def]
        np = _numpy()
        hop = max(1, int(round(sample_rate * self.cfg.hop_ms / 1000.0)))
        win = max(512, int(round(sample_rate * 0.04)))
        tau_min = max(2, int(sample_rate / max(self.cfg.f0_max, 1.0)))
        tau_max = max(tau_min + 2, int(sample_rate / max(self.cfg.f0_min, 1.0)))
        n_frames = max(1, (len(audio) + hop - 1) // hop)
        padded = np.pad(audio, (win // 2, win // 2 + hop))
        f0 = np.zeros(n_frames, dtype=np.float32)
        for idx in range(n_frames):
            s = idx * hop
            seg = padded[s : s + win]
            if len(seg) < tau_max + 2 or float(np.sqrt(np.mean(seg * seg))) < 0.008:
                continue
            seg = seg - np.mean(seg)
            # Autocorrelation / difference function up to tau_max via FFT
            nfft = 1 << (len(seg) * 2 - 1).bit_length()
            spec = np.fft.rfft(seg, n=nfft)
            acf = np.fft.irfft(spec * np.conj(spec), n=nfft)[: tau_max + 1]
            r0 = float(acf[0])
            if r0 <= 1e-10:
                continue
            cmndf = np.ones(tau_max + 1, dtype=np.float64)
            running = 0.0
            for tau in range(1, tau_max + 1):
                diff = max(0.0, 2.0 * (r0 - acf[tau]))
                running += diff
                if running > 1e-12:
                    cmndf[tau] = diff * tau / running
            search = cmndf[tau_min : tau_max + 1]
            best = int(np.argmin(search)) + tau_min
            if cmndf[best] < 0.25:
                f0[idx] = float(sample_rate / best)
        return f0


def hop_for(method: str) -> float:
    """Default frame hop (ms) for a method."""
    return F0_HOP_MS.get(method, 10.0)
