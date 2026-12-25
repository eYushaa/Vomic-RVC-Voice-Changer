"""Pure-PyTorch ContentVec / HuBERT content encoder for Vomic RVC.

Implements the standard 7-layer CNN + 12-layer Transformer HuBERT / ContentVec
architecture matching ``lengyue233/content-vec-best`` (``pytorch_model.bin``)
without external ``fairseq`` or ``transformers`` packages.

All checkpoints are loaded strictly via ``torch.load(..., weights_only=True)``.
"""

from __future__ import annotations

import os
import urllib.request
import warnings
from pathlib import Path
from typing import Callable, Optional

import torch
from torch import nn
from torch.nn import functional as F

try:
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        from torch.nn.utils import remove_weight_norm, weight_norm as _torch_weight_norm
except Exception:  # pragma: no cover
    from torch.nn.utils import remove_weight_norm, weight_norm as _torch_weight_norm


CONTENTVEC_URL = (
    "https://huggingface.co/lengyue233/content-vec-best/resolve/main/pytorch_model.bin"
)


def pretrained_cache_dir() -> Path:
    """Resolve the persistent pretrained weights cache directory."""
    if env := os.environ.get("VOMIC_PRETRAINED_DIR"):
        p = Path(env)
    elif os.name == "nt":
        base = os.environ.get("APPDATA") or str(Path.home() / "AppData" / "Roaming")
        p = Path(base) / "vomic" / "Vomic" / "data" / "models" / "pretrained"
    else:
        base = os.environ.get("XDG_DATA_HOME") or str(Path.home() / ".local" / "share")
        p = Path(base) / "vomic" / "models" / "pretrained"
    p.mkdir(parents=True, exist_ok=True)
    return p


def download_file(
    url: str,
    dest: Path,
    *,
    label: str,
    progress: Optional[Callable[[float, str], None]] = None,
) -> Path:
    """Atomically download ``url`` to ``dest`` reporting progress cleanly."""
    dest.parent.mkdir(parents=True, exist_ok=True)
    tmp = dest.with_suffix(dest.suffix + ".part")
    req = urllib.request.Request(url, headers={"User-Agent": "Vomic/0.1"})
    try:
        with urllib.request.urlopen(req, timeout=120) as resp, open(tmp, "wb") as out:
            total = int(resp.headers.get("Content-Length") or 0)
            read = 0
            while True:
                chunk = resp.read(512 * 1024)
                if not chunk:
                    break
                out.write(chunk)
                read += len(chunk)
                if progress is not None and total > 0:
                    progress(min(1.0, read / total), f"downloading {label} ({read // 1_048_576}/{max(1, total // 1_048_576)} MB)")
        os.replace(tmp, dest)
        return dest
    except Exception as exc:
        try:
            if tmp.exists():
                tmp.unlink()
        except Exception:
            pass
        raise RuntimeError(f"failed downloading {label}: {exc}") from exc


def resolve_contentvec_weights(
    progress: Optional[Callable[[float, str], None]] = None,
) -> Path:
    if env := os.environ.get("RVC_HUBERT_PATH"):
        p = Path(env)
        if p.exists():
            return p
    local_asset = Path(__file__).resolve().parents[2] / "assets" / "pretrained" / "contentvec_base.bin"
    if local_asset.exists():
        return local_asset
    dest = pretrained_cache_dir() / "contentvec_base.bin"
    if dest.exists() and dest.stat().st_size > 1_000_000:
        return dest
    return download_file(
        CONTENTVEC_URL,
        dest,
        label="ContentVec encoder",
        progress=progress,
    )


class _ConvNormLayer(nn.Module):
    def __init__(self, in_c: int, out_c: int, k: int, s: int, use_gn: bool) -> None:
        super().__init__()
        self.conv = nn.Conv1d(in_c, out_c, k, stride=s, bias=False)
        # HuBERT-base / ContentVec use ``feat_extract_norm="group"``: the first
        # layer is normalised per channel *over time* (GroupNorm with one group
        # per channel). The checkpoint key is called ``layer_norm``, but a real
        # LayerNorm here silently yields wrong content features.
        self.layer_norm = nn.GroupNorm(out_c, out_c, eps=1e-5) if use_gn else None

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        x = self.conv(x)
        if self.layer_norm is not None:
            x = self.layer_norm(x)
        return F.gelu(x)


class _FeatureExtractor(nn.Module):
    def __init__(self) -> None:
        super().__init__()
        specs = [
            (1, 512, 10, 5, True),
            (512, 512, 3, 2, False),
            (512, 512, 3, 2, False),
            (512, 512, 3, 2, False),
            (512, 512, 3, 2, False),
            (512, 512, 2, 2, False),
            (512, 512, 2, 2, False),
        ]
        self.conv_layers = nn.ModuleList(
            [_ConvNormLayer(ic, oc, k, s, gn) for ic, oc, k, s, gn in specs]
        )

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        x = x.unsqueeze(1)
        for layer in self.conv_layers:
            x = layer(x)
        return x


class _FeatureProjection(nn.Module):
    def __init__(self) -> None:
        super().__init__()
        self.layer_norm = nn.LayerNorm(512, eps=1e-5)
        self.projection = nn.Linear(512, 768)

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        x = self.layer_norm(x)
        return self.projection(x)


class _PositionalConvEmbedding(nn.Module):
    def __init__(self) -> None:
        super().__init__()
        conv = nn.Conv1d(768, 768, kernel_size=128, padding=64, groups=16)
        with warnings.catch_warnings():
            warnings.simplefilter("ignore")
            self.conv = _torch_weight_norm(conv, name="weight", dim=2)

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        x = x.transpose(1, 2)
        x = self.conv(x)[:, :, :-1]
        x = F.gelu(x)
        return x.transpose(1, 2)


class _Attention(nn.Module):
    def __init__(self, dim: int = 768, num_heads: int = 12) -> None:
        super().__init__()
        self.num_heads = num_heads
        self.head_dim = dim // num_heads
        self.k_proj = nn.Linear(dim, dim)
        self.v_proj = nn.Linear(dim, dim)
        self.q_proj = nn.Linear(dim, dim)
        self.out_proj = nn.Linear(dim, dim)

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        bsz, seq_len, dim = x.size()
        q, k, v = (
            proj(x).view(bsz, seq_len, self.num_heads, self.head_dim).transpose(1, 2)
            for proj in (self.q_proj, self.k_proj, self.v_proj)
        )
        out = F.scaled_dot_product_attention(q, k, v)
        out = out.transpose(1, 2).reshape(bsz, seq_len, dim)
        return self.out_proj(out)


class _FeedForward(nn.Module):
    def __init__(self, dim: int = 768, ffn_dim: int = 3072) -> None:
        super().__init__()
        self.intermediate_dense = nn.Linear(dim, ffn_dim)
        self.output_dense = nn.Linear(ffn_dim, dim)

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        return self.output_dense(F.gelu(self.intermediate_dense(x)))


class _EncoderLayer(nn.Module):
    def __init__(self) -> None:
        super().__init__()
        self.attention = _Attention()
        self.layer_norm = nn.LayerNorm(768, eps=1e-5)
        self.feed_forward = _FeedForward()
        self.final_layer_norm = nn.LayerNorm(768, eps=1e-5)

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        x = self.layer_norm(x + self.attention(x))
        x = self.final_layer_norm(x + self.feed_forward(x))
        return x


class _Encoder(nn.Module):
    def __init__(self, n_layers: int = 12) -> None:
        super().__init__()
        self.pos_conv_embed = _PositionalConvEmbedding()
        self.layer_norm = nn.LayerNorm(768, eps=1e-5)
        self.layers = nn.ModuleList([_EncoderLayer() for _ in range(n_layers)])

    def forward(self, x: torch.Tensor, max_layers: int = 12) -> torch.Tensor:
        x = x + self.pos_conv_embed(x)
        x = self.layer_norm(x)
        for layer in self.layers[:max_layers]:
            x = layer(x)
        return x


class ContentVecEncoder(nn.Module):
    """HuggingFace-compatible ContentVec-best wrapper exposing ``extract_features``."""

    def __init__(self) -> None:
        super().__init__()
        self.masked_spec_embed = nn.Parameter(torch.empty(768))
        self.feature_extractor = _FeatureExtractor()
        self.feature_projection = _FeatureProjection()
        self.encoder = _Encoder(12)
        self.final_proj = nn.Linear(768, 256)

    @torch.no_grad()
    def extract_features(
        self,
        source: torch.Tensor,
        *,
        output_layer: int = 12,
        use_final_proj: bool = False,
    ) -> torch.Tensor:
        if source.dim() == 1:
            source = source.unsqueeze(0)
        # Normalise to unit variance like fairseq/RVC AudioProcessor
        source = F.layer_norm(source.float(), source.shape[1:])
        source = source.to(dtype=self.feature_projection.projection.weight.dtype)

        x = self.feature_extractor(source).transpose(1, 2)
        x = self.feature_projection(x)
        x = self.encoder(x, max_layers=output_layer)
        if use_final_proj:
            x = self.final_proj(x)
        return x


def load_hubert(
    device: str = "cpu",
    *,
    is_half: bool = False,
    progress: Optional[Callable[[float, str], None]] = None,
) -> ContentVecEncoder:
    """Load ContentVec weights strictly with ``weights_only=True``."""
    weights_path = resolve_contentvec_weights(progress=progress)
    ckpt = torch.load(str(weights_path), map_location="cpu", weights_only=True)
    model = ContentVecEncoder()
    model.load_state_dict(ckpt, strict=True)
    try:
        remove_weight_norm(model.encoder.pos_conv_embed.conv)
    except Exception:
        pass
    model = model.to(device).eval()
    if is_half and device == "cuda":
        model = model.half()
    if device == "cuda":
        from vomic_rvc._vendor.fast import accelerate_content_encoder

        accelerate_content_encoder(model)
    return model


#: What `load_live_hubert` changes in the encoder's transformer.
LIVE_CHANGES = Path(__file__).resolve().parents[1] / "assets" / "live_content.pt"


def load_live_hubert(base: ContentVecEncoder, path: Path = LIVE_CHANGES) -> Optional[ContentVecEncoder]:
    """The encoder for live audio, which ends in the middle of a sound.

    ContentVec was trained on whole recordings and judges the newest frames
    badly, because it cannot hear how they go on. This one was trained to say
    at that point what ContentVec says once it has heard the rest, and to guess
    the 20 ms after it (see ``scripts/train_live_content.py``). The changes are
    stored as low-rank matrices. Everything but the transformer layers is shared with
    ``base``. Returns ``None`` if the changes are not there.
    """
    if not path.exists():
        return None
    changes = torch.load(str(path), map_location="cpu", weights_only=True)
    weights = torch.load(
        str(resolve_contentvec_weights()), map_location="cpu", weights_only=True, mmap=True
    )
    like = base.feature_projection.projection.weight
    model = ContentVecEncoder()
    layers = model.encoder.layers
    state = {}
    for name in layers.state_dict():
        change = changes["content"][name]
        if isinstance(change, (tuple, list)):
            left, right = (part.to(like.device).float() for part in change)
            change = left @ right
        original = weights[f"encoder.layers.{name}"].to(like.device).float()
        state[name] = original + change.to(like.device).float()
    layers.load_state_dict(state, strict=True, assign=True)
    layers.to(device=like.device, dtype=like.dtype)
    if like.device.type == "cuda":
        from vomic_rvc._vendor.fast import accelerate_attention

        accelerate_attention(layers)
    model.feature_extractor = base.feature_extractor
    model.feature_projection = base.feature_projection
    model.encoder.pos_conv_embed = base.encoder.pos_conv_embed
    model.encoder.layer_norm = base.encoder.layer_norm
    model.final_proj = base.final_proj
    model.masked_spec_embed = base.masked_spec_embed
    return model.eval()
