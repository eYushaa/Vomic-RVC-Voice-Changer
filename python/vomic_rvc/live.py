"""The networks of one live chunk as a single, fixed-size GPU program.

What makes short chunks cheap:

* **One recorded graph.** A chunk needs roughly 2000 small GPU operations.
  Launching them one by one from Python takes several times longer than the GPU
  needs to run them, so on CUDA the whole sequence (ContentVec, index lookup,
  RMVPE, synthesizer) is recorded once per chunk length and then replayed with
  a single call. Nothing travels back to the CPU in between.
* **Rolling pitch.** RMVPE only looks at the newest part of the window; older
  pitch frames were already measured by earlier chunks and are kept.
* **Tail decoding.** Only the end of the window is vocoded.
* **Rolling content.** For 10 ms chunks the content encoder remembers what it
  worked out before and only processes the newest part (``RollingContent``).
* **Side by side.** The content encoder, RMVPE and the vocoder's branches do not
  fill the GPU on their own, so what is independent runs at the same time.

Nothing is known about the sound after the newest sample, but the synthesizer
depends on it: with 80 ms more it comes much closer to a converted file. So the
content encoder hears the last 100 ms mirrored in place of the future, and the
synthesizer goes on for 80 ms after the newest sample. The content
encoder was trained to judge sounds it has not heard to the end and to guess how
they go on (``load_live_hubert``), and a small network does the same for the
pitch (``PitchAhead``). All this cuts the look-ahead the voice needs.

Consecutive chunks overlap in time. The random part of the latent, the phase of
the pitch oscillator and the noise in it therefore belong to the stream, not to
the chunk: both chunks render the overlap alike and the join does not warble.

On the CPU the same code runs directly, without recording.
"""

from __future__ import annotations

import sys
from typing import Optional

import torch
from torch.nn import functional as F

#: Pitch frames (10 ms each) kept between chunks.
HISTORY = 1024
#: RMVPE works on multiples of 32 frames.
F0_BLOCK = 32
#: Oldest frames of each pitch estimate that are not trusted: they have no past.
F0_EDGE = 3
#: Nearest training features that are blended, and how many candidates the
#: half-precision search hands to the exact one.
NEIGHBOURS = 8
CANDIDATES = 64
#: Dimensions the rough search compares.
ROUGH = 128
#: Values at the end of the input tensor, after the audio.
KNOBS = 3
#: Mirrored audio (16 kHz samples) that stands in for the future.
MIRROR = 1600
#: Frames past the end of the window that the synthesizer is told about, and
#: how many of them it turns into audio (which is thrown away).
BEYOND = 8
DECODED = 3
#: Share of RVC's usual randomness in the voice. Less of it makes chunks agree
#: better; what is left keeps breath and consonants natural.
RANDOMNESS = 0.6
#: Newest content frames (20 ms each) that a rolling encoder works out again.
RECENT = 32
#: Newest pitch frames that are taken from each measurement, beside the new ones.
REDONE = 23


class FeatureIndex:
    """Training features of the voice, searched by brute force on the device."""

    def __init__(self, vectors: torch.Tensor) -> None:
        self.vectors = vectors.float()
        # The rough search compares the directions in which the voice varies most.
        self.centre = self.vectors.mean(dim=0)
        spread = self.vectors - self.centre
        axes = torch.linalg.eigh(spread.T @ spread).eigenvectors
        self.axes = axes[:, -min(ROUGH, axes.shape[1]) :].contiguous()
        rough = spread @ self.axes
        self.norms = (rough**2).sum(dim=1)
        self.rough = rough.half() if vectors.is_cuda else rough

    def search(self, query: torch.Tensor) -> torch.Tensor:
        """Distance-weighted mean of the nearest training features."""
        query = query.float()
        dots = ((query - self.centre) @ self.axes).to(self.rough.dtype) @ self.rough.T
        rough = self.norms - 2.0 * dots.float()
        count = len(self.vectors)
        ids = rough.topk(min(CANDIDATES, count), dim=1, largest=False, sorted=False).indices
        found = self.vectors[ids]
        dist, best = (
            ((found - query.unsqueeze(1)) ** 2)
            .sum(dim=2)
            .topk(min(NEIGHBOURS, count), dim=1, largest=False)
        )
        # RVC weights by the squared inverse of FAISS' *squared* L2 distance.
        weight = 1.0 / dist.clamp_min(1e-6) ** 2
        weight = weight / weight.sum(dim=1, keepdim=True)
        near = found.gather(1, best.unsqueeze(2).expand(-1, -1, found.shape[2]))
        return (near * weight.unsqueeze(2)).sum(dim=1)


def coarse_pitch(f0: torch.Tensor) -> torch.Tensor:
    """Standard RVC pitch quantisation: 1..255, unvoiced = 1 as in training."""
    low, high = (1127.0 * torch.log1p(torch.tensor([50.0, 1100.0]) / 700.0)).tolist()
    mel = 1127.0 * torch.log1p(f0 / 700.0)
    bins = (mel - low) * 254.0 / (high - low) + 1.0
    return torch.where(f0 > 0, bins.clamp(1.0, 255.0), torch.ones_like(bins)).round().long()


def smooth_pitch(f0: torch.Tensor, size: int) -> torch.Tensor:
    """Median filter that leaves voiced/unvoiced edges where they are.

    At the ends the outermost frames count several times. Zeros there would
    choose the lowest of the newest frames, and a rising voice would lag."""
    if size < 3:
        return f0
    side = size // 2
    padded = torch.cat([f0[:1].expand(side), f0, f0[-1:].expand(side)])
    smooth = padded.unfold(0, size, 1).median(dim=1).values
    return torch.where((f0 > 0) & (smooth > 0), smooth, f0)


class StreamState:
    """What one stream remembers on the device, shared by all chunk lengths."""

    def __init__(self, models) -> None:  # type: ignore[no-untyped-def]
        device = models.device
        self.pitch = torch.zeros(HISTORY, device=device)
        self.noise = torch.randn(1, models.net_g.enc_p.out_channels, HISTORY, device=device)
        self.phase = torch.zeros(1, dtype=torch.float64, device=device)
        #: The noise in the pitch oscillator, per sample at the model's rate.
        self.grain = torch.randn(HISTORY, models.sample_rate // 100, device=device)
        #: Content features at 100 Hz: as measured, and blended with the index.
        self.feats = torch.zeros(2, HISTORY, models.phone_dim, device=device)
        #: 10 ms frames heard so far.
        self.clock = 0

    def tensors(self) -> tuple:
        return self.pitch, self.noise, self.phase, self.grain, self.feats

    def reset(self) -> None:
        self.pitch.zero_()
        self.phase.zero_()
        self.clock = 0
        self.feats.zero_()


class LiveNet:
    """All networks for one (window, chunk) length.

    ``frames`` is the window in 10 ms frames, ``tail`` how many of them are
    vocoded, ``hop`` how many are new in every chunk. The next chunk is joined
    on ``join`` frames before the end of the window.
    """

    def __init__(self, models, tracker, state, *, frames, tail, hop, f0_frames, median, join=1.0) -> None:  # type: ignore[no-untyped-def]
        self.models = models
        self.hubert = getattr(models, "live_hubert", None) or getattr(models, "hubert", None)
        # An encoder made for live audio also says what comes next.
        self.foresees = getattr(models, "live_hubert", None) is not None
        self.ahead = getattr(models, "pitch_ahead", None)
        self.tracker = tracker
        self.state = state
        self.frames, self.tail, self.hop, self.median = frames, tail, hop, median
        self.f0_frames, self.join = f0_frames, join
        device = models.device
        self.dtype = torch.float16 if models.is_half else torch.float32
        self.input = torch.zeros(frames * 160 + KNOBS, device=device)
        self.length = torch.tensor([frames + BEYOND], device=device)
        self.speaker = torch.zeros(1, dtype=torch.long, device=device)
        self.host = torch.zeros(len(self.input), pin_memory=device == "cuda")
        # Content frames are 20 ms long. With 10 ms chunks two rolling encoders
        # take turns, so that each finds its window moved on by a whole frame.
        self.encoders = self._rolling() if hop == 1 and device == "cuda" else []
        self._heard = [None] * len(self.encoders)  # when each was used last
        self._programs: dict = {}  # (encoder, whole) -> (graph, its output)

    # -- running ----------------------------------------------------------- #

    @torch.no_grad()
    def record(self, pool=None):  # type: ignore[no-untyped-def]
        """Record the GPU graph; returns the memory pool to share, if any."""
        if self.models.device != "cuda":
            return pool
        kept = [t.clone() for t in self.state.tensors()]
        programs = {}
        try:
            for turn in self._turns():
                for _ in range(2):  # lets cuDNN and the allocator settle
                    self._forward(*turn)
                torch.cuda.synchronize()
                graph = torch.cuda.CUDAGraph()
                with torch.cuda.graph(graph, pool=pool):
                    output = self._forward(*turn)
                pool = graph.pool()
                programs[turn] = graph, output
            self._programs = programs
        except Exception as exc:  # slower, but the voice keeps working
            print(f"[vomic_rvc] running without a recorded graph: {exc}", file=sys.stderr)
        for tensor, before in zip(self.state.tensors(), kept):
            tensor.copy_(before)
        return pool

    def _rolling(self) -> list:
        from vomic_rvc._vendor.fast import RollingContent

        layers = 12 if self.models.phone_dim == 768 else 9
        samples = self.frames * 160 + MIRROR
        return [RollingContent(self.hubert, samples, layers, RECENT, MIRROR) for _ in range(2)]

    def _turns(self) -> list:
        """The programs this net consists of."""
        if not self.encoders:
            return [(None, True)]
        return [(i, whole) for i in range(len(self.encoders)) for whole in (True, False)]

    def _turn(self) -> tuple:
        """The program for the next chunk."""
        clock, self.state.clock = self.state.clock, self.state.clock + self.hop
        if not self.encoders:
            return None, True
        i = clock // self.hop % 2
        # Chunks of another length in between: what it remembers has aged.
        whole = self._heard[i] != clock - 2 * self.hop
        self._heard[i] = clock
        return i, whole

    def restart(self) -> None:
        """A new stream begins."""
        self._heard = [None] * len(self.encoders)

    @torch.no_grad()
    def run(self, x16, ratio: float, index_rate: float, protect: float):  # type: ignore[no-untyped-def]
        """16 kHz window -> the last ``tail`` frames at the model's rate."""
        self.host[:-KNOBS] = torch.from_numpy(x16)
        self.host[-KNOBS:] = torch.tensor([ratio, index_rate, protect])
        self.input.copy_(self.host, non_blocking=True)
        turn = self._turn()
        if not self._programs:
            return self._forward(*turn).cpu().numpy()
        graph, output = self._programs[turn]
        graph.replay()
        return output.cpu().numpy()

    # -- the program ------------------------------------------------------- #

    def _forward(self, encoder: Optional[int], whole: bool) -> torch.Tensor:
        m = self.models
        x16, (ratio, index_rate, protect) = self.input[:-KNOBS], self.input[-KNOBS:]
        jobs = [lambda: self._roll_features(x16, index_rate, encoder, whole)]
        if m.use_f0:
            jobs.append(lambda: self._measure_pitch(x16))
        ((pure, feats), heard), *measured = self._together(*jobs)

        noise = self.state.noise
        fresh = torch.randn_like(noise[..., : self.hop])
        noise.copy_(torch.cat([noise[..., self.hop :], fresh], dim=2))
        # Its newest frames are those beyond the window: they will be the noise
        # of the next chunks' audio, so both render the overlap alike.
        noise = noise[..., -self.frames - BEYOND :] * RANDOMNESS

        if not m.use_f0:
            audio = m.net_g.infer(
                feats[None].to(self.dtype), self.length, self.speaker,
                tail=self.tail + DECODED, noise=noise, beyond=BEYOND - DECODED,
            )[0]
            return self._played(audio)

        pitch = self._roll_pitch(measured[0])
        f0 = _hold(smooth_pitch(pitch, self.median))
        if self.ahead is not None:
            said = self.ahead(pitch[None, -self.ahead.PAST :], heard[None, -self.ahead.CONTENT :])[0]
            f0 = torch.cat([f0[: -len(said)], said])
        f0 = f0 * ratio
        if m.index is not None:
            # RVC "protect": unvoiced frames keep more of the speaker's own
            # features, so consonants are not smeared by the index. 0.5 = off.
            keep = torch.where((f0 > 0) | (protect >= 0.5), torch.ones_like(protect), protect)
            feats = torch.lerp(pure, feats, keep[:, None])
        phase = self._roll_phase(f0)
        grain = self.state.grain
        grain.copy_(torch.cat([grain[self.hop :], torch.randn_like(grain[: self.hop])]))
        audio = m.net_g.infer(
            feats[None].to(self.dtype),
            self.length,
            coarse_pitch(f0)[None],
            f0[None],
            self.speaker,
            tail=self.tail + DECODED,
            noise=noise,
            phase=phase,
            beyond=BEYOND - DECODED,
            grain=grain[-self.tail - DECODED :],
        )[0]
        return self._played(audio)

    def _played(self, audio: torch.Tensor) -> torch.Tensor:
        """The audio without the frames beyond the window."""
        audio = audio.reshape(-1).float()
        return audio[: len(audio) // (self.tail + DECODED) * self.tail]

    def _together(self, *jobs) -> list:  # type: ignore[no-untyped-def]
        if self.models.device != "cuda":
            return [job() for job in jobs]
        from vomic_rvc._vendor.fast import side_by_side

        return side_by_side(*jobs)

    def _roll_features(self, x16, index_rate, encoder, whole: bool):  # type: ignore[no-untyped-def]
        """Content features at 100 Hz of the window and ``BEYOND`` frames more,
        as measured and blended with the index, and the newest at 50 Hz."""
        m = self.models
        kept = self.state.feats[:, -self.frames :]
        v2 = m.phone_dim == 768
        x16 = torch.cat([x16, x16[-MIRROR - 1 : -1].flip(0)])
        half = (self.frames + BEYOND) // 2  # the last ones lie in the mirrored audio
        if encoder is None:
            feats = self.hubert.extract_features(
                x16, output_layer=12 if v2 else 9, use_final_proj=not v2
            )[0].float()[:half]
        else:
            feats = self.encoders[encoder](x16, whole)
            feats = (feats if v2 else m.hubert.final_proj(feats)).float()
        if not whole:  # older ones are known from earlier chunks
            feats = feats[-((self.tail + BEYOND) // 2 + 10) :]
        pure = feats
        if m.index is not None:
            first = max(0, len(feats) - (self.tail + BEYOND) // 2 - 10)
            found = m.index.search(feats[first:])
            feats = torch.cat([feats[:first], torch.lerp(feats[first:], found, index_rate)])
        both = torch.stack([pure, feats]).repeat_interleave(2, dim=1)
        both, later = both[:, :-BEYOND], both[:, -BEYOND:]
        if both.shape[1] < self.frames:
            both = torch.cat([kept[:, self.hop : self.frames + self.hop - both.shape[1]], both], dim=1)
        kept.copy_(both)
        if not self.foresees:
            later = both[:, -1:].expand_as(later)
        return torch.cat([both, later], dim=1), pure

    def _roll_phase(self, f0: torch.Tensor) -> torch.Tensor:
        """Oscillator phase at the first decoded frame.

        Every chunk corrects the newest pitch of the one before, so their phases
        cannot agree everywhere, and high harmonics multiply the difference.
        They agree where it is heard: at the join. What is remembered is the
        phase at the place where the next chunk will be joined on.
        """
        first = self.frames - self.tail
        start = (self.state.phase - self._cycles(f0, first, self.join + self.hop)) % 1.0
        self.state.phase.copy_((start + self._cycles(f0, first, self.join)) % 1.0)
        return start.float()

    def _cycles(self, f0: torch.Tensor, first: int, age: float) -> torch.Tensor:
        """How far the oscillator turns from frame ``first`` until ``age``
        frames before the end of the window."""
        whole = int(age)
        last = self.frames - whole - 1  # the frame in which that moment lies
        turns = f0[first:last].double().sum() + f0[last].double() * (1.0 - (age - whole))
        return turns / 100.0

    def _measure_pitch(self, x16: torch.Tensor) -> torch.Tensor:
        """The newest pitch frames."""
        newest = min(self.hop + REDONE, self.f0_frames - F0_EDGE)
        return self.tracker.pitch(x16[-(self.f0_frames - 1) * 160 :], newest=newest)[:-1]

    def _roll_pitch(self, fresh: torch.Tensor) -> torch.Tensor:
        """The pitch of the window: ``fresh`` ones after those in history."""
        pitch = self.state.pitch
        old = pitch[self.hop : len(pitch) + self.hop - len(fresh)]
        pitch.copy_(torch.cat([old, fresh]))
        return pitch[-self.frames :]


def _hold(x: torch.Tensor) -> torch.Tensor:
    """``x`` with its last frame repeated beyond the window."""
    return torch.cat([x, x[-1:].expand(BEYOND, *x.shape[1:])])


def pitch_window(hop: int, wanted: int) -> int:
    """RMVPE window (frames) that covers a chunk and at least ``wanted`` frames."""
    return F0_BLOCK * -(-max(wanted, hop + F0_EDGE + 1 + 10) // F0_BLOCK)
