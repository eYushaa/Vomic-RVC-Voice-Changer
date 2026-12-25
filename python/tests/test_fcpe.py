"""FCPE: Vomic's own network must hear the pitch that is really there."""

from __future__ import annotations

import os
import sys

import pytest

np = pytest.importorskip("numpy")
torch = pytest.importorskip("torch")

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from vomic_rvc import f0  # noqa: E402

needs_fcpe = pytest.mark.skipif(
    "fcpe" not in f0.installed_methods(), reason="torchfcpe is not installed"
)


def test_only_methods_with_their_package_are_offered(monkeypatch):
    monkeypatch.setattr("importlib.util.find_spec", lambda name: None)
    assert f0.installed_methods() == ["rmvpe"]


@needs_fcpe
def test_fcpe_follows_a_gliding_voice():
    frames = 200
    pitch = 120.0 * 2.0 ** (np.arange(frames * 160) / (frames * 160))  # one octave up
    phase = 2 * np.pi * np.cumsum(pitch) / 16000
    voice = sum(np.sin(k * phase) / k for k in range(1, 20)) * 0.1
    voice[:4800] = 0.0
    from vomic_rvc._vendor.fcpe import FCPE

    tracker = FCPE()
    audio = torch.from_numpy(voice.astype(np.float32))[:-160]
    heard = tracker.pitch(audio)
    assert len(heard) == frames
    assert not heard[:25].any()
    cents = 1200 * np.log2(heard[40:-10].numpy() / pitch[::160][40:-10])
    assert np.abs(cents).max() < 40 and abs(cents.mean()) < 10
    # A live chunk asks for the newest frames only.
    assert torch.allclose(tracker.pitch(audio, newest=24), heard[-24:], rtol=1e-3)


@needs_fcpe
def test_fcpe_network_is_the_one_of_the_package():
    pytest.importorskip("torchfcpe")
    from torchfcpe import spawn_bundled_infer_model

    from vomic_rvc._vendor.fcpe import FCPE

    mel = torch.randn(1, 64, 128) - 5.0
    with torch.no_grad():
        theirs = spawn_bundled_infer_model("cpu").model(mel)
        ours = FCPE().model(mel)
    assert torch.allclose(ours, theirs, atol=2e-3)
