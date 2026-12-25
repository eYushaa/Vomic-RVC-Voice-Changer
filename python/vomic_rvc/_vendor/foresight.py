"""Pitch at the edge of live audio.

A pitch tracker hears half of its window before a frame and half after it. The
newest frames have no "after", so they come late in a glide and miss where the
voice starts and stops. This small network corrects them from their course and
from the content features, and goes on for the frames synthesized beyond the
newest one.
"""

from __future__ import annotations

from pathlib import Path
from typing import Optional

import torch
from torch import nn


class PitchAhead(nn.Module):
    PAST = 23  # frames (10 ms) of measured pitch it looks at
    CONTENT = 16  # content frames (20 ms), the last four of which lie in the future
    REDONE = 8  # newest measured frames it replaces
    AHEAD = 8  # frames it adds

    def __init__(self, width: int = 384, narrow: int = 48) -> None:
        super().__init__()
        self.tone = nn.Sequential(nn.LayerNorm(768), nn.Linear(768, narrow))
        self.net = nn.Sequential(
            nn.Linear(2 * self.PAST + narrow * self.CONTENT, width), nn.GELU(),
            nn.Linear(width, width), nn.GELU(),
            nn.Linear(width, 2 * (self.REDONE + self.AHEAD)),
        )  # fmt: skip
        nn.init.zeros_(self.net[-1].weight)
        nn.init.zeros_(self.net[-1].bias)

    def guess(self, pitch: torch.Tensor, content: torch.Tensor) -> tuple:
        """(octaves above the last voiced frame, voiced if > 0, that frame's
        pitch in octaves, whether there is one)."""
        voiced = pitch > 0
        octaves = torch.log2(pitch.clamp_min(1.0))
        at = torch.arange(1, pitch.shape[1] + 1, device=pitch.device)
        last = (voiced * at).amax(dim=1, keepdim=True)
        base = octaves.gather(1, (last - 1).clamp_min(0))
        course = (octaves - base) * voiced
        seen = torch.cat([course * 4.0, voiced.float(), self.tone(content.float()).flatten(1)], dim=1)
        change, sure = self.net(seen).chunk(2, dim=1)

        def held(x: torch.Tensor) -> torch.Tensor:
            return torch.cat([x[:, -self.REDONE :], x[:, -1:].expand(-1, self.AHEAD)], dim=1)

        return held(course) + 0.1 * change, held(voiced.float()) * 4.0 - 2.0 + sure, base, last > 0

    def forward(self, pitch: torch.Tensor, content: torch.Tensor) -> torch.Tensor:
        """The ``REDONE`` newest frames and ``AHEAD`` more, in Hz, 0 = unvoiced."""
        above, sure, base, any_voiced = self.guess(pitch, content)
        hertz = 2.0 ** (base + above.clamp(-1.5, 1.5))
        return torch.where((sure > 0) & any_voiced, hertz, torch.zeros_like(hertz))


def load_pitch_ahead(device: str, path: Path) -> Optional[PitchAhead]:
    """The network trained along with the live content encoder."""
    if not path.exists():
        return None
    state = torch.load(str(path), map_location="cpu", weights_only=True)["pitch"]
    net = PitchAhead()
    net.load_state_dict({name: value.float() for name, value in state.items()}, strict=True)
    return net.eval().requires_grad_(False).to(device)
