"""FCPE pitch tracker: the network of the ``torchfcpe`` package, for live use.

Only the trained weights come from the package (CNChTu/FCPE, MIT). Its code is
not imported: it prints to stdout, which belongs to the sidecar protocol, and it
runs the network in a form that is slow for short chunks.

The network is a stack of convolutions over time, so far lighter than RMVPE.
"""

from __future__ import annotations

import importlib.util
from pathlib import Path
from typing import Optional

import numpy as np
import torch
from torch import nn
from torch.nn import functional as F

from vomic_rvc._vendor.fast import LAST, _along_time, _conv2d, _linear

LAYERS = 6
WIDTH = 512
BINS = 360
LOWEST, HIGHEST = 32.7, 1975.5  # Hz of the first and last bin


def weights_path() -> Path:
    spec = importlib.util.find_spec("torchfcpe")  # finds it without running it
    path = Path(spec.origin).parent / "assets" / "fcpe_c_v001.pt" if spec and spec.origin else None
    if path is None or not path.is_file():
        raise FileNotFoundError("FCPE is not installed (pip install torchfcpe)")
    return path


def _mel_filterbank() -> torch.Tensor:
    """128 triangles from 0 to 8000 Hz on Slaney's mel scale, of equal area."""
    step, knee = 200.0 / 3.0, 1000.0
    curve = np.log(6.4) / 27.0
    top = knee / step + np.log(8000.0 / knee) / curve
    mel = np.linspace(0.0, top, 130)
    hz = np.where(mel < knee / step, mel * step, knee * np.exp(curve * (mel - knee / step)))
    bins = np.linspace(0.0, 8000.0, 513)
    up = (bins - hz[:-2, None]) / (hz[1:-1] - hz[:-2])[:, None]
    down = (hz[2:, None] - bins) / (hz[2:] - hz[1:-1])[:, None]
    bank = np.maximum(0.0, np.minimum(up, down)) * (2.0 / (hz[2:] - hz[:-2]))[:, None]
    return torch.from_numpy(bank.astype(np.float32))


class _Network(nn.Module):
    """Mel frames (1, time, 128) -> how likely each pitch bin is."""

    def __init__(self, state: dict) -> None:
        super().__init__()

        def conv(name: str, wide: int, groups: int = 1) -> nn.Module:
            weight = state[f"{name}.weight"]
            shape = weight.shape[1] * groups, weight.shape[0]
            one = nn.Conv1d(*shape, wide, padding=wide // 2, groups=groups, device="meta")
            one.weight = nn.Parameter(weight, requires_grad=False)
            one.bias = nn.Parameter(state[f"{name}.bias"], requires_grad=False)
            return one

        def norm(layer: nn.Module, name: str) -> nn.Module:
            layer.load_state_dict({k: state[f"{name}.{k}"] for k in ("weight", "bias")})
            return layer

        self.first = _conv2d(conv("input_stack.0", 3))
        self.group = norm(nn.GroupNorm(4, WIDTH), "input_stack.1")
        self.second = _conv2d(conv("input_stack.3", 3))
        self.norms, self.widen, self.spread, self.narrow = (nn.ModuleList() for _ in range(4))
        for i in range(LAYERS):
            net = f"net.encoder_layers.{i}.conformer.net"
            self.norms.append(norm(nn.LayerNorm(WIDTH), f"{net}.0"))
            self.widen.append(_linear(conv(f"{net}.2", 1)))
            self.spread.append(_conv2d(conv(f"{net}.4.conv", 31, groups=2 * WIDTH)))
            self.narrow.append(_linear(conv(f"{net}.6", 1)))
        self.last = norm(nn.LayerNorm(WIDTH), "norm")
        size = "output_proj.parametrizations.weight.original0"
        if size in state:
            size, direction = state[size], state[size[:-1] + "1"]
        else:
            size, direction = state["output_proj.weight_g"], state["output_proj.weight_v"]
        self.out = nn.Linear(WIDTH, BINS)
        self.out.weight.data = direction * size / direction.norm(dim=1, keepdim=True)
        self.out.bias.data = state["output_proj.bias"]

    def forward(self, mel: torch.Tensor, newest: Optional[int] = None) -> torch.Tensor:
        x = self.first(mel.unsqueeze(1).permute(0, 3, 1, 2))
        x = self.second(F.leaky_relu(self.group(x))).permute(0, 2, 3, 1).squeeze(1)
        for norm, widen, spread, narrow in zip(self.norms, self.widen, self.spread, self.narrow):
            y = F.glu(widen(norm(x)), dim=2)
            x = x + narrow(F.silu(_along_time(spread, y)))
        if newest is not None:
            x = x[:, -newest:]
        return torch.sigmoid(self.out(self.last(x)))


class FCPE:
    """Same interface as :class:`vomic_rvc._vendor.rmvpe.RMVPE`."""

    #: Frames it should hear for a live chunk. A longer past costs it little.
    context = 128

    def __init__(self, is_half: bool = False, device: str = "cpu") -> None:
        self.device = device
        self.is_half = is_half and device == "cuda"
        state = torch.load(str(weights_path()), map_location="cpu", weights_only=True)["model"]
        net = _Network(state).eval().to(device)
        self.model = net.half() if self.is_half else net
        self.model.to(memory_format=LAST)
        self.mel_basis = _mel_filterbank().to(device)
        self.window = torch.hann_window(1024, device=device)
        ends = 1200.0 * torch.log2(torch.tensor([LOWEST, HIGHEST]) / 10.0)
        self.cents = torch.linspace(ends[0], ends[1], BINS, device=device)
        self.around = torch.arange(-4, 5, device=device)

    def _mel(self, audio: torch.Tensor) -> torch.Tensor:
        # It was trained on frames that start 432 samples before their time.
        # As with RMVPE there is one frame more than the audio has.
        audio = audio.float()[None]
        pad = 432, 592
        audio = F.pad(audio, pad, mode="reflect" if audio.shape[1] > pad[1] else "replicate")
        spec = torch.stft(audio, 1024, 160, window=self.window, center=False, return_complex=True)
        size = torch.sqrt(spec.real**2 + spec.imag**2 + 1e-9)
        return torch.log((self.mel_basis @ size).clamp_min(1e-5)).transpose(1, 2)

    @torch.no_grad()
    def pitch(
        self, audio: torch.Tensor, thred: float = 0.006, newest: Optional[int] = None
    ) -> torch.Tensor:
        """Pitch in Hz (0 = unvoiced) every 10 ms, without leaving the device."""
        mel = self._mel(audio)
        likely = self.model(mel.half() if self.is_half else mel, newest)[0].float()
        peak, centre = likely.max(dim=1, keepdim=True)
        near = (centre + self.around).clamp(0, BINS - 1)
        weight = likely.gather(1, near)
        cents = (weight * self.cents[near]).sum(dim=1) / weight.sum(dim=1).clamp_min(1e-9)
        return torch.where(peak[:, 0] > thred, 10.0 * 2.0 ** (cents / 1200.0), torch.zeros_like(cents))

    def infer_from_audio(self, audio: np.ndarray, thred: float = 0.006) -> np.ndarray:
        x = torch.from_numpy(np.asarray(audio, dtype=np.float32)).to(self.device)
        return self.pitch(x, thred).cpu().numpy()
