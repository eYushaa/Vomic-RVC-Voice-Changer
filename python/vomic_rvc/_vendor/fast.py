"""Drop-in GPU versions of the voice networks for very short live chunks.

A live chunk is so small that the GPU spends its time on starting thousands of
tiny operations, not on arithmetic. More than half of those were memory-layout
conversions: cuDNN's half-precision convolutions work on channels-last data and
convert every channels-first input there and every result back.

The modules here take the trained weights of the regular ones and compute the
same thing with data kept channels-last throughout, 1-D convolutions expressed
as 2-D ones of height 1, and constant parts (speaker conditioning, relative
position tables, channel flips) folded into the weights beforehand.

Only used on CUDA. The regular modules remain the reference and serve the CPU.
"""

from __future__ import annotations

import math
from functools import partial

import torch
from torch import nn
from torch.nn import functional as F

LAST = torch.channels_last


def _conv2d(conv: nn.Module) -> nn.Module:
    """A 1-D (transposed) convolution as a channels-last 2-D one of height 1."""
    cls = nn.ConvTranspose2d if isinstance(conv, nn.ConvTranspose1d) else nn.Conv2d
    new = cls(
        conv.in_channels, conv.out_channels, (1, conv.kernel_size[0]),
        stride=(1, conv.stride[0]), padding=(0, conv.padding[0]),
        dilation=(1, conv.dilation[0]), groups=conv.groups,
        bias=conv.bias is not None, device="meta",
    )
    weight = conv.weight.detach().unsqueeze(2).contiguous(memory_format=LAST)
    new.weight = nn.Parameter(weight, requires_grad=False)
    if conv.bias is not None:
        new.bias = nn.Parameter(conv.bias.detach().clone(), requires_grad=False)
    return new


def _linear(*convs: nn.Module) -> nn.Linear:
    """Convolutions of width 1 (or linear layers) as one linear layer whose
    outputs are concatenated."""
    weights = [c.weight.detach().flatten(1) for c in convs]
    weight = torch.cat(weights)
    new = nn.Linear(weight.shape[1], weight.shape[0], device="meta")
    new.weight = nn.Parameter(weight.contiguous(), requires_grad=False)
    new.bias = nn.Parameter(torch.cat([c.bias.detach() for c in convs]), requires_grad=False)
    return new


def _along_time(conv: nn.Module, x: torch.Tensor) -> torch.Tensor:
    """Run a :func:`_conv2d` on (1, time, channels) data without copying it."""
    return conv(x.unsqueeze(1).permute(0, 3, 1, 2)).permute(0, 2, 3, 1).squeeze(1)


_side_streams: list = []


def side_by_side(*jobs) -> list:  # type: ignore[no-untyped-def]
    """Results of independent jobs, which the GPU may run at the same time.

    One of these jobs alone leaves most of the GPU idle. Only inside a recorded
    program; otherwise the jobs simply run one after the other.
    """
    if not torch.cuda.is_available() or not torch.cuda.is_current_stream_capturing():
        return [job() for job in jobs]
    while len(_side_streams) < len(jobs) - 1:
        _side_streams.append(torch.cuda.Stream())
    main, sides = torch.cuda.current_stream(), _side_streams[: len(jobs) - 1]
    for side in sides:
        side.wait_stream(main)
    results = [None] * len(jobs)
    for i, side in enumerate(sides):
        with torch.cuda.stream(side):
            results[i + 1] = jobs[i + 1]()
    results[0] = jobs[0]()
    for side in sides:
        main.wait_stream(side)
    return results


# --------------------------------------------------------------------------- #
# Synthesizer
# --------------------------------------------------------------------------- #


class _RelativePositions:
    """Which embedding belongs to every (from, to) pair of frames; shared by
    all layers. Index ``2 * reach + 1`` stands for "outside the window"."""

    def __init__(self, reach: int) -> None:
        self.reach = reach
        self._known: dict = {}

    def table(self, frames: int, device) -> torch.Tensor:  # type: ignore[no-untyped-def]
        # Entries are never dropped: recorded GPU programs read them.
        found = self._known.get(frames)
        if found is None:
            at = torch.arange(frames, device=device)
            away = at[None, :] - at[:, None] + self.reach
            far = 2 * self.reach + 1
            found = torch.where((away < 0) | (away >= far), far, away)[None]
            if frames <= 512:  # live chunks; whole recordings are one-offs
                self._known[frames] = found
        return found


class _FastAttention(nn.Module):
    def __init__(self, att) -> None:  # type: ignore[no-untyped-def]
        super().__init__()
        self.heads, self.width = att.n_heads, att.k_channels
        self.qkv = _linear(att.conv_q, att.conv_k, att.conv_v)
        self.out = _linear(att.conv_o)
        # The spare zero row is what frames outside the window get.
        self.rel_k = F.pad(att.emb_rel_k.detach()[0], (0, 0, 0, 1)).T.contiguous()
        self.rel_v = F.pad(att.emb_rel_v.detach()[0], (0, 0, 0, 1))

    def forward(self, x: torch.Tensor, away: torch.Tensor) -> torch.Tensor:
        frames = x.shape[1]
        q, k, v = (
            self.qkv(x)[0].view(frames, 3, self.heads, self.width).permute(1, 2, 0, 3).unbind(0)
        )
        q = q / math.sqrt(self.width)
        away = away.expand(self.heads, -1, -1)
        near = torch.matmul(q, self.rel_k).gather(2, away)
        weight = torch.baddbmm(near, q, k.transpose(1, 2)).softmax(dim=-1)
        bins = weight.new_zeros(self.heads, frames, len(self.rel_v)).scatter_add_(2, away, weight)
        mixed = torch.matmul(bins, self.rel_v).baddbmm(weight, v)
        return self.out(mixed.transpose(0, 1).reshape(1, frames, -1))


class FastTextEncoder(nn.Module):
    def __init__(self, enc) -> None:  # type: ignore[no-untyped-def]
        super().__init__()
        self.out_channels = enc.out_channels
        self.scale = math.sqrt(enc.hidden_channels)
        self.phone = _linear(enc.emb_phone)
        self.pitch = getattr(enc, "emb_pitch", None)
        body = enc.encoder
        self.attention = nn.ModuleList([_FastAttention(a) for a in body.attn_layers])
        self.positions = _RelativePositions(body.attn_layers[0].window_size)
        self.norm_1 = body.norm_layers_1
        self.norm_2 = body.norm_layers_2
        self.ffn = nn.ModuleList()
        for f in body.ffn_layers:
            pair = nn.ModuleList([_conv2d(f.conv_1), _conv2d(f.conv_2)])
            for conv in pair:
                conv.padding = (0, conv.kernel_size[1] // 2)
            self.ffn.append(pair)
        self.proj = _linear(enc.proj)

    def forward(self, phone, pitch, lengths):  # type: ignore[no-untyped-def]
        x = self.phone(phone)
        if pitch is not None:
            x = x + self.pitch(pitch)
        x = F.leaky_relu(x * self.scale, 0.1)
        away = self.positions.table(x.shape[1], x.device)
        for i, attention in enumerate(self.attention):
            a, b = self.norm_1[i], self.norm_2[i]
            x = F.layer_norm(x + attention(x, away), (a.channels,), a.gamma, a.beta, a.eps)
            widen, narrow = self.ffn[i]
            y = _along_time(narrow, F.relu(_along_time(widen, x)))
            x = F.layer_norm(x + y, (b.channels,), b.gamma, b.beta, b.eps)
        mean, logs = self.proj(x).transpose(1, 2).split(self.out_channels, dim=1)
        # Every frame is valid; a scalar 1 broadcasts like the mask would.
        return mean, logs, torch.ones(1, 1, 1, device=x.device, dtype=x.dtype)


class _FastCoupling(nn.Module):
    """One flow step. ``mirrored`` folds the channel flip before it into the
    weights, so the halves are never moved."""

    def __init__(self, layer, g: torch.Tensor, mirrored: bool) -> None:  # type: ignore[no-untyped-def]
        super().__init__()
        self.pre, self.post = _linear(layer.pre), _linear(layer.post)
        if mirrored:
            self.pre.weight.data = self.pre.weight.data.flip(1).contiguous()
            self.post.weight.data = self.post.weight.data.flip(0).contiguous()
            self.post.bias.data = self.post.bias.data.flip(0).contiguous()
        wn = layer.enc
        self.width = wn.hidden_channels
        self.inside = nn.ModuleList([_conv2d(c) for c in wn.in_layers])
        self.across = nn.ModuleList([_linear(c) for c in wn.res_skip_layers])
        # Speaker conditioning is constant: it belongs in the bias.
        cond = wn.cond_layer(g).flatten().split(2 * self.width)
        for conv, extra in zip(self.inside, cond):
            conv.bias.data = conv.bias.data + extra

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        h, skip = self.pre(x), None
        last = len(self.inside) - 1
        for i, (conv, mix) in enumerate(zip(self.inside, self.across)):
            a, b = _along_time(conv, h).split(self.width, dim=2)
            y = mix(torch.tanh(a) * torch.sigmoid(b))
            if i < last:
                step, y = y.split(self.width, dim=2)
                h = h + step
            skip = y if skip is None else skip + y
        return self.post(skip)


class FastFlow(nn.Module):
    """The inverse flow for a fixed speaker."""

    def __init__(self, flow, g: torch.Tensor) -> None:  # type: ignore[no-untyped-def]
        super().__init__()
        layers = list(reversed(list(flow.flows)[0::2]))
        if len(layers) % 2:
            raise ValueError("expected an even number of flow steps")
        self.steps = nn.ModuleList(
            [_FastCoupling(layer, g, mirrored=i % 2 == 0) for i, layer in enumerate(layers)]
        )
        #: How many frames before (and after) a frame have a say in it.
        self.reach = sum(
            conv.dilation[1] * (conv.kernel_size[1] - 1) // 2
            for step in self.steps
            for conv in step.inside
        )

    def forward(self, x, x_mask, g=None, reverse=True):  # type: ignore[no-untyped-def]
        a, b = x.transpose(1, 2).chunk(2, dim=2)
        for i, step in enumerate(self.steps):
            if i % 2 == 0:
                a = a - step(b)
            else:
                b = b - step(a)
        return torch.cat([a, b], dim=2).transpose(1, 2)


class FastGenerator(nn.Module):
    """NSF-HiFiGAN / HiFiGAN decoder on (1, channels, 1, time) data."""

    def __init__(self, dec, g: torch.Tensor) -> None:  # type: ignore[no-untyped-def]
        super().__init__()
        self.source = getattr(dec, "m_source", None)
        self.upp = getattr(dec, "upp", 0)
        self.pre = _conv2d(dec.conv_pre)
        if hasattr(dec, "cond"):
            self.pre.bias.data = self.pre.bias.data + dec.cond(g).flatten()
        self.ups = nn.ModuleList([_conv2d(c) for c in dec.ups])
        self.inject = nn.ModuleList([_conv2d(c) for c in getattr(dec, "noise_convs", [])])
        self.blocks = nn.ModuleList()
        for block in dec.resblocks:
            if hasattr(block, "convs1"):
                pairs = [[_conv2d(a), _conv2d(b)] for a, b in zip(block.convs1, block.convs2)]
            else:
                pairs = [[_conv2d(a)] for a in block.convs]
            self.blocks.append(nn.ModuleList([nn.ModuleList(p) for p in pairs]))
        self.per_stage = len(self.blocks) // len(self.ups)
        self.post = _conv2d(dec.conv_post)

    def forward(self, x, f0=None, g=None, phase=0.0, grain=None):  # type: ignore[no-untyped-def]
        wave = None
        if self.source is not None:
            wave = self.source(f0, self.upp, phase, grain)[0].transpose(1, 2).unsqueeze(2)
        x = self.pre(x.unsqueeze(2).contiguous(memory_format=LAST))
        for i, up in enumerate(self.ups):
            x = up(F.leaky_relu(x, 0.1))
            if wave is not None:
                x = x + self.inject[i](wave)
            blocks = self.blocks[i * self.per_stage : (i + 1) * self.per_stage]
            parts = side_by_side(*[partial(self._block, block, x) for block in blocks])
            x = sum(parts[1:], parts[0]) / self.per_stage
        return torch.tanh(self.post(F.leaky_relu(x))).squeeze(2)

    @staticmethod
    def _block(block, y: torch.Tensor) -> torch.Tensor:  # type: ignore[no-untyped-def]
        for convs in block:
            step = y
            for conv in convs:
                step = conv(F.leaky_relu(step, 0.1))
            y = y + step
        return y


@torch.no_grad()
def accelerate_synthesizer(net) -> None:  # type: ignore[no-untyped-def]
    """Swap the parts of a loaded synthesizer (weight norm removed) in place.

    The app always speaks as speaker 0, so that conditioning is baked in.
    """
    speaker = torch.zeros(1, dtype=torch.long, device=net.emb_g.weight.device)
    g = net.emb_g(speaker).unsqueeze(-1)
    parts = FastTextEncoder(net.enc_p), FastFlow(net.flow, g), FastGenerator(net.dec, g)
    net.enc_p, net.flow, net.dec = (part.eval() for part in parts)


# --------------------------------------------------------------------------- #
# ContentVec
# --------------------------------------------------------------------------- #


class _FastFeatureExtractor(nn.Module):
    def __init__(self, extractor) -> None:  # type: ignore[no-untyped-def]
        super().__init__()
        self.convs = nn.ModuleList([_conv2d(layer.conv) for layer in extractor.conv_layers])
        norm = extractor.conv_layers[0].layer_norm
        self.eps = norm.eps
        self.gain = norm.weight.detach().view(1, -1, 1, 1)
        self.bias = norm.bias.detach().view(1, -1, 1, 1)

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        x = x[:, None, None, :].contiguous(memory_format=LAST)
        for i, conv in enumerate(self.convs):
            x = conv(x)
            if i == 0:  # every channel normalised over time
                var, mean = torch.var_mean(x.float(), dim=(2, 3), correction=0, keepdim=True)
                gain = self.gain * (var + self.eps).rsqrt()
                x = torch.addcmul((self.bias - mean * gain).to(x), x, gain.to(x))
            x = F.gelu(x)
        return x.squeeze(2)


class _FastPosition(nn.Module):
    """The 128-wide convolution in 16 groups as one batched matrix product;
    cuDNN runs the groups one after the other."""

    def __init__(self, embed) -> None:  # type: ignore[no-untyped-def]
        super().__init__()
        conv = embed.conv
        self.groups, self.width = conv.groups, conv.kernel_size[0]
        self.pad = conv.padding[0]
        outputs = conv.out_channels // conv.groups
        self.weight = (
            conv.weight.detach().reshape(self.groups, outputs, -1).transpose(1, 2).contiguous()
        )
        self.bias = conv.bias.detach()

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        # The last output is dropped.
        return self.frames(F.pad(x[0].T, (self.pad, self.pad - 1)), x.shape[1])

    def frames(self, wide: torch.Tensor, frames: int) -> torch.Tensor:
        parts = wide.view(self.groups, -1, wide.shape[1]).unfold(2, self.width, 1)
        flat = parts.transpose(1, 2).reshape(self.groups, frames, -1)
        y = torch.bmm(flat, self.weight).transpose(0, 1).reshape(1, frames, -1)
        return F.gelu(y + self.bias)


class _FastContentAttention(nn.Module):
    def __init__(self, att) -> None:  # type: ignore[no-untyped-def]
        super().__init__()
        self.heads = att.num_heads
        self.qkv = _linear(att.q_proj, att.k_proj, att.v_proj)
        self.out = att.out_proj

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        batch, frames, width = x.shape
        q, k, v = self.qkv(x).view(batch, frames, 3, self.heads, -1).permute(2, 0, 3, 1, 4)
        mixed = F.scaled_dot_product_attention(q, k, v)
        return self.out(mixed.transpose(1, 2).reshape(batch, frames, width))


@torch.no_grad()
def accelerate_content_encoder(model) -> None:  # type: ignore[no-untyped-def]
    """Swap the parts of a loaded ContentVec encoder in place."""
    model.feature_extractor = _FastFeatureExtractor(model.feature_extractor).eval()
    model.encoder.pos_conv_embed = _FastPosition(model.encoder.pos_conv_embed).eval()
    accelerate_attention(model.encoder.layers)


@torch.no_grad()
def accelerate_attention(layers) -> None:  # type: ignore[no-untyped-def]
    for layer in layers:
        layer.attention = _FastContentAttention(layer.attention).eval()


class RollingContent(nn.Module):
    """The content encoder for a window that moves on by 20 ms per call.

    Hearing two seconds afresh every time is mostly repetition. This one keeps
    what it worked out before and only processes

    * the audio that is new (or was mirrored last time), in the convolutions,
    * the newest ``recent`` frames, in the transformer. These still attend to
      the whole window, whose older frames are remembered as they were when
      they had left the recent part. By then over half a second of what came
      after them was known, so they would hardly change any more. The oldest
      ``EDGE`` frames are done again too: the encoder marks the start of what
      it hears, and that mark has to stay at the start of the window.

    ``forward(audio, whole=True)`` computes everything and starts the memory.
    """

    EDGE = 4
    HOP, REACH = 320, 400  # samples per frame, and heard by one frame

    def __init__(self, model, samples: int, layers: int, recent: int, mirrored: int) -> None:  # type: ignore[no-untyped-def]
        super().__init__()
        #: Frames whose audio reaches into the ``mirrored`` samples, plus the new one.
        self.fresh = mirrored // self.HOP + 1
        self.front = model.feature_extractor
        self.project = model.feature_projection
        self.position = model.encoder.pos_conv_embed
        self.norm = model.encoder.layer_norm
        self.layers = model.encoder.layers[:layers]
        self.frames = (samples - self.REACH) // self.HOP + 1
        self.recent = min(recent, self.frames)
        weight = self.project.projection.weight
        width, self.dtype = weight.shape[0], weight.dtype
        self.first = self.front.convs[0].weight.float()
        channels = self.first.shape[0]
        self.per_block = self.HOP // 5  # outputs of the first convolution per frame
        like = {"device": weight.device}
        self.sums = torch.zeros(2, self.frames + 1, channels, **like)
        self.inputs = torch.zeros(self.frames, width, dtype=self.dtype, **like)
        self.pairs = torch.zeros(layers, self.frames, 2 * width, dtype=self.dtype, **like)

    def forward(self, audio: torch.Tensor, whole: bool) -> torch.Tensor:
        """Content features of the newest frames (all with ``whole``)."""
        fresh = self.frames if whole else self.fresh
        recent = self.frames if whole else self.recent
        x = self._inputs(audio, fresh)
        pad, edge = self.position.pad, 0 if whole else self.EDGE
        wide = F.pad(x.T, (pad, pad - 1))
        place = self.position.frames(wide[:, self.frames - recent :], recent)
        if edge:
            place = torch.cat([self.position.frames(wide[:, : edge + 2 * pad - 1], edge), place], 1)
            x = torch.cat([x[:edge], x[-recent:]])
        x = self.norm(x[-(edge + recent) :][None] + place)
        old = self.frames - recent
        for layer, memory in zip(self.layers, self.pairs):
            q, pairs = layer.attention.qkv(x)[0].split([x.shape[2], 2 * x.shape[2]], dim=1)
            if old:
                pairs = torch.cat([pairs[:edge], memory[edge + 1 : old + 1], pairs[edge:]])
            memory.copy_(pairs)
            x = layer.layer_norm(x + self._attend(layer.attention, q, pairs))
            x = layer.final_layer_norm(x + layer.feed_forward(x))
        return x[0, edge:]

    def _attend(self, attention, q: torch.Tensor, pairs: torch.Tensor) -> torch.Tensor:  # type: ignore[no-untyped-def]
        heads = attention.heads
        q = q.view(1, len(q), heads, -1).transpose(1, 2)
        k, v = pairs.view(1, len(pairs), 2, heads, -1).permute(2, 0, 3, 1, 4)
        mixed = F.scaled_dot_product_attention(q, k, v)
        return attention.out(mixed.transpose(1, 2).reshape(1, q.shape[2], -1))

    def _inputs(self, audio: torch.Tensor, fresh: int) -> torch.Tensor:
        """What enters the transformer, for the whole window."""
        # The audio itself is not normalised: the first convolution's outputs
        # are, and the only trace of it there is the size of ``eps``.
        scale = audio.var(correction=0) + 1e-5
        start = (self.frames - fresh) * self.HOP
        y = F.conv2d(audio[None, None, None, start:], self.first, stride=(1, 5))[0, :, 0].T
        padded = F.pad(y, (0, 0, 0, (fresh + 1) * self.per_block - len(y)))
        blocks = padded.view(fresh + 1, self.per_block, -1)
        sums = torch.stack([blocks.sum(dim=1), blocks.square().sum(dim=1)])
        if fresh < self.frames:
            sums = torch.cat([self.sums[:, 1 : self.frames - fresh + 1], sums], dim=1)
        self.sums.copy_(sums)
        count = (len(audio) - 10) // 5 + 1
        mean, square = sums.sum(dim=1) / count
        gain = self.front.gain.flatten() / (
            (square - mean**2).clamp_min(0) + self.front.eps * scale
        ).sqrt()
        y = F.gelu(((y - mean) * gain + self.front.bias.flatten()).to(self.dtype))
        y = y.T[None, :, None].contiguous(memory_format=LAST)
        for conv in self.front.convs[1:]:
            y = F.gelu(conv(y))
        x = self.project(y[0, :, 0].T)
        if fresh < self.frames:
            x = torch.cat([self.inputs[1 : self.frames - fresh + 1], x])
        self.inputs.copy_(x)
        return x


# --------------------------------------------------------------------------- #
# RMVPE
# --------------------------------------------------------------------------- #


class _ConvRelu(nn.Module):
    """Convolution and ReLU as a single GPU operation."""

    def __init__(self, conv: nn.Conv2d) -> None:
        super().__init__()
        self.weight = conv.weight.detach().contiguous(memory_format=LAST)
        self.bias = conv.bias.detach()
        self.args = (conv.stride, conv.padding, conv.dilation, conv.groups)

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        return torch.cudnn_convolution_relu(x, self.weight, self.bias, *self.args)


class _FastPitchHead(nn.Module):
    """The recurrent end of RMVPE, for the newest frames only.

    Going backwards in time it starts at the newest frame, so the older ones
    need not be visited. The two directions run side by side.
    """

    def __init__(self, fc: nn.Sequential) -> None:
        super().__init__()
        both = fc[0].gru
        self.ahead, self.back = (
            nn.GRU(both.input_size, both.hidden_size, batch_first=True) for _ in range(2)
        )
        for gru, suffix in ((self.ahead, ""), (self.back, "_reverse")):
            for name in ("weight_ih_l0", "weight_hh_l0", "bias_ih_l0", "bias_hh_l0"):
                getattr(gru, name).data = getattr(both, name + suffix).detach().clone()
            gru.flatten_parameters()
        self.out = fc[1]

    def forward(self, x: torch.Tensor, newest: int) -> torch.Tensor:
        ahead, back = side_by_side(
            lambda: self.ahead(x)[0][:, -newest:],
            lambda: self.back(x[:, -newest:].flip(1))[0].flip(1),
        )
        return torch.sigmoid(self.out(torch.cat([ahead, back], dim=2)))


@torch.no_grad()
def accelerate_pitch(model: nn.Module) -> None:
    """Channels-last RMVPE with convolution + ReLU joined, in place. Expects
    the batch norms to be folded into the convolutions already."""
    model.to(memory_format=LAST)
    for seq in [m for m in model.modules() if isinstance(m, nn.Sequential)]:
        for i in range(len(seq) - 2):
            plain = type(seq[i]) is nn.Conv2d and isinstance(seq[i + 1], nn.Identity)
            if plain and isinstance(seq[i + 2], nn.ReLU):
                seq[i] = _ConvRelu(seq[i])
                seq[i + 2] = nn.Identity()
    model.head = _FastPitchHead(model.fc).to(model.fc[1].weight)
