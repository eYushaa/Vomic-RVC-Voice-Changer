"""Teach the networks of the live voice to do without the future.

Live audio ends in the middle of a sound. ContentVec and the pitch trackers were
made for whole recordings and judge the newest frames badly, and that is what
makes a live voice sound worse than a converted file. Here

* ContentVec's transformer is trained to say at the edge what the original says
  once it has heard the next 640 ms, and to guess the 80 ms after the edge,
* a small network (``PitchAhead``) learns to correct the newest pitch frames.

What counts is the voice that comes out of the synthesizer, compared with the
voice the original leads to when it knows the future. Speech in many languages
(FLEURS) and RVC's own base voices, 109 speakers at three sample rates, keep the
result independent of who speaks, in which language and with which voice model.

    python scripts/train_live_content.py --hours 2 --batch 32

Downloads about 10 GB the first time and needs a CUDA GPU with 16 GB. The result
is written to ``vomic_rvc/assets/live_content.pt``: the changes to each weight
matrix as a product of two thin ones, and the pitch network.
"""

from __future__ import annotations

import argparse
import copy
import io
import sys
import tarfile
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
import torch
from torch import nn
from torch.nn import functional as F

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import vomic_rvc._vendor.fast as fast  # noqa: E402

# Training needs the plain layers, not the ones built for speed.
fast.accelerate_synthesizer = fast.accelerate_content_encoder = lambda net: None

from vomic_rvc import resample  # noqa: E402
from vomic_rvc._vendor.foresight import PitchAhead  # noqa: E402
from vomic_rvc._vendor.hubert import LIVE_CHANGES, load_hubert, resolve_contentvec_weights  # noqa: E402
from vomic_rvc._vendor.rmvpe import RMVPE  # noqa: E402
from vomic_rvc._vendor.synthesizer import SynthesizerTrnMs768NSFsid  # noqa: E402
from vomic_rvc.live import BEYOND, DECODED, MIRROR, RANDOMNESS, RECENT, coarse_pitch, pitch_window  # noqa: E402

DEVICE = "cuda"
WINDOW = 204  # frames of 10 ms the live encoder hears
FUTURE = 20  # frames after that, decoded for the original only
AFTER = 44  # frames after those, heard by the original only
TAIL = 14  # decoded frames
SKIP = 2  # of those, not compared
EDGE = 4  # content frames the rolling encoder works out anew at the window's start
V1_LAYER = 9  # what v1 voices listen to
SPEECH = "https://huggingface.co/datasets/google/fleurs/resolve/main/data/{}/audio/{}.tar.gz"
VOICES = "https://huggingface.co/lj1995/VoiceConversionWebUI/resolve/main/pretrained_v2/f0{}{}k.pth"
LANGUAGES = "tr_tr en_us de_de es_419 fr_fr ru_ru ar_eg ja_jp cmn_hans_cn hi_in pt_br ko_kr id_id fa_ir vi_vn sw_ke".split()
UNSEEN = "tr_tr en_us it_it pl_pl".split()  # tested on other speakers, two of them in new languages
SHAPES = {  # sample rate: spectrum, upsampling, its kernels
    48000: (1025, [12, 10, 2, 2], [24, 20, 4, 4]),
    40000: (1025, [10, 10, 2, 2], [16, 16, 4, 4]),
    32000: (513, [10, 8, 2, 2], [20, 16, 4, 4]),
}


# -- speech ------------------------------------------------------------------ #


def fetch(url: str, folder: Path) -> Path:
    path = folder / url.rsplit("/", 1)[1]
    if not path.exists():
        urllib.request.urlretrieve(url, str(path) + ".part")
        Path(str(path) + ".part").rename(path)
    return path


def recordings(language: str, part: str, count: int, folder: Path) -> list:
    """The first ``count`` recordings; the rest of the archive is not fetched."""
    import soundfile as sf

    kept = folder / f"{language}_{part}_{count}.npz"
    if kept.exists():
        with np.load(kept) as saved:
            return [saved[name] for name in saved.files]
    sounds = []
    with urllib.request.urlopen(SPEECH.format(language, part)) as stream:
        with tarfile.open(fileobj=stream, mode="r|gz") as archive:
            for entry in archive:
                if not entry.name.endswith(".wav"):
                    continue
                sound, rate = sf.read(io.BytesIO(archive.extractfile(entry).read()), dtype="float32")
                assert rate == 16_000
                sounds.append(sound)
                if len(sounds) >= count:
                    break
    np.savez(kept, *sounds)
    return sounds


def own_recordings(folder: Path) -> dict:
    """What lies in the subfolders of ``folder``, one for each language."""
    import soundfile as sf

    found: dict = {}
    for path in sorted(folder.glob("*/*")):
        sound, rate = sf.read(path, dtype="float32", always_2d=True)
        sound = sound.mean(1)
        if rate != 16_000:
            sound = resample.resample_cubic(sound, rate, 16_000)
        found.setdefault(path.parent.name, []).append(sound)
    return found


def tracked(tracker, sounds: torch.Tensor) -> torch.Tensor:  # type: ignore[no-untyped-def]
    """``tracker.pitch`` for several sounds of the same length."""
    if isinstance(tracker, RMVPE):
        mel, limit = tracker._mel_spectrogram(sounds), 0.03
        likely = tracker.model(mel.half() if tracker.is_half else mel).float()
        peak, centre = likely.max(dim=2, keepdim=True)
        near, likely = centre + tracker.around, F.pad(likely, (4, 4))
    else:
        mel, limit = torch.cat([tracker._mel(s) for s in sounds]), 0.006
        likely = tracker.model(mel.half() if tracker.is_half else mel, None).float()
        peak, centre = likely.max(dim=2, keepdim=True)
        near = (centre + tracker.around).clamp(0, likely.shape[2] - 1)
    weight = likely.gather(2, near)
    cents = (weight * tracker.cents[near]).sum(2) / weight.sum(2).clamp_min(1e-9)
    return torch.where(peak[..., 0] > limit, 10.0 * 2.0 ** (cents / 1200.0), torch.zeros_like(cents))


class Speech:
    """(16 kHz audio, pitch) of many recordings, some faster or slower."""

    def __init__(self, sounds: list, tracker, rng, speeds=(0.8, 1.25), shares=None) -> None:  # type: ignore[no-untyped-def]
        """``shares``: for each recording, whose it is and how much that group counts."""
        self.clips, groups = [], []
        for number, sound in enumerate(sounds):
            speed = float(np.exp(rng.uniform(*np.log(speeds)))) if rng.random() < 0.6 else 1.0
            sound = sound / max(1e-4, float(np.sqrt(np.mean(sound**2)))) * 0.08
            if speed != 1.0:
                sound = resample.resample_cubic(sound, int(16_000 * speed), 16_000)
            least = (WINDOW + FUTURE + AFTER + 40) * 160
            if len(sound) < 16_000:
                continue
            if len(sound) < least:  # short ones start in silence
                sound = np.concatenate([np.zeros(least - len(sound), "f4"), sound])
            sound = torch.from_numpy(sound[: len(sound) // 5120 * 5120].astype("f4")).to(DEVICE)
            pitch = torch.cat([tracker.pitch(s[:-160]) for s in sound.split(16_000 * 32) if len(s) > 1600])
            self.clips.append(((sound.clamp(-1, 1) * 32767).short(), pitch))
            groups.append(shares[number] if shares else ("", 1.0))
        length = np.array([len(sound) for sound, _ in self.clips], float)
        whole: dict = {}
        for (group, _), one in zip(groups, length):
            whole[group] = whole.get(group, 0.0) + one
        share = np.array([much * one / whole[group] for (group, much), one in zip(groups, length)])
        self.share = share / share.sum()

    def draw(self, count: int, rng) -> tuple:  # type: ignore[no-untyped-def]
        """Random moments, louder, duller, noisier than recorded."""
        sounds, pitches = [], []
        while len(sounds) < count:
            sound, pitch = self.clips[rng.choice(len(self.clips), p=self.share)]
            now = int(rng.integers(WINDOW, min(len(pitch), len(sound) // 160) - FUTURE - AFTER))
            if now + FUTURE > len(pitch) or not pitch[now - 20 : now + 4].any() and rng.random() < 0.8:
                continue
            sounds.append(sound[(now - WINDOW) * 160 : (now + FUTURE + AFTER) * 160])
            pitches.append(pitch[now - WINDOW : now + FUTURE])

        def some(values, share):  # type: ignore[no-untyped-def]
            return torch.from_numpy(values * (rng.random((count, 1)) < share)).float().to(DEVICE)

        x = torch.stack(sounds).float() / 32767 * some(10 ** rng.uniform(-0.7, 0.5, (count, 1)), 1.0)
        x = x - some(rng.uniform(-0.4, 0.7, (count, 1)), 0.5) * F.pad(x, (1, 0))[:, :-1]
        level = x.square().mean(1, keepdim=True).sqrt()
        x = x + torch.randn_like(x) * level * some(10 ** rng.uniform(-2.7, -1.2, (count, 1)), 0.4)
        return x.clamp(-1, 1), torch.stack(pitches)


# -- networks ---------------------------------------------------------------- #


def read_voice(path):  # type: ignore[no-untyped-def]
    """(generator, sample rate) from RVC's base voices or a finished one."""
    saved = torch.load(str(path), map_location="cpu", weights_only=True)
    if "config" in saved:
        config, state = list(saved["config"]), saved["weight"]
    else:
        state = saved["model"]
        rate = int(str(path).rsplit("G", 1)[1].split("k")[0]) * 1000
        bins, ups, kernels = SHAPES[rate]
        config = [bins, 32, 192, 192, 768, 2, 6, 3, 0, "1", [3, 7, 11], [[1, 3, 5]] * 3,
                  ups, 512, kernels, 109, 256, rate]  # fmt: skip
    net = SynthesizerTrnMs768NSFsid(*config, is_half=False)
    lacking = net.load_state_dict({k: v.float() for k, v in state.items()}, strict=False).missing_keys
    assert not [k for k in lacking if not k.startswith("enc_q")], lacking
    net.remove_weight_norm()
    return net.float().to(DEVICE).eval().requires_grad_(False), config[-1]


class _Listener(nn.Module):
    """One of the networks RVC trained to tell real voices from made ones."""

    def __init__(self, period: int) -> None:
        super().__init__()
        self.period = period
        norm = torch.nn.utils.weight_norm
        if period:
            wide = [1, 32, 128, 512, 1024, 1024]
            self.convs = nn.ModuleList(
                norm(nn.Conv2d(a, b, (5, 1), (3 if i < 4 else 1, 1), (2, 0)))
                for i, (a, b) in enumerate(zip(wide, wide[1:]))
            )
            self.conv_post = norm(nn.Conv2d(1024, 1, (3, 1), 1, (1, 0)))
        else:
            layers = [(1, 16, 15, 1, 1), (16, 64, 41, 4, 4), (64, 256, 41, 4, 16), (256, 1024, 41, 4, 64),
                      (1024, 1024, 41, 4, 256), (1024, 1024, 5, 1, 1)]  # fmt: skip
            self.convs = nn.ModuleList(
                norm(nn.Conv1d(a, b, k, s, k // 2, groups=g)) for a, b, k, s, g in layers
            )
            self.conv_post = norm(nn.Conv1d(1024, 1, 3, 1, 1))

    def forward(self, x: torch.Tensor) -> list:
        if self.period:
            x = F.pad(x, (0, -x.shape[2] % self.period), mode="reflect")
            x = x.view(x.shape[0], 1, -1, self.period)
        heard = []
        for conv in self.convs:
            x = F.leaky_relu(conv(x), 0.1)
            heard.append(x)
        return heard + [self.conv_post(x)]


class Listeners(nn.Module):
    def __init__(self, path=None) -> None:  # type: ignore[no-untyped-def]
        super().__init__()
        self.discriminators = nn.ModuleList(_Listener(p) for p in (0, 2, 3, 5, 7, 11, 17, 23, 37))
        if path is not None:
            saved = torch.load(str(path), map_location="cpu", weights_only=True)["model"]
            self.load_state_dict({k: v.float() for k, v in saved.items()}, strict=True)
        self.to(DEVICE).eval().requires_grad_(False)

    def forward(self, made: torch.Tensor, wanted: torch.Tensor) -> torch.Tensor:
        """How differently they hear two voices."""
        total, count = 0.0, 0
        for one in self.discriminators:
            with torch.no_grad():
                theirs = one(wanted[:, None])
            for a, b in zip(one(made[:, None]), theirs):
                total, count = total + (a - b).abs().mean() / (b.abs().mean() + 1e-3), count + 1
        return total / count


class RollingAttention(nn.Module):
    """Attention as in ``RollingContent``: a frame is final once it is ``RECENT``
    frames old, so it never learns of anything later than that."""

    rolling = True

    def __init__(self, plain) -> None:  # type: ignore[no-untyped-def]
        super().__init__()
        self.plain = plain

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        batch, frames, width = x.shape
        seen = None
        if RollingAttention.rolling:
            at = torch.arange(frames, device=x.device)
            seen = at[None] <= at[:, None] + RECENT
            seen[:EDGE] = True
        q, k, v = (
            project(x).view(batch, frames, self.plain.num_heads, -1).transpose(1, 2)
            for project in (self.plain.q_proj, self.plain.k_proj, self.plain.v_proj)
        )
        mixed = F.scaled_dot_product_attention(q, k, v, attn_mask=seen)
        return self.plain.out_proj(mixed.transpose(1, 2).reshape(batch, frames, width))


def content(net, x: torch.Tensor) -> tuple:  # type: ignore[no-untyped-def]
    """(features for v2 voices, for v1 voices)."""
    x = F.layer_norm(x, x.shape[1:])
    with torch.no_grad(), torch.autocast(DEVICE, torch.bfloat16):
        x = net.feature_projection(net.feature_extractor(x).transpose(1, 2))
        x = net.encoder.layer_norm(x + net.encoder.pos_conv_embed(x))
    with torch.autocast(DEVICE, torch.bfloat16):
        for number, layer in enumerate(net.encoder.layers, 1):
            x = layer(x)
            if number == V1_LAYER:
                early = net.final_proj(x)
    return x.float(), early.float()


# -- what is wanted ---------------------------------------------------------- #

WINDOWS = {n: torch.hann_window(n, device=DEVICE) for n in (256, 512, 1024, 2048)}


def difference(a: torch.Tensor, b: torch.Tensor, rate: int) -> torch.Tensor:
    """How different two voices sound: spectra at several resolutions. The last
    30 ms before the edge count most, they are what short chunks play."""
    total = 0.0
    for size, window in WINDOWS.items():
        x, y = (
            torch.stft(s, size, size // 4, window=window, center=False, return_complex=True).abs()
            for s in (a, b)
        )
        centre = (torch.arange(x.shape[2], device=DEVICE) * (size // 4) + size / 2) / rate * 100 + SKIP
        age = (TAIL - centre).clamp_min(0)  # in frames of 10 ms
        weight = 1.0 / (1.0 + (age / 4.0) ** 2)
        weight = weight / weight.sum()
        quiet = 3e-3 * size / 256
        total = total + ((torch.log(x + quiet) - torch.log(y + quiet)).abs().mean((0, 1)) * weight).sum()
        total = total + 0.3 * ((x - y).abs().mean((0, 1)) * weight).sum() / (y.mean() + 1e-3)
    return total / len(WINDOWS)


class Lesson:
    def __init__(self, original, live, ahead, voices, listeners, trackers) -> None:  # type: ignore[no-untyped-def]
        self.original, self.live, self.ahead = original, live, ahead
        self.voices, self.listeners, self.trackers = voices, listeners, trackers

    def __call__(self, x, f0, rng, plain=False) -> dict:  # type: ignore[no-untyped-def]
        """The losses; with ``plain`` those of the original networks."""
        count, heard, half = len(x), WINDOW * 160, WINDOW // 2
        student = self.original if plain else self.live
        RollingAttention.rolling = bool(rng.random() < 0.75)
        number = int(rng.integers(len(self.voices)))
        (voice, rate), listener = self.voices[number], self.listeners[number]
        tracker = self.trackers[int(rng.integers(len(self.trackers)))]
        with torch.no_grad():
            truth, truth1 = content(self.original, x)
            span = pitch_window(1, getattr(tracker, "context", 32))
            measured = tracked(tracker, x[:, heard - (span - 1) * 160 : heard])[:, :-1][:, -PitchAhead.PAST :]
        mirrored = torch.cat([x[:, :heard], x[:, heard - MIRROR - 1 : heard - 1].flip(1)], 1)
        guess, guess1 = content(student, mirrored)
        later = BEYOND // 2  # frames of it that lie in the future

        def apart(a, b):  # type: ignore[no-untyped-def]
            a, b = a[:, : half + later], b[:, : half + later]
            off = (a - b).square().mean((0, 2)) / b.var()
            return off[: half - 8].mean() + 0.3 * off[half - 8 : half].mean() + 0.2 * off[half:].mean(), off

        loss = {}
        loss["content"], off = apart(guess, truth)
        loss["content1"], _ = apart(guess1, truth1)
        loss["edge"], loss["later"] = off[half - 3 : half].mean().detach(), off[half:].mean().detach()
        heard_last = guess[:, half + later - PitchAhead.CONTENT : half + later]

        redone, more = PitchAhead.REDONE, PitchAhead.AHEAD
        real = f0[:, WINDOW - redone : WINDOW + more]
        above, sure, base, some = self.ahead.guess(measured, heard_last.detach())
        late = torch.arange(redone + more, device=DEVICE)
        late = torch.where(late < redone, 1.0 / (redone - late).clamp_min(1), 0.4)
        sung = (real > 0) & some
        off = torch.log2(real.clamp_min(1.0)) - base - above
        fair = sung & (off.abs() < 0.7)  # not the octave jumps of the tracker
        loss["pitch"] = (F.smooth_l1_loss(off * 12, torch.zeros_like(off), reduction="none", beta=0.3)
                         * fair * late).sum() / (fair * late).sum().clamp_min(1)  # fmt: skip
        voiced = F.binary_cross_entropy_with_logits(sure, (real > 0).float(), reduction="none")
        loss["voiced"] = (voiced * late).sum() / late.sum() / count
        with torch.no_grad():
            said = self.ahead(measured, heard_last)
            if plain:
                said = torch.cat([measured[:, -redone:], measured[:, -1:].expand(-1, more)], 1)
            both = (said > 0) & (real > 0)
            cents = 1200 * (torch.log2(said.clamp_min(1)) - torch.log2(real.clamp_min(1))).abs()
            now = slice(redone - 3, redone)
            loss["off"] = 100 * (cents > 50)[:, now][both[:, now]].float().mean()
            loss["wrong"] = 100 * ((said > 0) != (real > 0))[:, now].float().mean()
            own = f0[:, : WINDOW + BEYOND].clone()
            if plain or rng.random() < 0.6:  # else the pitch is known, so only content counts
                own[:, WINDOW - redone : WINDOW + BEYOND] = said[:, : redone + BEYOND]

        shift = torch.from_numpy(2 ** (rng.uniform(-8, 14, (count, 1)) / 12)).float().to(DEVICE)
        noise = torch.randn(count, voice.enc_p.out_channels, WINDOW + FUTURE, device=DEVICE) * RANDOMNESS
        phase = torch.rand(1, device=DEVICE)
        speaker = torch.from_numpy(rng.integers(0, voice.emb_g.num_embeddings, count)).to(DEVICE)
        if voice.emb_g.num_embeddings == 109 and voice.finished:
            speaker = speaker * 0

        def speak(feats, pitch, after, decoded):  # type: ignore[no-untyped-def]
            length = torch.full((count,), WINDOW + after, device=DEVICE)
            coarse = coarse_pitch(pitch)
            infer = type(voice).infer.__wrapped__  # without its no_grad
            audio = infer(
                voice, feats, length, coarse, pitch, speaker,
                tail=TAIL + decoded, noise=noise[..., : WINDOW + after], phase=phase, beyond=after - decoded,
            )[0][:, 0]
            frame = audio.shape[1] // (TAIL + decoded)
            return audio[:, SKIP * frame : (TAIL + 2) * frame]

        with torch.no_grad():
            wanted = speak(truth[:, : half + FUTURE // 2].repeat_interleave(2, 1), f0 * shift, FUTURE, FUTURE)
        feats = guess[:, : half + (0 if plain else later)].repeat_interleave(2, 1)
        if plain:  # nothing is known about the future, so the last frame stays
            feats = torch.cat([feats, feats[:, -1:].expand(-1, BEYOND, -1)], 1)
        spoken = speak(feats, own * shift, BEYOND, DECODED)
        loss["voice"] = difference(spoken, wanted, rate)
        loss["heard"] = listener(spoken, wanted) if listener is not None else spoken.new_zeros(())
        return loss


WEIGHTS = {"voice": 1.0, "heard": 0.35, "content": 0.5, "content1": 0.3, "pitch": 0.3, "voiced": 0.3}


def pack(original, trained: dict, ahead, rank: int) -> dict:  # type: ignore[no-untyped-def]
    changes = {}
    for name, before in original.encoder.layers.named_parameters():
        change = trained[name] - before
        if change.dim() == 2:
            u, s, v = torch.svd_lowrank(change, rank + 32, niter=4)
            root = s[:rank].sqrt()
            change = tuple(
                part.half().cpu().contiguous().clone()
                for part in (u[:, :rank] * root, (v[:, :rank] * root).T)
            )
        else:
            change = change.half().cpu()
        changes[name] = change
    return {"content": changes, "pitch": {k: v.half().cpu() for k, v in ahead.items()}}


def main() -> None:
    ask = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ask.add_argument("--hours", type=float, default=2.0)
    ask.add_argument("--batch", type=int, default=32)
    ask.add_argument("--rate", type=float, default=6e-5)
    ask.add_argument("--rank", type=int, default=96)
    ask.add_argument("--clips", type=int, default=450, help="recordings per language")
    ask.add_argument("--folder", type=Path, default=Path("training"))
    ask.add_argument("--own", type=Path, help="folder with recordings of your own, a subfolder per language")
    ask.add_argument("--exam", type=Path, help="the same, but only for the test")
    ask.add_argument("--speech", nargs="*", help="use these recordings instead, the last one for the test")
    ask.add_argument("--voice", nargs="*", help="use these RVC v2 voices instead of the base ones")
    ask.add_argument("--fcpe", action="store_true", help="the pitch may also come from FCPE")
    ask.add_argument("--every", type=int, default=500)
    ask.add_argument("--out", type=Path, default=LIVE_CHANGES)
    args = ask.parse_args()

    torch.manual_seed(0)
    torch.backends.cuda.matmul.allow_tf32 = torch.backends.cudnn.allow_tf32 = True
    rng = np.random.default_rng(0)
    args.folder.mkdir(parents=True, exist_ok=True)
    trackers = [RMVPE(is_half=True, device=DEVICE)]
    if args.fcpe:
        from vomic_rvc._vendor.fcpe import FCPE

        trackers.append(FCPE(is_half=True, device=DEVICE))

    start = time.time()
    if args.speech:
        import soundfile as sf

        sounds = []
        for path in args.speech:
            sound, rate = sf.read(path, dtype="float32", always_2d=True)
            sound = resample.resample_cubic(sound.mean(1), rate, 16_000)
            sounds.append(np.array_split(sound, max(1, len(sound) // 160_000)))
        train = Speech([s for part in sounds[:-1] for s in part], trackers[0], rng)
        tests = {"test": Speech(sounds[-1], trackers[0], rng, (1.0, 1.0001))}
    else:
        with ThreadPoolExecutor(8) as pool:
            learn = [pool.submit(recordings, l, "train", args.clips, args.folder) for l in LANGUAGES]
            check = [pool.submit(recordings, l, "dev", 60, args.folder) for l in UNSEEN]
        sounds = [s for job in learn for s in job.result()]
        shares = [(l, 1.0) for l, job in zip(LANGUAGES, learn) for _ in job.result()]
        for language, own in (own_recordings(args.own) if args.own else {}).items():
            # Together half as much as FLEURS; little material must not be heard all the time.
            minutes = sum(map(len, own)) / 16_000 / 60
            much = 0.5 * len(LANGUAGES) * min(0.65, 0.02 * minutes)
            sounds += own
            shares += [("own " + language, much)] * len(own)
        train = Speech(sounds, trackers[0], rng, shares=shares)
        tests = {l: Speech(job.result(), trackers[0], rng, (1.0, 1.0001)) for l, job in zip(UNSEEN, check)}
        if args.exam:
            for name, own in own_recordings(args.exam).items():
                tests[name] = Speech(own, trackers[0], rng, (1.0, 1.0001))
    hours = sum(len(sound) for sound, _ in train.clips) / 16_000 / 3600
    print(f"speech: {hours:.1f} h in {len(train.clips)} recordings ({time.time() - start:.0f} s)", flush=True)

    voices, listeners = [], []
    if args.voice:
        for path in args.voice:
            voices.append(read_voice(path))
            voices[-1][0].finished = True
            listeners.append(None)
    else:
        for rate in SHAPES:
            voices.append(read_voice(fetch(VOICES.format("G", rate // 1000), args.folder)))
            voices[-1][0].finished = False
            listeners.append(Listeners(fetch(VOICES.format("D", rate // 1000), args.folder)))

    original = load_hubert(DEVICE).float().requires_grad_(False)
    live = copy.deepcopy(original)
    learned = dict(live.encoder.layers.named_parameters())
    for layer in live.encoder.layers:
        layer.attention = RollingAttention(layer.attention)
    ahead = PitchAhead().to(DEVICE)
    for value in learned.values():
        value.requires_grad_(True)
    average = {name: value.detach().clone() for name, value in learned.items()}
    average_ahead = copy.deepcopy(ahead)
    lesson = Lesson(original, live, ahead, voices, listeners, trackers)

    exams = {name: [test.draw(16, np.random.default_rng(i)) for i in range(6)] for name, test in tests.items()}

    def report(title: str, plain: bool) -> None:
        now = {name: value.detach().clone() for name, value in learned.items()}
        with torch.no_grad(), torch.random.fork_rng(["cuda"]):
            for name, value in learned.items():
                value.copy_(average[name])
            lesson.ahead = average_ahead
            for language, batches in exams.items():
                torch.manual_seed(1)
                sums: dict = {}
                for i, batch in enumerate(batches):
                    for name, value in lesson(*batch, np.random.default_rng(100 + i), plain).items():
                        sums[name] = sums.get(name, 0.0) + float(value) / len(batches)
                print(f"  {title} {language:8s} " + "  ".join(f"{k} {v:.3f}" for k, v in sums.items()), flush=True)
            lesson.ahead = ahead
            for name, value in learned.items():
                value.copy_(now[name])

    optimizer = torch.optim.AdamW(
        [{"params": list(learned.values())}, {"params": list(ahead.parameters()), "lr": 6e-4}],
        args.rate, weight_decay=0.01, betas=(0.9, 0.98), fused=True,
    )
    rates = [group["lr"] for group in optimizer.param_groups]
    report("before", True)
    begun, step, recent, done = time.time(), 0, {}, 0.0
    while done < 1.0:
        done = min(1.0, (time.time() - begun) / (args.hours * 3600))
        factor = min(1.0, (step + 1) / 400) * (0.02 + 0.98 * 0.5 * (1 + np.cos(np.pi * done)))
        for group, rate in zip(optimizer.param_groups, rates):
            group["lr"] = rate * factor
        step += 1
        loss = lesson(*train.draw(args.batch, rng), rng)
        total = sum(WEIGHTS[name] * loss[name] for name in WEIGHTS)
        optimizer.zero_grad(set_to_none=True)
        total.backward()
        torch.nn.utils.clip_grad_norm_(learned.values(), 1.0)
        torch.nn.utils.clip_grad_norm_(ahead.parameters(), 1.0)
        if not all(torch.isfinite(g["params"][0].grad).all() for g in optimizer.param_groups):
            print(f"step {step} skipped: not a number", flush=True)
            continue
        optimizer.step()
        keep = min(0.999, step / (step + 19))
        with torch.no_grad():
            torch._foreach_lerp_(list(average.values()), list(learned.values()), 1 - keep)
            torch._foreach_lerp_(list(average_ahead.parameters()), list(ahead.parameters()), 1 - keep)
        for name, value in loss.items():
            recent[name] = recent.get(name, 0.0) + value.detach() / args.every
        if step % args.every == 0 or done >= 1.0:
            print(f"{step} ({100 * done:.0f} %, {(time.time() - begun) / step:.3f} s each)  "
                  + "  ".join(f"{k} {float(v):.3f}" for k, v in recent.items()), flush=True)
            recent = {}
        if step % (4 * args.every) == 0 or done >= 1.0:
            report("after ", False)
            args.out.parent.mkdir(parents=True, exist_ok=True)
            with torch.no_grad():
                torch.save(pack(original, average, average_ahead.state_dict(), args.rank), args.out)
    print(f"written: {args.out}")


if __name__ == "__main__":
    main()
