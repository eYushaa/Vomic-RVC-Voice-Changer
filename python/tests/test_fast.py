"""The fast live networks must compute what the regular ones do."""

from __future__ import annotations

import copy
import os
import sys

import pytest

np = pytest.importorskip("numpy")
torch = pytest.importorskip("torch")
pytest.importorskip("scipy.signal")

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from vomic_rvc import resample as rs  # noqa: E402
from vomic_rvc._vendor import fast  # noqa: E402
from vomic_rvc._vendor.hubert import ContentVecEncoder  # noqa: E402
from vomic_rvc._vendor.rmvpe import _E2E  # noqa: E402
from vomic_rvc._vendor.synthesizer import (  # noqa: E402
    SynthesizerTrnMs768NSFsid,
    SynthesizerTrnMs768NSFsid_nono,
)
from vomic_rvc.infer import _advance_16k, _fit, live_sizes  # noqa: E402

FRAMES = 40


def _small(cls, resblock: str):
    torch.manual_seed(1)
    kernels = [3, 5]
    dilations = [[1, 3, 5]] * 2 if resblock == "1" else [[1, 3]] * 2
    net = cls(
        513, 32, 16, 24, 48, 2, 2, 3, 0.0, resblock, kernels, dilations,
        [10, 4, 2, 2], 32, [16, 8, 4, 4], 3, 8, 16_000,
    )
    with torch.no_grad():  # the last flow layers start as zeros: give them work
        for p in net.flow.parameters():
            p.add_(0.05 * torch.randn_like(p))
    net.remove_weight_norm()
    return net.eval()


@pytest.mark.parametrize("resblock", ["1", "2"])
@pytest.mark.parametrize("cls", [SynthesizerTrnMs768NSFsid, SynthesizerTrnMs768NSFsid_nono])
def test_fast_synthesizer_is_the_same(cls, resblock):
    net = _small(cls, resblock)
    quick = copy.deepcopy(net)
    fast.accelerate_synthesizer(quick)
    phone = torch.randn(1, FRAMES, 768)
    length, sid = torch.tensor([FRAMES]), torch.zeros(1, dtype=torch.long)
    f0 = torch.linspace(150, 260, FRAMES)[None]
    pitch = torch.randint(1, 255, (1, FRAMES))
    args = (pitch, f0, sid) if net.use_f0 else (sid,)
    noise = torch.randn(1, 16, FRAMES)
    outputs = []
    for n in (net, quick):
        torch.manual_seed(3)
        outputs.append(n.infer(phone, length, *args, tail=20, noise=noise)[0])
    a, b = outputs
    assert a.shape == b.shape and a.abs().max() > 1e-4
    assert torch.allclose(a, b, atol=1e-4 * float(a.abs().max()) + 1e-6)


@pytest.mark.parametrize("quick", [False, True])
def test_given_noise_makes_two_renders_the_same(quick):
    net = _small(SynthesizerTrnMs768NSFsid, "1")
    if quick:
        fast.accelerate_synthesizer(net)
    args = (torch.randn(1, 16, 20), torch.zeros(1, 20))  # unvoiced: noise only
    g, grain = torch.zeros(1, 8, 1), torch.randn(20, 160)
    a, b, c = (net.dec(*args, g=g, grain=n) for n in (grain, grain, None))
    assert torch.equal(a, b) and not torch.equal(a, c)


@pytest.mark.parametrize("quick", [False, True])
def test_frames_beyond_the_decoded_ones_are_only_context(quick):
    net = _small(SynthesizerTrnMs768NSFsid, "1")
    if quick:
        fast.accelerate_synthesizer(net)
    decoded = []
    del net.dec  # a module cannot be replaced by a function
    net.dec = lambda z, f0, **_: decoded.append((z, f0)) or z
    length, sid = torch.tensor([FRAMES]), torch.zeros(1, dtype=torch.long)
    f0 = torch.linspace(150, 260, FRAMES)[None]
    args = (torch.randn(1, FRAMES, 768), length, torch.randint(1, 255, (1, FRAMES)), f0, sid)
    noise = torch.randn(1, 16, FRAMES)
    net.infer(*args, tail=20, noise=noise)
    net.infer(*args, tail=15, noise=noise, beyond=5)
    (z, pitch), (shorter, its_pitch) = decoded
    assert torch.allclose(shorter, z[:, :, :15], atol=1e-5)
    assert torch.equal(its_pitch, pitch[:, :15])


def test_fast_content_encoder_is_the_same():
    torch.manual_seed(2)
    net = ContentVecEncoder()
    net.encoder.layers = net.encoder.layers[:2]
    net.eval()
    audio = torch.randn(1, 8000)
    a = net.extract_features(audio, output_layer=2)
    fast.accelerate_content_encoder(net)
    b = net.extract_features(audio, output_layer=2)
    assert a.shape == b.shape
    assert float((a - b).norm() / a.norm()) < 1e-4


def test_rolling_content_encoder_is_the_same():
    """Exactly so for a whole window, and when it remembers everything it may."""
    torch.manual_seed(2)
    net = ContentVecEncoder()
    net.encoder.layers = net.encoder.layers[:2]
    fast.accelerate_content_encoder(net.eval())
    frames = 40
    samples = 320 * frames + 80
    audio = torch.randn(samples + 320 * 6)
    rolling = fast.RollingContent(net, samples, layers=2, recent=20, mirrored=1600)
    closest = 1.0
    with torch.no_grad():
        for k in range(6):
            # Speech is loud and quiet, so are the windows.
            window = audio[320 * k : 320 * k + samples]
            full = net.extract_features(window, output_layer=2)[0]
            got = rolling(window, whole=k == 0)
            assert len(got) == (frames if k == 0 else 20)
            error = float((got - full[-len(got) :]).norm() / full[-len(got) :].norm())
            closest = min(closest, error)
            assert error < (1e-3 if k == 0 else 0.15), (k, error)
    assert closest < 1e-3


def test_fast_pitch_head_is_the_same():
    torch.manual_seed(4)
    net = _E2E().eval()
    mel = torch.randn(1, 128, 32)
    with torch.no_grad():
        full = net(mel)
        fast.accelerate_pitch(net)
        assert torch.allclose(net(mel), full, atol=1e-4)
        assert torch.allclose(net(mel, 12), full[:, -12:], atol=1e-4)


def test_short_resampling_filter_is_scipys():
    from scipy.signal import resample_poly

    x = np.random.default_rng(1).normal(size=3000)
    assert np.array_equal(rs.resample_cubic(x, 44_100, 16_000), resample_poly(x, 160, 441))


@pytest.mark.parametrize("rate", [44_100, 48_000])
def test_incremental_resampling_matches_resampling_everything(rate):
    n, window = rate // 100, rate
    audio = np.random.default_rng(0).normal(size=3 * rate).astype(np.float32)
    history, x16 = audio[:window], None
    for k in range(60):
        history = audio[k * n : k * n + window]
        x16 = _advance_16k(x16, history, (n, 0), rate, 16_000)
    full = _fit(rs.resample_cubic(history, rate, 16_000), 16_000)
    # The oldest samples lose their past in ``full``; the newest are identical.
    assert np.allclose(x16[400:], full[400:], atol=2e-3)


def test_growth_matches_the_app():
    source = os.path.join(
        os.path.dirname(__file__), "..", "..", "src-tauri", "src", "audio", "rvc_stream.rs"
    )
    if not os.path.exists(source):
        pytest.skip("app sources not here")
    text = open(source, encoding="utf-8").read()
    growth = text.split("const GROWTH: [usize; 5] = [")[1].split("]")[0]
    assert sorted(int(v) for v in growth.split(",")) == list(live_sizes(10))
    assert live_sizes(80) == live_sizes(10)[:-1]
