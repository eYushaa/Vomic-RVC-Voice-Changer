"""Tests for the numeric parts of the conversion path.

They need numpy and scipy but neither torch nor a model: the network is
replaced by one that returns its input, so any gap, click or lost sample in the
output comes from the streaming code itself.
"""

from __future__ import annotations

import os
import struct
import sys
import types

import pytest

np = pytest.importorskip("numpy")
pytest.importorskip("scipy")

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from vomic_rvc import resample as rs  # noqa: E402
from vomic_rvc.config import ConvertParams  # noqa: E402
from vomic_rvc.infer import RvcInferencer, _blend, _match_dynamics, _sola_offset  # noqa: E402
from vomic_rvc.model import CheckpointFormatError, load_index, read_flat_index  # noqa: E402

MODEL_RATE = 40000


class EchoInferencer(RvcInferencer):
    """The real streaming code around a network that returns its input."""

    def __init__(self, delay_jitter: bool = False) -> None:
        super().__init__("cpu", "fp32")
        self._models = types.SimpleNamespace(sample_rate=MODEL_RATE)
        self._jitter = np.random.default_rng(0) if delay_jitter else None

    def _require_model(self) -> None:
        pass

    def _synthesise_live(self, x16, params, tail, hop, join):
        y = rs.resample_cubic(x16, 16000, MODEL_RATE)
        if self._jitter is not None:  # a vocoder never repeats its phase exactly
            y = np.roll(y, int(self._jitter.integers(-80, 81)))
        return y[-tail * MODEL_RATE // 100 :]


def tone(n: int, rate: int):
    return (0.4 * np.sin(2 * np.pi * 200 * np.arange(n) / rate)).astype(np.float32)


def stream(inf, x, rate: int, sizes):
    params, out, pos, k = ConvertParams(crossfade_ms=40.0, rms_mix_rate=1.0), [], 0, 0
    while pos + sizes[k % len(sizes)] <= len(x):
        n = sizes[k % len(sizes)]
        y, _, y_rate = inf.convert(x[pos : pos + n], rate, params)
        assert (len(y), y_rate) == (n, rate)
        out.append(y)
        pos, k = pos + n, k + 1
    return np.concatenate(out)


@pytest.mark.parametrize("rate", [44100, 48000])
@pytest.mark.parametrize("sizes", [[7680], [3840], [7680, 15360, 7680, 23040]])
@pytest.mark.parametrize("jitter", [False, True])
def test_stream_has_no_gaps_or_clicks(rate, sizes, jitter):
    y = stream(EchoInferencer(jitter), tone(rate * 3, rate), rate, sizes)[rate // 2 :]
    step = 0.4 * 2 * np.pi * 200 / rate  # the largest step of the tone itself
    assert np.abs(np.diff(y)).max() < 1.5 * step
    level = np.sqrt((y[: len(y) // 480 * 480].reshape(-1, 480) ** 2).mean(axis=1))
    assert level.min() > 0.2


def test_a_fade_between_unlike_sounds_does_not_dip():
    """The dips would come once per chunk: a buzz under the voice."""
    rng = np.random.default_rng(0)
    ramp = np.sin(0.5 * np.pi * (np.arange(384) + 0.5) / 384) ** 2
    power = np.zeros(384)
    for _ in range(400):
        old, new = rng.normal(size=(2, 384 + 480))
        power += _blend(old, new, ramp, 48000) ** 2
    parts = 10 * np.log10(power.reshape(8, -1).mean(axis=1) / 400)
    assert np.abs(parts).max() < 0.5  # a plain fade: -3 dB in the middle
    same = rng.normal(size=384 + 480)
    np.testing.assert_allclose(_blend(same, same, ramp, 48000), same[240:-240], atol=1e-5)


def test_chunks_are_joined_where_the_last_one_was_unless_that_fits_badly():
    x = tone(2000, 48000) + 0.01 * np.random.default_rng(1).normal(size=2000)
    head = x[100 : 100 + 384 + 96]
    assert _sola_offset(head, x[140:524], last=43) == 43  # 40 fits a hair better
    assert _sola_offset(head, x[140:524], last=90) == 40


@pytest.mark.parametrize("late", [480, 960])
def test_corrected_audio_replaces_what_was_sent_before(late):
    """The noise filter sends a first version and better ones 10 and 20 ms later:
    from then on everything is as if the best one had been sent at once."""
    x, rng = tone(48000, 48000), np.random.default_rng(0)
    plain, mended = EchoInferencer(), EchoInferencer()
    for k in range(0, len(x), 480):
        good, before = x[k : k + 480], x[max(0, k - late) : k].copy()
        # Only the oldest block of what is sent again is final.
        before[480:] += rng.normal(size=max(0, len(before) - 480)).astype(np.float32) * 0.05
        rough = good + rng.normal(size=480).astype(np.float32) * 0.1
        params = ConvertParams(chunk_ms=10.0, crossfade_ms=8.0, corrected=len(before))
        y, _, _ = mended.convert(np.concatenate([before, rough]), 48000, params)
        assert len(y) == 480
        plain.convert(good, 48000, ConvertParams(chunk_ms=10.0, crossfade_ms=8.0))
        a, b = plain._stream, mended._stream
        if len(before) == late:
            assert np.array_equal(a.history[:-late], b.history[:-late])
            np.testing.assert_allclose(a.x16[: -late // 3 - 170], b.x16[: -late // 3 - 170], atol=1e-6)


def test_reset_forgets_the_previous_stream():
    inf = EchoInferencer()
    inf.convert(tone(7680, 48000), 48000, ConvertParams())
    y, _, _ = inf.convert(np.zeros(7680, np.float32), 48000, ConvertParams(reset=True))
    assert np.abs(y).max() < 1e-6


def test_silence_mutes_model_hum():
    source = np.concatenate([tone(24000, 48000), np.zeros(24000, np.float32)])
    hum = np.full(48000, 0.05, np.float32)
    y = _match_dynamics(source, hum, 48000, 1.0)
    assert np.allclose(y[2000:22000], 0.05)
    assert np.abs(y[27000:]).max() < 1e-6


def _flat(vecs, magic=b"IxF2") -> bytes:
    n, dim = vecs.shape
    head = magic + struct.pack("<iqqqBi", dim, n, 1 << 20, 1 << 20, 1, 1)
    return head + struct.pack("<Q", vecs.size) + vecs.astype("<f4").tobytes()


def _ivf(vecs, sizes) -> bytes:
    n, dim = vecs.shape
    out = b"IwFl" + struct.pack("<iqqqBi", dim, n, 1 << 20, 1 << 20, 1, 1)
    out += struct.pack("<QQ", len(sizes), 1) + _flat(np.zeros((len(sizes), dim)))
    out += struct.pack("<BQ", 0, 0) + b"ilar" + struct.pack("<QQ", len(sizes), 4 * dim)
    out += b"full" + struct.pack("<Q", len(sizes)) + struct.pack(f"<{len(sizes)}Q", *sizes)
    pos = 0
    for size in sizes:
        out += vecs[pos : pos + size].astype("<f4").tobytes()
        out += np.arange(pos, pos + size, dtype="<i8").tobytes()
        pos += size
    return out


def test_reads_the_indexes_rvc_writes_without_faiss(tmp_path):
    vecs = np.random.default_rng(1).normal(size=(10, 8)).astype(np.float32)
    for name, blob in [("ivf", _ivf(vecs, [4, 0, 6])), ("flat", _flat(vecs))]:
        path = tmp_path / f"{name}.index"
        path.write_bytes(blob)
        assert np.array_equal(load_index(path), vecs)


def test_damaged_index_is_reported(tmp_path):
    vecs = np.ones((10, 8), np.float32)
    path = tmp_path / "cut.index"
    path.write_bytes(_ivf(vecs, [4, 6])[:-50])
    assert read_flat_index(path) is None
    with pytest.raises(CheckpointFormatError):
        load_index(path)


@pytest.mark.parametrize("forced", [False, True])
def test_without_pytorch_a_voice_loads_only_for_the_smoke_test(tmp_path, monkeypatch, forced):
    from vomic_rvc import pipeline as pl

    voice = tmp_path / "voice.pth"
    voice.write_bytes(b"x")
    monkeypatch.setattr(pl.RvcPipeline, "probe", lambda self: setattr(self, "_mode", "passthrough"))
    pipe = pl.RvcPipeline(pl.ServiceConfig(force_passthrough=forced))
    load = lambda: pipe.load(str(voice), None, "cpu", "fp32", pl.ProgressReporter("1", lambda *a: None))
    if forced:
        load()
    else:
        with pytest.raises(pl.PipelineError, match="set-up"):
            load()
