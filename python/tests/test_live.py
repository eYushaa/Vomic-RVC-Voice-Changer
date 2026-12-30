"""Tests for the pieces of the live network that need torch but no model."""

from __future__ import annotations

import os
import sys
import types

import pytest

np = pytest.importorskip("numpy")
torch = pytest.importorskip("torch")
signal = pytest.importorskip("scipy.signal")

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from vomic_rvc.infer import _f0_to_coarse, _smooth_f0  # noqa: E402
from vomic_rvc.live import (  # noqa: E402
    HISTORY,
    FeatureIndex,
    LiveNet,
    coarse_pitch,
    pitch_window,
    smooth_pitch,
)


def test_index_returns_the_weighted_nearest_features():
    rng = np.random.default_rng(0)
    vecs = torch.from_numpy(rng.normal(size=(500, 16)).astype(np.float32))
    query = torch.from_numpy(rng.normal(size=(7, 16)).astype(np.float32))
    dist, ids = torch.cdist(query, vecs).topk(8, largest=False)
    weight = 1.0 / dist**4
    weight /= weight.sum(dim=1, keepdim=True)
    expected = (vecs[ids] * weight[..., None]).sum(dim=1)
    assert torch.allclose(FeatureIndex(vecs).search(query), expected, atol=1e-4)
    # An exact training feature comes back unchanged; tiny indexes work too.
    assert torch.allclose(FeatureIndex(vecs).search(vecs[:3]), vecs[:3], atol=1e-3)
    assert FeatureIndex(vecs[:2]).search(query).shape == query.shape


def test_pitch_helpers_match_the_offline_path():
    f0 = np.abs(np.random.default_rng(2).normal(200, 60, 200)).astype(np.float32)
    f0[40:60] = 0.0
    f0[100] = 0.0
    t = torch.from_numpy(f0)
    for size in (1, 3, 5):
        inside = slice(size // 2, len(f0) - size // 2)
        assert np.allclose(smooth_pitch(t, size).numpy()[inside], _smooth_f0(f0, size)[inside])
    coarse = coarse_pitch(t).numpy()
    assert np.array_equal(coarse, _f0_to_coarse(f0))
    assert coarse[50] == 1 and coarse.min() == 1 and coarse.max() <= 255


def test_smoothing_does_not_hold_a_rising_voice_back():
    rising = torch.arange(100.0, 140.0)
    assert torch.equal(smooth_pitch(rising, 5)[-3:], rising[-3:])


@pytest.mark.parametrize("hop", [1, 2, 4, 8, 16, 64])
def test_pitch_history_follows_the_audio(hop):
    """Every frame ends up at its own time, whatever the chunk length."""
    frames, f0_frames = 210, pitch_window(hop, 32)

    class Ramp:  # "pitch" = position in the stream
        def pitch(self, audio, newest):
            assert len(audio) == (f0_frames - 1) * 160
            return (torch.cat([audio, audio[-1:] + 1])[::160] / 160)[-newest:]

    state = types.SimpleNamespace(pitch=torch.zeros(HISTORY))
    models = types.SimpleNamespace(
        device="cpu", is_half=False, use_f0=True, phone_dim=768
    )
    net = LiveNet(
        models, Ramp(), state,
        frames=frames, tail=20, hop=hop, f0_frames=f0_frames, median=3,
    )
    chunks = max(80, 2 * frames // hop)
    for k in range(1, chunks):
        end = 1000 + k * hop
        audio = torch.arange((end - frames) * 160, end * 160).double().float()
        got = net._roll_pitch(net._measure_pitch(audio))
    assert torch.allclose(got, torch.arange(end - frames, end).float(), atol=0.1)


@pytest.mark.parametrize("join", [0.7, 1.1, 2.0])
def test_oscillator_goes_on_at_the_join_when_the_pitch_is_corrected(join):
    """The next chunk knows better what the pitch just was. The renders may
    differ there, but not at the place where one goes over into the other."""
    rng, tail, frames = np.random.default_rng(5), 12, 210
    state = types.SimpleNamespace(phase=torch.zeros(1, dtype=torch.float64))
    models = types.SimpleNamespace(device="cpu", is_half=False, use_f0=True, phone_dim=768)

    def phase_at(start, f0, age):  # of the oscillator as the vocoder runs it
        turns = np.repeat(f0[frames - tail : frames].numpy().astype(float) / 48000, 480)
        return float(start) + turns[: round((tail - age) * 480)].sum()

    before = None
    for hop in (1, 2, 1, 4, 2):
        net = LiveNet(models, None, state, frames=frames, tail=tail, hop=hop,
                      f0_frames=32, median=3, join=join)
        f0 = torch.from_numpy(rng.uniform(150, 300, frames + 8).astype(np.float32))
        start = net._roll_phase(f0)
        if before is not None:
            apart = phase_at(start, f0, join + hop) - before
            assert abs(apart - round(apart)) < 1e-3
        before = phase_at(start, f0, join)


def test_rough_index_search_keeps_the_nearest_features():
    """The search compares 128 of 768 dimensions first; nothing may get lost."""
    rng = np.random.default_rng(3)
    spread = np.exp(-np.arange(768) / 60.0)  # speech features are like that
    vecs = torch.from_numpy((rng.normal(size=(4000, 768)) * spread).astype(np.float32))
    query = vecs[:20] + 0.02 * torch.from_numpy(
        (rng.normal(size=(20, 768)) * spread).astype(np.float32)
    )
    dist, ids = torch.cdist(query, vecs).topk(8, largest=False)
    weight = 1.0 / dist**4
    weight /= weight.sum(dim=1, keepdim=True)
    expected = (vecs[ids] * weight[..., None]).sum(dim=1)
    assert torch.allclose(FeatureIndex(vecs).search(query), expected, atol=1e-3)


def test_remembered_content_is_only_used_when_it_fits():
    state = types.SimpleNamespace(pitch=torch.zeros(HISTORY), clock=0)
    models = types.SimpleNamespace(device="cpu", is_half=False, use_f0=True, phone_dim=768)
    net = LiveNet(models, None, state, frames=210, tail=20, hop=1, f0_frames=32, median=3)
    net.encoders = [object(), object()]
    net.restart()
    assert [net._turn() for _ in range(4)] == [(0, True), (1, True), (0, False), (1, False)]
    state.clock += 4  # a longer chunk in between, done by another network
    assert [net._turn() for _ in range(4)] == [(0, True), (1, True), (0, False), (1, False)]
    net.restart()
    assert net._turn()[1]
