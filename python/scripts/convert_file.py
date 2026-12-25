#!/usr/bin/env python3
"""Convert an audio file with an RVC model, using the same code as the app.

    python python/scripts/convert_file.py in.wav out.wav --model voice.pth \\
        [--index voice.index] [--transpose 0] [--live]

``--live`` runs the chunked real-time path instead of the offline one, to hear
what the microphone would sound like.
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import numpy as np  # noqa: E402
import soundfile as sf  # noqa: E402

from vomic_rvc.config import ConvertParams  # noqa: E402
from vomic_rvc.pb import ProgressReporter  # noqa: E402
from vomic_rvc.pipeline import RvcPipeline  # noqa: E402


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("input")
    ap.add_argument("output")
    ap.add_argument("--model", required=True, help=".pth checkpoint")
    ap.add_argument("--index", help=".index file")
    ap.add_argument("--transpose", type=float, default=0.0, help="semitones")
    ap.add_argument("--index-rate", type=float, default=0.5)
    ap.add_argument("--protect", type=float, default=0.33)
    ap.add_argument("--rms-mix", type=float, default=0.5, help="0 = input loudness, 1 = model's")
    ap.add_argument("--f0", default="rmvpe", choices=["rmvpe", "harvest", "crepe"])
    ap.add_argument("--device", default="auto", choices=["auto", "cuda", "cpu"])
    ap.add_argument("--precision", default="fp32", choices=["fp32", "fp16"])
    ap.add_argument("--live", action="store_true", help="use the real-time chunked path")
    ap.add_argument("--chunk-ms", type=float, default=80.0)
    ap.add_argument("--crossfade-ms", type=float, default=60.0)
    args = ap.parse_args()

    audio, rate = sf.read(args.input, dtype="float32", always_2d=True)
    audio = audio.mean(axis=1)

    pipe = RvcPipeline()
    if not pipe.status().torch:
        print("PyTorch is not installed; cannot convert.", file=sys.stderr)
        return 1

    def report(p: float, phase: str, message) -> None:
        print(f"[{p:4.0%}] {phase}: {message or ''}", file=sys.stderr)

    params = ConvertParams(
        transpose=args.transpose,
        index_rate=args.index_rate,
        f0_method=args.f0,
        rms_mix_rate=args.rms_mix,
        protect=args.protect,
        chunk_ms=args.chunk_ms,
        crossfade_ms=args.crossfade_ms,
        device=args.device,
        precision=args.precision,
    )
    pipe.load(
        args.model, args.index, args.device, args.precision,
        ProgressReporter("cli", report), live=params,
    )
    seconds = len(audio) / rate
    if args.live:
        n = int(rate * args.chunk_ms / 1000)
        parts, lat = [], []
        for i in range(0, len(audio) - n + 1, n):
            out, ms, rate_out = pipe.convert(audio[i : i + n], rate, params)
            parts.append(out)
            lat.append(ms)
        result = np.concatenate(parts)
        print(
            f"{len(lat)} chunks, latency ms: median {np.median(lat):.0f}, "
            f"p95 {np.percentile(lat, 95):.0f}, max {max(lat):.0f} (budget {args.chunk_ms:.0f})"
        )
    else:
        result, ms, rate_out = pipe.convert_file(audio, rate, params)
        print(f"{seconds:.1f} s converted in {ms / 1000:.1f} s")
    sf.write(args.output, result, rate_out, subtype="PCM_24")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
