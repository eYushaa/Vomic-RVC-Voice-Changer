"""Pure-PyTorch RMVPE fundamental-frequency (F0) estimator for Vomic RVC.

Matches ``lj1995/VoiceConversionWebUI/rmvpe.pt`` (741-tensor E2E DeepUnet +
BiGRU) without external ``rmvpe`` packages or ``librosa`` dependencies.
Checkpoints are loaded strictly via ``torch.load(..., weights_only=True)``.
"""

from __future__ import annotations

import os
from pathlib import Path
from typing import Callable, Optional

import numpy as np
import torch
from torch import nn
from torch.nn import functional as F
from torch.nn.utils.fusion import fuse_conv_bn_eval

from vomic_rvc._vendor.hubert import download_file, pretrained_cache_dir


RMVPE_URL = "https://huggingface.co/lj1995/VoiceConversionWebUI/resolve/main/rmvpe.pt"


def resolve_rmvpe_weights(
    progress: Optional[Callable[[float, str], None]] = None,
) -> Path:
    if env := os.environ.get("RVC_RMVPE_PATH"):
        p = Path(env)
        if p.exists():
            return p
    local_asset = Path(__file__).resolve().parents[2] / "assets" / "pretrained" / "rmvpe.pt"
    if local_asset.exists():
        return local_asset
    dest = pretrained_cache_dir() / "rmvpe.pt"
    if dest.exists() and dest.stat().st_size > 1_000_000:
        return dest
    return download_file(
        RMVPE_URL,
        dest,
        label="RMVPE pitch model",
        progress=progress,
    )


def _hz_to_mel(f_hz: np.ndarray) -> np.ndarray:
    # HTK mel scale matching librosa.filters.mel(..., htk=True)
    return 2595.0 * np.log10(1.0 + np.maximum(f_hz, 0.0) / 700.0)


def _mel_to_hz(mels: np.ndarray) -> np.ndarray:
    return 700.0 * (10.0 ** (mels / 2595.0) - 1.0)


def _htk_mel_filterbank(
    sr: int = 16000,
    n_fft: int = 1024,
    n_mels: int = 128,
    fmin: float = 30.0,
    fmax: float = 8000.0,
) -> np.ndarray:
    n_freqs = n_fft // 2 + 1
    fftfreqs = np.linspace(0.0, float(sr) / 2.0, n_freqs)
    min_mel = _hz_to_mel(np.array([fmin]))[0]
    max_mel = _hz_to_mel(np.array([fmax]))[0]
    mels = np.linspace(min_mel, max_mel, n_mels + 2)
    mel_f = _mel_to_hz(mels)

    fdiff = np.diff(mel_f)
    ramps = mel_f[:, None] - fftfreqs[None, :]
    weights = np.zeros((n_mels, n_freqs), dtype=np.float32)
    for i in range(n_mels):
        lower = -ramps[i] / fdiff[i]
        upper = ramps[i + 2] / fdiff[i + 1]
        weights[i] = np.maximum(0.0, np.minimum(lower, upper))
    enorm = 2.0 / (mel_f[2 : n_mels + 2] - mel_f[:n_mels])
    weights *= enorm[:, None]
    return weights.astype(np.float32)


class _BiGRU(nn.Module):
    def __init__(self, input_features: int, hidden_features: int, num_layers: int) -> None:
        super().__init__()
        self.gru = nn.GRU(
            input_features,
            hidden_features,
            num_layers=num_layers,
            batch_first=True,
            bidirectional=True,
        )

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        return self.gru(x)[0]


class _ConvBlockRes(nn.Module):
    def __init__(self, in_channels: int, out_channels: int, momentum: float = 0.01) -> None:
        super().__init__()
        self.conv = nn.Sequential(
            nn.Conv2d(in_channels, out_channels, 3, 1, 1, bias=False),
            nn.BatchNorm2d(out_channels, momentum=momentum),
            nn.ReLU(),
            nn.Conv2d(out_channels, out_channels, 3, 1, 1, bias=False),
            nn.BatchNorm2d(out_channels, momentum=momentum),
            nn.ReLU(),
        )
        if in_channels != out_channels:
            self.shortcut = nn.Conv2d(in_channels, out_channels, 1, 1, 0, bias=True)
            self.is_shortcut = True
        else:
            self.is_shortcut = False

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        out = self.conv(x)
        if self.is_shortcut:
            return out + self.shortcut(x)
        return out + x


class _ResEncoderBlock(nn.Module):
    def __init__(
        self,
        in_channels: int,
        out_channels: int,
        n_blocks: int = 4,
        momentum: float = 0.01,
    ) -> None:
        super().__init__()
        self.conv = nn.ModuleList(
            [_ConvBlockRes(in_channels, out_channels, momentum)]
            + [_ConvBlockRes(out_channels, out_channels, momentum) for _ in range(n_blocks - 1)]
        )
        self.pool = nn.AvgPool2d(kernel_size=(2, 2))

    def forward(self, x: torch.Tensor):
        for block in self.conv:
            x = block(x)
        return self.pool(x), x


class _Encoder(nn.Module):
    def __init__(
        self,
        in_channels: int,
        n_blocks: int,
        en_de_layers: int,
        momentum: float = 0.01,
    ) -> None:
        super().__init__()
        self.bn = nn.BatchNorm2d(in_channels, momentum=momentum)
        self.layers = nn.ModuleList()
        ch_in = in_channels
        ch_out = 16
        for _ in range(en_de_layers):
            self.layers.append(_ResEncoderBlock(ch_in, ch_out, n_blocks, momentum))
            ch_in = ch_out
            ch_out *= 2

    def forward(self, x: torch.Tensor):
        x = self.bn(x)
        skips = []
        for layer in self.layers:
            x, skip = layer(x)
            skips.append(skip)
        return x, skips


class _ResIntermediateBlock(nn.Module):
    def __init__(
        self,
        in_channels: int,
        out_channels: int,
        n_blocks: int = 4,
        momentum: float = 0.01,
    ) -> None:
        super().__init__()
        self.conv = nn.ModuleList(
            [_ConvBlockRes(in_channels, out_channels, momentum)]
            + [_ConvBlockRes(out_channels, out_channels, momentum) for _ in range(n_blocks - 1)]
        )

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        for block in self.conv:
            x = block(x)
        return x


class _Intermediate(nn.Module):
    def __init__(
        self,
        in_channels: int,
        out_channels: int,
        n_inters: int,
        n_blocks: int,
        momentum: float = 0.01,
    ) -> None:
        super().__init__()
        self.layers = nn.ModuleList(
            [_ResIntermediateBlock(in_channels, out_channels, n_blocks, momentum)]
            + [_ResIntermediateBlock(out_channels, out_channels, n_blocks, momentum) for _ in range(n_inters - 1)]
        )

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        for layer in self.layers:
            x = layer(x)
        return x


class _ResDecoderBlock(nn.Module):
    def __init__(
        self,
        in_channels: int,
        out_channels: int,
        n_blocks: int = 4,
        momentum: float = 0.01,
    ) -> None:
        super().__init__()
        self.conv1 = nn.Sequential(
            nn.ConvTranspose2d(in_channels, out_channels, (3, 3), stride=(2, 2), padding=(1, 1), output_padding=(1, 1), bias=False),
            nn.BatchNorm2d(out_channels, momentum=momentum),
            nn.ReLU(),
        )
        self.conv2 = nn.ModuleList(
            [_ConvBlockRes(out_channels * 2, out_channels, momentum)]
            + [_ConvBlockRes(out_channels, out_channels, momentum) for _ in range(n_blocks - 1)]
        )

    def forward(self, x: torch.Tensor, skip: torch.Tensor) -> torch.Tensor:
        x = self.conv1(x)
        x = torch.cat((x, skip), dim=1)
        for block in self.conv2:
            x = block(x)
        return x


class _Decoder(nn.Module):
    def __init__(
        self,
        in_channels: int,
        n_blocks: int,
        en_de_layers: int,
        momentum: float = 0.01,
    ) -> None:
        super().__init__()
        self.layers = nn.ModuleList()
        ch_in = in_channels
        for _ in range(en_de_layers):
            ch_out = ch_in // 2
            self.layers.append(_ResDecoderBlock(ch_in, ch_out, n_blocks, momentum))
            ch_in = ch_out

    def forward(self, x: torch.Tensor, skips: list[torch.Tensor]) -> torch.Tensor:
        for i, layer in enumerate(self.layers):
            x = layer(x, skips[-1 - i])
        return x


class _DeepUnet(nn.Module):
    def __init__(self) -> None:
        super().__init__()
        self.encoder = _Encoder(1, 4, 5, 0.01)
        self.intermediate = _Intermediate(256, 512, 4, 4, 0.01)
        self.decoder = _Decoder(512, 4, 5, 0.01)

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        x, skips = self.encoder(x)
        x = self.intermediate(x)
        return self.decoder(x, skips)


class _E2E(nn.Module):
    def __init__(self) -> None:
        super().__init__()
        self.unet = _DeepUnet()
        self.cnn = nn.Conv2d(16, 3, (3, 3), padding=(1, 1))
        self.fc = nn.Sequential(
            _BiGRU(384, 256, 1),
            nn.Linear(512, 360),
            nn.Dropout(0.25),
            nn.Sigmoid(),
        )

    def forward(self, mel: torch.Tensor, newest: Optional[int] = None) -> torch.Tensor:
        """Salience of every frame, or of the ``newest`` ones."""
        mel = mel.transpose(-1, -2).unsqueeze(1)
        x = self.cnn(self.unet(mel)).transpose(1, 2).flatten(-2)
        if newest is None:
            return self.fc(x)
        if hasattr(self, "head"):  # see fast.py
            return self.head(x, newest)
        return self.fc(x)[:, -newest:]


def _fuse_batchnorm(model: nn.Module) -> None:
    """Fold every conv + batch-norm pair into the conv.

    The result is the same; it only removes ~100 GPU calls per pitch request,
    which is a large share of the time on short live chunks.
    """
    for seq in [m for m in model.modules() if isinstance(m, nn.Sequential)]:
        for i in range(len(seq) - 1):
            conv, bn = seq[i], seq[i + 1]
            if isinstance(bn, nn.BatchNorm2d) and isinstance(conv, (nn.Conv2d, nn.ConvTranspose2d)):
                transpose = isinstance(conv, nn.ConvTranspose2d)
                seq[i] = fuse_conv_bn_eval(conv, bn, transpose=transpose)
                seq[i + 1] = nn.Identity()


class RMVPE:
    """Drop-in pure-PyTorch replacement for ``rmvpe.RMVPE``."""

    def __init__(
        self,
        model_path: Optional[str | Path] = None,
        is_half: bool = False,
        device: str = "cpu",
        progress: Optional[Callable[[float, str], None]] = None,
    ) -> None:
        path = Path(model_path) if model_path and Path(model_path).exists() else resolve_rmvpe_weights(progress=progress)
        self.device = device
        self.is_half = is_half and device == "cuda"

        ckpt = torch.load(str(path), map_location="cpu", weights_only=True)
        self.model = _E2E()
        self.model.load_state_dict(ckpt, strict=True)
        self.model = self.model.eval()
        _fuse_batchnorm(self.model)
        self.model = self.model.to(self.device)
        if self.is_half:
            self.model = self.model.half()
        if device == "cuda":
            from vomic_rvc._vendor.fast import accelerate_pitch

            accelerate_pitch(self.model)

        mel_basis = _htk_mel_filterbank(16000, 1024, 128, 30.0, 8000.0)
        self.mel_basis = torch.from_numpy(mel_basis).to(self.device)
        self.hann_window = torch.hann_window(1024).to(self.device)
        cents_mapping = 20 * np.arange(360) + 1997.3794084376191
        self.cents_mapping = np.pad(cents_mapping, (4, 4)).astype(np.float32)
        self.cents = torch.from_numpy(self.cents_mapping).to(self.device)
        self.around = torch.arange(9, device=self.device)

    @torch.no_grad()
    def _mel_spectrogram(self, audio: torch.Tensor) -> torch.Tensor:
        if audio.dim() == 1:
            audio = audio.unsqueeze(0)
        pad_len = 512
        # reflect pad fails when audio < pad_len (very tiny buffers); fall back to replicate
        mode = "reflect" if audio.shape[-1] > pad_len else "replicate"
        audio_p = F.pad(audio.float(), (pad_len, pad_len), mode=mode)
        stft = torch.stft(
            audio_p,
            n_fft=1024,
            hop_length=160,
            win_length=1024,
            window=self.hann_window,
            center=False,
            return_complex=True,
        )
        mag = torch.sqrt(stft.real.pow(2) + stft.imag.pow(2) + 1e-9)
        mel = torch.matmul(self.mel_basis, mag)
        return torch.log(torch.clamp(mel, min=1e-5))

    @torch.no_grad()
    def infer_from_audio(self, audio: np.ndarray, thred: float = 0.03) -> np.ndarray:
        x = torch.from_numpy(np.asarray(audio, dtype=np.float32)).to(self.device)
        mel = self._mel_spectrogram(x)
        n_frames = mel.shape[-1]
        n_pad = 32 * ((n_frames - 1) // 32 + 1) - n_frames
        if n_pad > 0:
            mel = F.pad(mel, (0, n_pad), mode="constant")
        if self.is_half:
            mel = mel.half()
        hidden = self.model(mel)[:, :n_frames].squeeze(0).float().cpu().numpy()
        return self._decode_cents(hidden, thred=thred)

    @torch.no_grad()
    def pitch(
        self, audio: torch.Tensor, thred: float = 0.03, newest: Optional[int] = None
    ) -> torch.Tensor:
        """Pitch in Hz (0 = unvoiced) without leaving the device.

        ``audio`` must hold ``160 * (32 * k - 1)`` samples, which gives exactly
        ``32 * k`` frames. Only the ``newest`` of them are returned, if given.
        """
        mel = self._mel_spectrogram(audio)
        salience = self.model(mel.half() if self.is_half else mel, newest).squeeze(0).float()
        peak, center = salience.max(dim=1, keepdim=True)
        near = center + self.around
        window = F.pad(salience, (4, 4)).gather(1, near)
        cents = (window * self.cents[near]).sum(dim=1) / window.sum(dim=1).clamp_min(1e-9)
        return torch.where(peak[:, 0] > thred, 10.0 * 2.0 ** (cents / 1200.0), torch.zeros_like(cents))

    def _decode_cents(self, salience: np.ndarray, thred: float) -> np.ndarray:
        center = np.argmax(salience, axis=1)
        salience_p = np.pad(salience, ((0, 0), (4, 4)))
        center += 4
        todo_sal = []
        todo_cen = []
        for idx in range(salience.shape[0]):
            c = int(center[idx])
            todo_sal.append(salience_p[idx, c - 4 : c + 5])
            todo_cen.append(self.cents_mapping[c - 4 : c + 5])
        sal_win = np.stack(todo_sal)
        cen_win = np.stack(todo_cen)
        dev = np.sum(sal_win * cen_win, axis=1) / np.maximum(np.sum(sal_win, axis=1), 1e-9)
        maxx = np.max(salience, axis=1)
        dev[maxx <= thred] = 0.0
        f0 = 10.0 * (2.0 ** (dev / 1200.0))
        f0[f0 == 10.0] = 0.0
        return f0.astype(np.float32)
