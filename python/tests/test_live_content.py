"""The content encoder for live audio: the original one plus stored changes."""

from __future__ import annotations

import os
import sys

import pytest

torch = pytest.importorskip("torch")

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from vomic_rvc._vendor import foresight, hubert  # noqa: E402
from vomic_rvc.live import BEYOND  # noqa: E402


@pytest.fixture
def base(tmp_path, monkeypatch):
    torch.manual_seed(0)
    encoder = hubert.ContentVecEncoder().eval()
    weights = tmp_path / "content.bin"
    torch.save(encoder.state_dict(), weights)
    monkeypatch.setenv("RVC_HUBERT_PATH", str(weights))
    return encoder


def _changes(encoder, size: float) -> dict:
    changes = {}
    for name, value in encoder.encoder.layers.state_dict().items():
        if value.dim() == 2:
            rows, columns = value.shape
            changes[name] = (size * torch.randn(rows, 2).half(), torch.randn(2, columns).half())
        else:
            changes[name] = torch.zeros_like(value).half()
    return changes


def test_changes_are_added_to_the_original(base, tmp_path):
    changes = _changes(base, 0.01)
    torch.save({"content": changes, "pitch": {}}, tmp_path / "changes.pt")
    live = hubert.load_live_hubert(base, tmp_path / "changes.pt")
    before = base.encoder.layers.state_dict()
    for name, value in live.encoder.layers.state_dict().items():
        change = changes[name]
        change = change[0].float() @ change[1].float() if isinstance(change, tuple) else change.float()
        assert torch.allclose(value, before[name] + change, atol=1e-5), name
    # The original, which converts files, stays as it was; the rest is shared.
    assert live.feature_extractor is base.feature_extractor
    audio = torch.randn(16_000)
    assert not torch.allclose(live.extract_features(audio), base.extract_features(audio))


def test_without_changes_there_is_no_second_encoder(base, tmp_path):
    assert hubert.load_live_hubert(base, tmp_path / "missing.pt") is None


def test_the_changes_that_come_with_the_app_fit_the_encoder():
    changes = torch.load(str(hubert.LIVE_CHANGES), map_location="cpu", weights_only=True)["content"]
    with torch.device("meta"):
        layers = hubert.ContentVecEncoder().encoder.layers.state_dict()
    assert changes.keys() == layers.keys()
    for name, value in layers.items():
        change = changes[name]
        shape = (change[0].shape[0], change[1].shape[1]) if isinstance(change, tuple) else change.shape
        assert tuple(shape) == tuple(value.shape), name
        for part in change if isinstance(change, tuple) else (change,):
            assert part.isfinite().all(), name


def _course(*hertz) -> "torch.Tensor":
    held = [hertz[0]] * (foresight.PitchAhead.PAST - len(hertz))
    return torch.tensor([held + list(hertz)], dtype=torch.float32)


def test_pitch_is_unchanged_before_any_training():
    net = foresight.PitchAhead()
    assert net.AHEAD == BEYOND  # the frames the live engine wants to know
    content = torch.randn(1, net.CONTENT, 768)
    for pitch in (_course(200.0, 210.0, 220.0), _course(0.0, 0.0, 180.0), _course(150.0, 0.0, 0.0)):
        got = net(pitch, content)
        held = torch.cat([pitch[:, -net.REDONE :], pitch[:, -1:].expand(-1, net.AHEAD)], dim=1)
        assert torch.allclose(got, held, rtol=1e-4), pitch


def test_silence_stays_silent():
    net = foresight.PitchAhead()
    assert not net(torch.zeros(1, net.PAST), torch.randn(1, net.CONTENT, 768)).any()


def test_the_pitch_network_that_comes_with_the_app():
    net = foresight.load_pitch_ahead("cpu", hubert.LIVE_CHANGES)
    assert net is not None
    torch.manual_seed(0)
    got = net(_course(200.0), torch.randn(1, net.CONTENT, 768))
    assert got.shape == (1, net.REDONE + net.AHEAD) and got.isfinite().all()
    # An octave higher is the same course, an octave higher.
    torch.manual_seed(0)
    higher = net(_course(400.0), torch.randn(1, net.CONTENT, 768))
    assert torch.allclose(higher, 2.0 * got, rtol=1e-3)
