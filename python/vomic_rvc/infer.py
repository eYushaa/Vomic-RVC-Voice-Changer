"""The RVC convert pipeline.

Data flow, matching the reference RVC inference graph:

    context + chunk, resampled to 16 kHz
        -> f0 (rmvpe/harvest/crepe), median filtered by filterRadius, transposed
        -> HuBERT/ContentVec features (hop 320)
        -> retrieval: nearest training features blended by indexRate, less on
           unvoiced frames (protect)
        -> net_g (synthesizer); for live chunks only the tail is vocoded
        -> resample to the request rate
        -> loudness contour of the input (rmsMixRate), mute on silence
        -> live only: SOLA alignment + crossfade with the previous chunk

Only :func:`median_filter_radius` and :func:`rms_envelope_mix` are pure-Python
and unit-tested without numpy; the rest require the ML stack and import it
lazily. When the ML stack is absent the service falls back to the passthrough
backend (see :mod:`vomic_rvc.pipeline`) rather than calling this module.
"""

from __future__ import annotations

from dataclasses import dataclass
from functools import lru_cache
from typing import Optional

from vomic_rvc import awake
from vomic_rvc.config import (
    CONTENT_ENCODER_RATE,
    CONTENT_HOP,
    ConvertParams,
)


# --------------------------------------------------------------------------- #
# Pure-Python helpers (unit-tested, dependency-free)
# --------------------------------------------------------------------------- #


def median_filter_radius(values: list[float], radius: int) -> list[float]:
    """Median-filter ``values`` 1-D with a symmetric window of half-width
    ``radius`` (window = ``2*radius + 1``).

    ``radius <= 0`` is the identity. Edges use a shrinking window (no padding),
    which matches the RVC webui behaviour where the f0 contour is filtered
    without extending voicing into silence.

    This is the pure-Python reference used to unit-test the F0 contour
    smoothing step; the numpy path calls :func:`scipy.signal.medfilt` for
    speed when the ML stack is present.
    """
    n = len(values)
    if radius <= 0 or n == 0:
        return list(values)
    out: list[float] = []
    for i in range(n):
        lo = max(0, i - radius)
        hi = min(n, i + radius + 1)
        window = sorted(values[lo:hi])
        m = len(window)
        if m % 2 == 1:
            out.append(window[m // 2])
        else:
            # even window → average of the two central order statistics
            out.append((window[m // 2 - 1] + window[m // 2]) / 2.0)
    return out


def rms_envelope_mix(
    source: list[float],
    converted: list[float],
    rms_mix_rate: float,
) -> list[float]:
    """Blend the converted signal toward the source's RMS envelope.

    ``rms_mix_rate == 1.0`` keeps the converted signal's own dynamics; ``0.0``
    fully imposes the source envelope (the RVC convention: 0 = use input
    loudness, 1 = use model loudness). Implemented on a short-window RMS so the
    result is smooth rather than sample-by-sample.

    Pure-Python reference used by the unit tests; the ML path uses the numpy
    formulation in :func:`_match_dynamics`.
    """
    n = min(len(source), len(converted))
    if n == 0:
        return list(converted)
    # if lengths differ, keep the tail of the longer buffer untouched
    tail = converted[n:]
    rate = max(0.0, min(1.0, rms_mix_rate))
    window = 64
    out: list[float] = []
    src_sq = 0.0
    conv_sq = 0.0
    # simple moving-window RMS accumulators
    src_buf: list[float] = []
    conv_buf: list[float] = []
    for i in range(n):
        s = source[i]
        c = converted[i]
        src_buf.append(s)
        conv_buf.append(c)
        src_sq += s * s
        conv_sq += c * c
        if len(src_buf) > window:
            old_s = src_buf.pop(0)
            old_c = conv_buf.pop(0)
            src_sq -= old_s * old_s
            conv_sq -= old_c * old_c
        src_rms = (src_sq / len(src_buf)) ** 0.5 if src_buf else 0.0
        conv_rms = (conv_sq / len(conv_buf)) ** 0.5 if conv_buf else 0.0
        # gain that maps the converted envelope onto the source envelope,
        # interpolated by the mix rate (rate=1 → gain neutral)
        if conv_rms > 1e-8:
            gain_src = src_rms / conv_rms
        else:
            gain_src = 1.0
        gain = (1.0 - rate) * gain_src + rate * 1.0
        out.append(c * gain)
    return out + tail


# --------------------------------------------------------------------------- #
# Full pipeline
# --------------------------------------------------------------------------- #


#: Recorded networks kept: every chunk length in use needs its own.
MAX_LIVE_NETS = 8
#: Pitch frames measured per chunk (10 ms each); older ones are remembered.
F0_CONTEXT_FRAMES = 32


def live_sizes(chunk_ms: float) -> tuple:
    """Chunk lengths the app sends, in units of ``chunkMs`` (longer ones while
    it catches up). Mirrors ``GROWTH`` in ``src-tauri/src/audio/rvc_stream.rs``."""
    return (1, 2, 4, 8, 16) if chunk_ms <= 20.0 else (1, 2, 4, 8)


class InferenceError(RuntimeError):
    """Raised when the RVC pipeline cannot run (missing pieces / bad shapes)."""


@dataclass
class _Models:
    net_g: object = None
    hubert: object = None
    #: The content encoder for live chunks; ``None``: the same one.
    live_hubert: object = None
    #: Corrects the newest pitch frames of live chunks; ``None``: nothing does.
    pitch_ahead: object = None
    index: object = None
    sample_rate: int = 40_000
    is_half: bool = False
    device: str = "cpu"
    phone_dim: int = 768
    use_f0: bool = True


class RvcInferencer:
    """Owns the loaded synthesizer/encoder/index and runs conversions."""

    def __init__(self, device: str = "cpu", precision: str = "fp32") -> None:
        self.device = device
        self.precision = precision
        self.is_half = precision == "fp16" and device == "cuda"
        self._models = _Models(device=device)
        self._f0 = None  # vomic_rvc.f0.F0Extractor, set on load
        self._stream = None  # _Stream: context carried between live chunks
        self._live: dict = {}  # recorded networks by size, see _live_net
        self._live_pool = None
        self._live_state = None  # vomic_rvc.live.StreamState
        self._awake = None  # vomic_rvc.awake.KeepAwake

    # -- lifecycle --------------------------------------------------------- #

    def load(
        self,
        checkpoint: dict,
        index_path: Optional[str],
        progress=None,  # type: ignore[no-untyped-def]
    ) -> None:
        """Build ``net_g`` + ContentVec from a checkpoint and load optional FAISS index.

        Heavy; runs on the service thread (off any audio path). Raises
        :class:`InferenceError` with a clear message on any missing dependency.
        """
        try:
            import torch  # noqa: WPS433
        except Exception as exc:  # pragma: no cover
            raise InferenceError(
                "torch is required for RVC conversion (see python/requirements.txt)"
            ) from exc

        from vomic_rvc import model as model_mod
        from vomic_rvc.live import FeatureIndex

        state = model_mod.extract_state_dict(checkpoint)
        info = model_mod.read_info(checkpoint)
        self._models.sample_rate = info.sample_rate

        emb_phone = state.get("enc_p.emb_phone.weight")
        if hasattr(emb_phone, "shape") and len(emb_phone.shape) >= 2:
            phone_dim = int(emb_phone.shape[1])
        else:
            phone_dim = 768 if "v2" in info.version.lower() else 256
        use_f0 = info.f0
        self._models.phone_dim = phone_dim
        self._models.use_f0 = use_f0

        # --- synthesizer --------------------------------------------------
        try:
            from vomic_rvc._vendor.synthesizer import (
                SynthesizerTrnMs256NSFsid,
                SynthesizerTrnMs256NSFsid_nono,
                SynthesizerTrnMs768NSFsid,
                SynthesizerTrnMs768NSFsid_nono,
            )

            if use_f0 and phone_dim == 768:
                synth_cls = SynthesizerTrnMs768NSFsid
            elif use_f0:
                synth_cls = SynthesizerTrnMs256NSFsid
            elif phone_dim == 768:
                synth_cls = SynthesizerTrnMs768NSFsid_nono
            else:
                synth_cls = SynthesizerTrnMs256NSFsid_nono

            cfg = checkpoint.get("config")
            if isinstance(cfg, (list, tuple)) and len(cfg) >= 17:
                cfg_list = list(cfg)
                if len(cfg_list) == 17:
                    cfg_list.append(info.sample_rate)
                net_g = synth_cls(*cfg_list, is_half=self.is_half)
            else:
                default_ups = [12, 10, 2, 2] if info.sample_rate == 48000 else [10, 10, 2, 2]
                default_uk = [24, 20, 4, 4] if info.sample_rate == 48000 else [16, 16, 4, 4]
                net_g = synth_cls(
                    1025, 32, 192, 192, 768, 2, 6, 3, 0, "1",
                    [3, 7, 11], [[1, 3, 5], [1, 3, 5], [1, 3, 5]],
                    default_ups, 512, default_uk, info.n_speakers, 256, info.sample_rate,
                    is_half=self.is_half,
                )
        except Exception as exc:
            raise InferenceError(
                "could not construct the RVC synthesizer: "
                f"{exc}. A full RVC install (inference weights + synthesizer "
                "definition) is required for real conversion."
            ) from exc

        try:
            try:
                net_g.load_state_dict(state, strict=True)
            except RuntimeError:
                net_g.load_state_dict(state, strict=False)
            net_g.remove_weight_norm()
            net_g = net_g.to(self.device).eval()
            if self.is_half:
                net_g = net_g.half()
            if self.device == "cuda":
                from vomic_rvc._vendor.fast import accelerate_synthesizer

                accelerate_synthesizer(net_g)
        except Exception as exc:
            raise InferenceError(f"could not load synthesizer weights: {exc}") from exc
        self._models.net_g = net_g

        # --- content encoder (HuBERT / ContentVec) ------------------------
        try:
            from vomic_rvc._vendor.hubert import LIVE_CHANGES, load_hubert, load_live_hubert

            cb = None
            if progress is not None:
                def cb(frac: float, msg: str) -> None:
                    progress.report(0.55 + frac * 0.25, "downloading", msg)

            self._models.hubert = load_hubert(
                self.device, is_half=self.is_half, progress=cb
            )
            self._models.live_hubert = load_live_hubert(self._models.hubert)
            if phone_dim == 768:  # it listens to the features of v2 models
                from vomic_rvc._vendor.foresight import load_pitch_ahead

                self._models.pitch_ahead = load_pitch_ahead(self.device, LIVE_CHANGES)
        except Exception as exc:
            raise InferenceError(
                f"could not load the HuBERT/ContentVec encoder: {exc}"
            ) from exc

        # --- retrieval index (optional: a bad index must not block the voice)
        if index_path:
            try:
                vecs = model_mod.load_index(index_path)
                if vecs.shape[1] != phone_dim:
                    raise InferenceError(
                        f"index has {vecs.shape[1]}-dim features, model needs {phone_dim}"
                    )
                self._models.index = FeatureIndex(torch.from_numpy(vecs).to(self.device))
            except Exception as exc:
                if progress is not None:
                    progress.report(0.85, "loading", f"index ignored: {exc}")

        self._models.is_half = self.is_half
        self._stream = None

    def warmup(self, params: Optional[ConvertParams] = None) -> None:
        """Prepare the networks for every chunk length the app sends.

        Without this the first live chunks would be late by up to seconds.
        """
        import numpy as np  # noqa: WPS433

        params = params or ConvertParams(device=self.device)
        frames = max(1, round(params.chunk_ms / 10.0))
        try:
            for size in live_sizes(params.chunk_ms) if self.device == "cuda" else (1,):
                t = np.arange(frames * size * 480, dtype=np.float32) / 48_000.0
                tone = 0.1 * np.sign(np.sin(2 * np.pi * 140.0 * t)).astype(np.float32)
                for _ in range(2):
                    self.convert(tone, 48_000, params)
        except Exception:
            pass  # a real problem surfaces, with its message, on the first chunk
        self._stream = None
        if self._awake is None:
            self._awake = awake.for_card(self.device)

    def set_f0(self, extractor) -> None:  # type: ignore[no-untyped-def]
        self._f0 = extractor

    def unload(self) -> None:
        if self._awake is not None:
            self._awake.close()
            self._awake = None
        self._live = {}
        self._live_pool = self._live_state = None
        self._models = _Models(device=self.device)
        self._f0 = None
        self._stream = None
        try:
            import torch  # noqa: WPS433

            if self.device == "cuda" and torch.cuda.is_available():
                torch.cuda.empty_cache()
        except Exception:
            pass

    # -- conversion -------------------------------------------------------- #

    def convert(self, samples, sample_rate: int, params: ConvertParams):  # type: ignore[no-untyped-def]
        """Convert one live chunk. Returns ``(out_samples, latency_ms, out_rate)``.

        The output has exactly as many samples as the input (not counting its
        first ``corrected`` ones, which improve on earlier input), at the *request*
        rate, and consecutive outputs join seamlessly: every chunk is inferred
        with past context, and its start is aligned (SOLA) and crossfaded with
        the overlap kept from the previous chunk. The caller must therefore
        concatenate chunks as they are.

        The voice is delayed by ``crossfadeMs`` (+ 2 ms). Only the first 20 ms
        of that (8 ms for chunks up to 20 ms) are crossfaded; the rest is
        look-ahead that is never played. The newest audio converts badly,
        because the networks cannot hear how the sound goes on.
        """
        import time

        import numpy as np  # noqa: WPS433

        from vomic_rvc import resample as rs

        self._require_model()
        t0 = time.perf_counter()
        sr = int(sample_rate)
        audio = np.asarray(samples, dtype=np.float32).reshape(-1)
        if self._awake is not None:
            self._awake.rest()
        better, audio = audio[: params.corrected], audio[params.corrected :]
        n = len(audio)
        if n == 0:
            return np.zeros(0, dtype=np.float32), 0.0, sr

        held = max(int(sr * params.crossfade_ms / 1000.0), sr // 200)
        # Short chunks fade faster: a 20 ms fade over 10 ms chunks would mix
        # three syntheses at every moment and dull the voice.
        fade = min(held, sr // 125 if params.chunk_ms <= 20.0 else sr // 50)
        ahead = held - fade
        # Chunks share noise and pitch phase, so they are nearly aligned already.
        search = sr // 500
        beside = sr // 200  # what the bands of a fade are told apart with
        need = n + search + held

        # Window length in 20 ms feature frames. It is the same for every chunk,
        # so CUDA kernels are not re-tuned while streaming.
        context_s = 2.0 if self.device == "cuda" else 0.8
        frames20 = int(np.ceil((need / sr + context_s) * 50.0))
        window = int(round(frames20 * sr / 50.0))

        st = self._stream
        if st is None or params.reset or st.rate != sr or len(st.history) != window:
            # A chunk of another length (the app sends longer ones while it is
            # catching up) only changes the window; the stream goes on.
            goes_on = st is not None and not params.reset and st.rate == sr
            if not goes_on and self._live_state is not None:
                self._live_state.reset()
                for net in self._live.values():
                    net.restart()
            history = _fit(st.history if goes_on else audio[:0], window)
            st = _Stream(rate=sr, history=history)
            if goes_on:
                st.overlap, st.offset = self._stream.overlap, self._stream.offset
            self._stream = st
        known = st.history[: max(0, window - len(better))]
        st.history = np.concatenate([known, better, audio])[-window:]
        changed = n, len(better)
        st.x16 = x16 = _advance_16k(st.x16, st.history, changed, sr, frames20 * CONTENT_HOP)
        # 50 ms of extra decoded audio absorbs the vocoder's edge effects.
        tail = min(int(np.ceil(need / sr * 100.0)) + 5, frames20 * 2)
        join = (held + (search - fade) / 2) * 100 / sr
        raw = self._synthesise_live(x16, params, tail, n * 100 / sr, join)
        tail_len = int(round(tail * sr / 100.0))
        out = _fit(rs.resample_cubic(raw, self._models.sample_rate, sr), tail_len)
        # What is used, and before it as much as the loudness meter looks back.
        out = out[-min(tail_len, need + sr // 50 + 1) :]
        out = _match_dynamics(st.history[-len(out) :], out, sr, params.rms_mix_rate)
        start = len(out) - need

        ramp = np.sin(0.5 * np.pi * (np.arange(fade) + 0.5) / fade).astype(np.float32) ** 2
        if st.overlap is not None and len(st.overlap) == fade + 2 * beside:
            old = st.overlap[beside:-beside]
            st.offset = _sola_offset(out[start : start + fade + search], old, st.offset)
            start += st.offset
            seg = out[start : start + n].copy()
            joined = _blend(st.overlap, out[start - beside : start + fade + beside], ramp, sr)
        else:
            st.offset = search // 2
            start += st.offset
            seg = out[start : start + n].copy()
            joined = out[start : start + fade] * ramp
        seg[:fade] = joined[:n]
        after = out[start + n - beside : start + n + fade + beside]
        st.overlap = np.pad(after, (0, fade + 2 * beside - len(after)))

        lead = awake.lead_for(params.chunk_ms)
        if self._awake is not None and lead:
            self._awake.expect(t0 + n / sr, lead)
        return seg[:n], (time.perf_counter() - t0) * 1000.0, sr

    def convert_offline(self, samples, sample_rate: int, params: ConvertParams):  # type: ignore[no-untyped-def]
        """Convert a whole recording. Same return shape as :meth:`convert`.

        Long audio is cut at quiet spots into parts of at most ~30 s; each part
        is inferred with 1 s of real context on both sides.
        """
        import time

        import numpy as np  # noqa: WPS433
        from scipy.signal import butter, sosfiltfilt  # noqa: WPS433

        from vomic_rvc import resample as rs

        self._require_model()
        t0 = time.perf_counter()
        sr = int(sample_rate)
        audio = np.asarray(samples, dtype=np.float32).reshape(-1)
        if len(audio) == 0:
            return audio, 0.0, sr

        x16 = rs.resample_cubic(audio, sr, CONTENT_ENCODER_RATE)
        if len(x16) > 400:
            x16 = sosfiltfilt(butter(5, 48, "highpass", fs=CONTENT_ENCODER_RATE, output="sos"), x16)
        x16 = x16.astype(np.float32)
        cuts = _quiet_cuts(x16, part=30 * 16_000, hop=CONTENT_HOP)
        pad = 50 * CONTENT_HOP  # 1 s
        total = int(np.ceil(len(x16) / CONTENT_HOP)) * CONTENT_HOP
        padded = np.concatenate([
            _reflect_edge(x16, pad)[0],
            x16,
            _reflect_edge(x16, pad + total - len(x16))[1],
        ])

        msr = self._models.sample_rate
        per_frame = msr // 50
        fade = msr // 50
        out = np.zeros(total // CONTENT_HOP * per_frame + fade, dtype=np.float32)
        edges = [0, *cuts, total]
        for start, end in zip(edges, edges[1:]):
            raw = self._synthesise(padded[start : end + 2 * pad], params)
            a, b = start // CONTENT_HOP * per_frame, end // CONTENT_HOP * per_frame
            head = pad // CONTENT_HOP * per_frame
            piece = raw[head : head + (b - a) + fade].copy()
            if start > 0:
                ramp = np.linspace(0.0, 1.0, fade, dtype=np.float32)
                piece[:fade] = piece[:fade] * ramp + out[a : a + fade] * (1.0 - ramp)
            out[a : a + len(piece)] = piece

        res = _fit(rs.resample_cubic(out, msr, sr), len(audio), at_end=True)
        res = _match_dynamics(audio, res, sr, params.rms_mix_rate)
        return res, (time.perf_counter() - t0) * 1000.0, sr

    # -- internals --------------------------------------------------------- #

    def _require_model(self) -> None:
        if self._models.net_g is None or self._models.hubert is None:
            raise InferenceError("no model loaded; call load first")

    def _synthesise(self, x16, params: ConvertParams, tail: Optional[int] = None):  # type: ignore[no-untyped-def]
        """16 kHz audio (a multiple of 320 samples) -> model-rate float32 audio.

        ``tail`` returns only the last ``tail`` 10 ms frames.
        """
        import numpy as np  # noqa: WPS433
        import torch  # noqa: WPS433

        m = self._models
        frames = len(x16) // 160
        with torch.no_grad():
            feats = self._encode_features(torch.from_numpy(x16), torch).float()
            # The encoder yields one frame less than the audio has: repeat the
            # last one so features, pitch and audio stay sample-aligned.
            missing = frames // 2 - feats.shape[1]
            if missing > 0:
                feats = torch.cat([feats, feats[:, -1:].expand(-1, missing, -1)], dim=1)
            feats = feats[:, : frames // 2]

            pure = feats
            if m.index is not None and params.index_rate > 0.0:
                first = 0 if tail is None else max(0, frames // 2 - tail // 2 - 10)
                found = m.index.search(feats[0, first:])
                feats = feats.clone()
                feats[0, first:] = (
                    params.index_rate * found + (1.0 - params.index_rate) * feats[0, first:]
                )

            feats = feats.repeat_interleave(2, dim=1)
            p_len = torch.LongTensor([frames]).to(self.device)
            sid = torch.LongTensor([0]).to(self.device)
            if m.use_f0:
                if self._f0 is None:
                    raise InferenceError("f0 extractor not configured")
                f0 = np.asarray(self._f0.extract(x16, CONTENT_ENCODER_RATE), dtype=np.float32)
                f0 = _fit(f0, frames, at_end=True)
                f0 = _smooth_f0(f0, params.filter_radius)
                f0 = f0 * (2.0 ** (params.transpose / 12.0))
                if m.index is not None and params.protect < 0.5:
                    # RVC "protect": unvoiced frames keep more of the speaker's own
                    # features, so breaths and consonants are not smeared by the index.
                    voiced = torch.from_numpy((f0 > 0).astype(np.float32)).to(feats)
                    keep = (voiced + (1.0 - voiced) * params.protect)[None, :, None]
                    feats = feats * keep + pure.repeat_interleave(2, dim=1) * (1.0 - keep)
                coarse = torch.from_numpy(_f0_to_coarse(f0)).unsqueeze(0).to(self.device)
                pitchf = torch.from_numpy(f0).to(self.device).unsqueeze(0)
                audio, _, _ = m.net_g.infer(
                    self._to_tensor(feats, torch), p_len, coarse, pitchf, sid, tail=tail
                )
            else:
                audio, _, _ = m.net_g.infer(
                    self._to_tensor(feats, torch), p_len, sid, tail=tail
                )
        return audio.squeeze().float().cpu().numpy()

    def _synthesise_live(self, x16, params: ConvertParams, tail: int, hop: float, join: float):  # type: ignore[no-untyped-def]
        """:meth:`_synthesise` for a stream: ``hop`` new 10 ms frames per call,
        of which the next one is joined on ``join`` frames before the end.

        Uses a recorded network of exactly this size (:mod:`vomic_rvc.live`).
        Pitch methods other than RMVPE and FCPE, and chunks that are not a whole
        number of frames, take the general path.
        """
        tracker = getattr(self._f0, "_model", None)
        if hop != int(hop) or (self._models.use_f0 and not hasattr(tracker, "pitch")):
            return self._synthesise(x16, params, tail=tail)
        net = self._live_net(tracker, len(x16) // 160, tail, int(hop), params.filter_radius, join)
        return net.run(
            x16, 2.0 ** (params.transpose / 12.0), params.index_rate, params.protect
        )

    def _live_net(self, tracker, frames: int, tail: int, hop: int, radius: int, join: float):  # type: ignore[no-untyped-def]
        from vomic_rvc.live import LiveNet, StreamState, pitch_window

        median = radius if radius % 2 else radius - 1
        key = (id(tracker), frames, tail, hop, median, join)
        net = self._live.pop(key, None)
        if net is None:
            if self._live_state is None:
                self._live_state = StreamState(self._models)
            net = LiveNet(
                self._models, tracker, self._live_state,
                frames=frames, tail=tail, hop=hop, median=median, join=join,
                f0_frames=pitch_window(hop, getattr(tracker, "context", F0_CONTEXT_FRAMES)),
            )
            self._live_pool = net.record(self._live_pool)
        self._live[key] = net  # most recently used last
        while len(self._live) > MAX_LIVE_NETS:
            self._live.pop(next(iter(self._live)))
        return net

    def _encode_features(self, audio_16k, torch):  # type: ignore[no-untyped-def]
        v2 = self._models.phone_dim == 768
        if hasattr(self._models.hubert, "extract_features"):
            try:
                return self._models.hubert.extract_features(
                    self._to_tensor(audio_16k, torch),
                    output_layer=12 if v2 else 9,
                    use_final_proj=not v2,
                )
            except TypeError:
                return self._models.hubert.extract_features(
                    self._to_tensor(audio_16k, torch)
                )
        return self._models.hubert.infer(self._to_tensor(audio_16k, torch))

    def _to_tensor(self, x, torch):  # type: ignore[no-untyped-def]
        t = torch.from_numpy(x) if not torch.is_tensor(x) else x
        t = t.to(self.device)
        return t.half() if self.is_half else t.float()


# --------------------------------------------------------------------------- #
# numpy-backed numeric helpers (used by the ML path)
# --------------------------------------------------------------------------- #


@dataclass
class _Stream:
    """State carried between consecutive live chunks."""

    rate: int
    history: object  # the last ``window`` input samples
    overlap: object = None  # synthesized audio around the next crossfade
    offset: int = 0  # where in the search range the last chunk was joined on
    x16: object = None  # ``history`` at the content encoder's rate


def _advance_16k(old, history, changed: tuple, rate: int, length: int):  # type: ignore[no-untyped-def]
    """``history`` as ``length`` samples at 16 kHz. ``changed`` says how many
    samples it just gained, and how many before them are not what they were.
    Only its end is resampled when ``old`` (the previous result) fits."""
    from vomic_rvc import resample as rs

    n, corrected = changed
    new, rest = divmod(n * CONTENT_ENCODER_RATE, rate)
    edge = CONTENT_ENCODER_RATE // 100  # 10 ms: beyond the resampler's reach
    redone = edge - (-corrected * CONTENT_ENCODER_RATE // rate)
    part = (new + redone + edge) * rate // CONTENT_ENCODER_RATE
    if old is None or len(old) != length or rest or rate % 100 or part >= len(history):
        return _fit(rs.resample_cubic(history, rate, CONTENT_ENCODER_RATE), length)
    # The first 10 ms lack their past; the 10 ms before what changed are redone
    # because their future was missing last time.
    end = rs.resample_cubic(history[-part:], rate, CONTENT_ENCODER_RATE)
    end = _fit(end, new + redone + edge)
    import numpy as np  # noqa: WPS433

    return np.concatenate([old[new:-redone], end[edge:]])


def _fit(x, length: int, at_end: bool = False):  # type: ignore[no-untyped-def]
    """Trim/zero-pad to ``length``. Keeps the end aligned unless ``at_end``."""
    import numpy as np  # noqa: WPS433

    x = np.asarray(x, dtype=np.float32)
    if len(x) == length:
        return x
    if len(x) > length:
        return x[:length] if at_end else x[len(x) - length :]
    pad = length - len(x)
    return np.pad(x, (0, pad) if at_end else (pad, 0))


def _sola_offset(head, overlap, last: int) -> int:  # type: ignore[no-untyped-def]
    """Shift at which ``head`` lines up with the previous overlap.

    Usually it does where the ``last`` chunk did. Another place is taken only if
    it fits clearly better: what fits the low tones by a hair is off by half a
    wave for the treble, and moving 50 times a second makes the voice rough.
    """
    import numpy as np  # noqa: WPS433

    fade = len(overlap)
    corr = np.correlate(head, overlap, mode="valid")
    energy = np.cumsum(np.concatenate([[0.0], np.asarray(head, dtype=np.float64) ** 2]))
    fit = corr / np.sqrt((energy[fade:] - energy[:-fade] + 1e-8) * (float(np.dot(overlap, overlap)) + 1e-8))
    best = int(np.argmax(fit))
    return last if last < len(fit) and fit[last] > fit[best] - 0.1 else best


@lru_cache(maxsize=16)
def _bands(length: int, rate: int):  # type: ignore[no-untyped-def]
    """Shares of five bands in every frequency; they add up to one."""
    import numpy as np  # noqa: WPS433

    hertz = np.fft.rfftfreq(length, 1.0 / rate)
    edges = np.array([1200.0, 2500.0, 5000.0, 9000.0])[:, None]
    above = 1.0 / (1.0 + np.exp(-(hertz - edges) / (0.06 * edges)))
    steps = np.concatenate([np.ones((1, len(hertz))), above, np.zeros((1, len(hertz)))])
    return (steps[:-1] - steps[1:]).astype(np.float32)


def _blend(old, new, ramp, rate: int):  # type: ignore[no-untyped-def]
    """Fade from ``old`` to ``new``; both reach a little beyond ``ramp``.

    Two renders of the same moment are alike in the low tones but less so in the
    treble, and a fade between unlike sounds dips in the middle. With 10 ms
    chunks that is a flutter at 100 Hz: a buzz under the voice. So every band
    gets back what it loses.
    """
    import numpy as np  # noqa: WPS433
    from scipy.fft import irfft, rfft  # noqa: WPS433

    beside = (len(old) - len(ramp)) // 2
    share = _bands(len(old), rate)
    parts = irfft(rfft(np.stack([old, new]))[:, None] * share, len(old))
    a, b = parts[..., beside : beside + len(ramp)]
    alike = (a * b).sum(axis=1) / np.sqrt((a**2).sum(axis=1) * (b**2).sum(axis=1) + 1e-12)
    alike = np.clip(alike, 0.0, 1.0)[:, None]
    power = ramp**2 + (1.0 - ramp) ** 2 + 2.0 * alike * ramp * (1.0 - ramp)
    return ((a * (1.0 - ramp) + b * ramp) / np.sqrt(power)).sum(axis=0).astype(np.float32)


def _quiet_cuts(x, part: int, hop: int) -> list:  # type: ignore[no-untyped-def]
    """Cut points (multiples of ``hop``), each in the quietest spot of a 10 s
    region, so that no part is longer than ``part``."""
    import numpy as np  # noqa: WPS433

    cuts, start = [], 0
    power = _moving_rms(x, 1600)
    while len(x) - start > part:
        lo, hi = start + part * 2 // 3, start + part
        best = lo + int(np.argmin(power[lo:hi]))
        start = max(best // hop, lo // hop + 1) * hop
        cuts.append(start)
    return cuts


def _reflect_edge(x, pad: int):  # type: ignore[no-untyped-def]
    """``(before, after)`` reflections of ``pad`` samples; short input is tiled."""
    import numpy as np  # noqa: WPS433

    mode = "reflect" if len(x) > pad else "wrap"
    full = np.pad(x, (pad, pad), mode=mode)
    return full[:pad], full[len(full) - pad :]


def _smooth_f0(f0, radius: int):  # type: ignore[no-untyped-def]
    """Median-filter the pitch contour without moving voiced/unvoiced edges."""
    import numpy as np  # noqa: WPS433

    size = radius if radius % 2 else radius - 1
    if size < 3:
        return f0
    from scipy.signal import medfilt  # noqa: WPS433

    smooth = medfilt(f0, size).astype(np.float32)
    return np.where((f0 > 0) & (smooth > 0), smooth, f0)


def _match_dynamics(source, converted, rate: int, rms_mix_rate: float):  # type: ignore[no-untyped-def]
    """Impose the input's loudness contour (``rms_mix_rate`` 1 = model's own)
    and mute the model where the input is silent, where it would only hum."""
    import numpy as np  # noqa: WPS433

    window = max(1, rate // 25)  # 40 ms: slower than a pitch period
    src = _moving_rms(source, window)
    out = np.asarray(converted, dtype=np.float32)
    if rms_mix_rate < 1.0:
        ratio = np.maximum(src, 1e-5) / np.maximum(_moving_rms(out, window), 1e-3)
        out = out * np.minimum(ratio ** (1.0 - rms_mix_rate), 4.0).astype(np.float32)
    level_db = 20.0 * np.log10(np.maximum(src, 1e-7))
    return out * np.clip((level_db + 66.0) / 8.0, 0.0, 1.0).astype(np.float32)


def _moving_rms(x, window: int):  # type: ignore[no-untyped-def]
    """Centred moving RMS; edges use the samples that exist."""
    import numpy as np  # noqa: WPS433

    acc = np.concatenate([[0.0], np.cumsum(np.asarray(x, dtype=np.float64) ** 2)])
    idx = np.arange(len(x))
    lo = np.maximum(idx - window // 2, 0)
    hi = np.minimum(idx + window // 2 + 1, len(x))
    return np.sqrt(np.maximum(acc[hi] - acc[lo], 0.0) / (hi - lo))


def _f0_to_coarse(f0):  # type: ignore[no-untyped-def]
    """Standard RVC coarse pitch quantisation into 1..255 (unvoiced = 1)."""
    import numpy as np  # noqa: WPS433

    f0 = np.asarray(f0, dtype=np.float32)
    f0_min = 50.0
    f0_max = 1100.0
    f0_mel_min = 1127.0 * np.log(1.0 + f0_min / 700.0)
    f0_mel_max = 1127.0 * np.log(1.0 + f0_max / 700.0)
    f0_mel = 1127.0 * np.log(1.0 + np.maximum(f0, 0.0) / 700.0)
    voiced = f0_mel > 0.0
    f0_mel[voiced] = (f0_mel[voiced] - f0_mel_min) * 254.0 / (f0_mel_max - f0_mel_min) + 1.0
    f0_mel[f0_mel <= 1.0] = 1.0
    f0_mel[f0_mel > 255.0] = 255.0
    return np.rint(f0_mel).astype(np.int64)
