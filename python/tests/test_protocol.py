"""Protocol + codec tests for the Vomic RVC sidecar.

These tests exercise the **public wire contract** end-to-end by spawning
``rvc_service.py`` as a real subprocess (in ``--mock`` passthrough mode) and
asserting on the exact JSON frames the Rust client expects from
``src-tauri/src/rvc/sidecar.rs``.

They are written to pass on a bare Python 3.10+ interpreter with **no third
party packages** — no torch, no numpy, no faiss, and even no pytest. Run them
with either:

    pytest python/tests/test_protocol.py

or, with only the standard library:

    python python/tests/test_protocol.py

The latter invokes every ``test_*`` function directly.
"""

from __future__ import annotations

import base64
import json
import os
import struct
import subprocess
import sys
import tempfile
import time
from typing import Any, Iterable, Optional

# --- make the package + service importable regardless of how we are run ---- #
_HERE = os.path.dirname(os.path.abspath(__file__))
_PY_ROOT = os.path.dirname(_HERE)  # .../python
if _PY_ROOT not in sys.path:
    sys.path.insert(0, _PY_ROOT)

_SERVICE = os.path.join(_PY_ROOT, "rvc_service.py")


# --------------------------------------------------------------------------- #
# Subprocess harness
# --------------------------------------------------------------------------- #


class ServiceHarness:
    """Spawns the sidecar and speaks newline-JSON to it."""

    def __init__(self, mock: bool = True) -> None:
        args = [sys.executable, _SERVICE]
        if mock:
            args.append("--mock")
        self.proc = subprocess.Popen(
            args,
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            encoding="utf-8",
            bufsize=1,
            cwd=_PY_ROOT,
        )

    def send(self, obj: dict) -> None:
        assert self.proc.stdin is not None
        self.proc.stdin.write(json.dumps(obj) + "\n")
        self.proc.stdin.flush()

    def read_line(self, timeout: float = 30.0) -> dict:
        """Read one JSON line from stdout (with a crude timeout via poll)."""
        deadline = time.time() + timeout
        assert self.proc.stdout is not None
        while True:
            line = self.proc.stdout.readline()
            if line:
                return json.loads(line)
            if self.proc.poll() is not None:
                raise AssertionError("service exited before responding")
            if time.time() > deadline:
                raise AssertionError("timed out waiting for a response frame")
            time.sleep(0.01)

    def read_until(self, predicate, timeout: float = 30.0) -> list[dict]:
        """Collect frames until ``predicate(frame)`` is true; return them."""
        frames: list[dict] = []
        deadline = time.time() + timeout
        while time.time() < deadline:
            frame = self.read_line(timeout=max(0.1, deadline - time.time()))
            frames.append(frame)
            if predicate(frame):
                return frames
        raise AssertionError("predicate never satisfied")

    def close(self) -> None:
        try:
            if self.proc.stdin:
                self.proc.stdin.close()
        except Exception:
            pass
        try:
            self.proc.wait(timeout=10)
        except Exception:
            self.proc.kill()

    def __enter__(self) -> "ServiceHarness":
        return self

    def __exit__(self, *exc: object) -> None:
        self.close()


def _write_dummy_model(dirpath: str, name: str = "voice.pth") -> str:
    path = os.path.join(dirpath, name)
    with open(path, "wb") as fh:
        fh.write(b"not-a-real-checkpoint")
    return path


def _b64_samples(samples: Iterable[float]) -> str:
    raw = b"".join(struct.pack("<f", float(s)) for s in samples)
    return base64.b64encode(raw).decode("ascii")


# --------------------------------------------------------------------------- #
# Protocol tests
# --------------------------------------------------------------------------- #


def test_ping_returns_pong() -> None:
    with ServiceHarness() as svc:
        svc.send({"type": "ping", "id": "req-ping"})
        frame = svc.read_line()
        assert frame["type"] == "pong", frame
        assert frame["id"] == "req-ping", frame


def test_load_and_convert_schema() -> None:
    with tempfile.TemporaryDirectory() as tmp:
        model = _write_dummy_model(tmp)
        with ServiceHarness() as svc:
            svc.send(
                {
                    "type": "load",
                    "id": "L1",
                    "modelPath": model,
                    "indexPath": None,
                    "device": "cpu",
                    "precision": "fp32",
                }
            )
            frames = svc.read_until(lambda f: f["type"] in ("ready", "error"))
            ready = frames[-1]
            assert ready["type"] == "ready", frames
            assert ready["id"] == "L1"
            # every intermediate frame is a well-formed progress frame
            for f in frames[:-1]:
                if f["type"] == "progress":
                    assert 0.0 <= f["progress"] <= 1.0
                    assert isinstance(f["phase"], str)

            samples = [0.0, 0.25, -0.25, 0.5] * 64
            svc.send(
                {
                    "type": "convert",
                    "audioB64": _b64_samples(samples),
                    "sampleRate": 40000,
                    "transpose": 0.0,
                    "indexRate": 0.5,
                    "f0Method": "rmvpe",
                    "filterRadius": 3,
                    "rmsMixRate": 1.0,
                    "protect": 0.33,
                    "chunkMs": 160,
                    "crossfadeMs": 40,
                    "device": "cpu",
                    "precision": "fp32",
                }
            )
            frame = svc.read_line()
            assert frame["type"] == "audio", frame
            assert isinstance(frame["data"], str) and frame["data"]
            assert isinstance(frame["sampleRate"], int) and frame["sampleRate"] > 0
            assert isinstance(frame["latencyMs"], (int, float))
            assert frame["latencyMs"] >= 0.0
            # payload must decode to the expected number of f32 samples
            decoded = base64.b64decode(frame["data"])
            assert len(decoded) % 4 == 0
            assert len(decoded) // 4 == len(samples)


def test_unload_emits_no_frame() -> None:
    """`unload` must be silent, then a following `ping` must still answer.

    The Rust client never reads a reply to `unload`; emitting one would leave a
    stale frame that its next `load` loop would consume as its own `ready`.
    """
    with tempfile.TemporaryDirectory() as tmp:
        model = _write_dummy_model(tmp)
        with ServiceHarness() as svc:
            svc.send(
                {"type": "load", "id": "L", "modelPath": model,
                 "indexPath": None, "device": "cpu", "precision": "fp32"}
            )
            svc.read_until(lambda f: f["type"] == "ready")

            svc.send({"type": "unload", "id": "U"})
            # Immediately ping; the very next frame must be the pong, proving
            # unload produced nothing.
            svc.send({"type": "ping", "id": "after-unload"})
            frame = svc.read_line()
            assert frame["type"] == "pong", f"unload leaked a frame: {frame}"
            assert frame["id"] == "after-unload"


def test_missing_model_error_is_clean() -> None:
    with tempfile.TemporaryDirectory() as tmp:
        missing = os.path.join(tmp, "does-not-exist.pth")
        with ServiceHarness() as svc:
            svc.send(
                {"type": "load", "id": "L2", "modelPath": missing,
                 "indexPath": None, "device": "cpu", "precision": "fp32"}
            )
            frames = svc.read_until(lambda f: f["type"] in ("ready", "error"))
            last = frames[-1]
            assert last["type"] == "error", frames
            assert last["id"] == "L2"
            assert "not found" in last["message"].lower()
            # the loop must still be alive after an error
            svc.send({"type": "ping", "id": "still-alive"})
            assert svc.read_line()["type"] == "pong"


def test_malformed_json_does_not_kill_loop() -> None:
    with ServiceHarness() as svc:
        assert svc.proc.stdin is not None
        svc.proc.stdin.write("this is not json\n")
        svc.proc.stdin.flush()
        frame = svc.read_line()
        assert frame["type"] == "error", frame
        svc.send({"type": "ping", "id": "p"})
        assert svc.read_line()["type"] == "pong"


def test_unknown_request_type_errors() -> None:
    with ServiceHarness() as svc:
        svc.send({"type": "frobnicate", "id": "q"})
        frame = svc.read_line()
        assert frame["type"] == "error"
        assert frame["id"] == "q"


# --------------------------------------------------------------------------- #
# Codec + numeric helper unit tests (no subprocess)
# --------------------------------------------------------------------------- #


def test_audioframe_roundtrip_exact() -> None:
    from vomic_rvc import audioframe

    samples = [0.0, 1.0, -1.0, 0.5, -0.25, 1e-6, -1e-6, 123.456, -789.012]
    encoded = audioframe.encode_samples(samples)
    decoded = audioframe.decode_samples(encoded)
    assert len(decoded) == len(samples)
    # The wire is float32, so compare with a float32-relative tolerance rather
    # than an absolute 1e-6 (123.456 is not exactly representable in f32).
    for a, b in zip(samples, decoded):
        assert abs(a - b) <= max(1e-6, abs(a) * 1e-6), (a, b)
    # Re-encoding the decoded values must reproduce the exact same bytes,
    # proving a lossless f32 round-trip on the wire.
    assert audioframe.encode_samples(decoded) == encoded
    # encoding is canonical base64 with standard alphabet
    assert base64.b64encode(base64.b64decode(encoded)) == encoded.encode("ascii")


def test_audioframe_matches_rust_layout() -> None:
    """The wire is little-endian f32; verify against a manual LE packing."""
    from vomic_rvc import audioframe

    samples = [0.1, -0.2, 0.3]
    encoded = audioframe.encode_samples(samples)
    raw = base64.b64decode(encoded)
    expected = b"".join(struct.pack("<f", s) for s in samples)
    assert raw == expected


def test_audioframe_decodes_empty() -> None:
    from vomic_rvc import audioframe

    assert audioframe.decode_samples("") == []


def test_audioframe_rejects_bad_base64() -> None:
    from vomic_rvc import audioframe

    try:
        audioframe.decode_samples("!!!! not base64 !!!!")
    except ValueError:
        return
    raise AssertionError("expected ValueError for invalid base64")


def test_median_filter_radius_identity() -> None:
    from vomic_rvc.infer import median_filter_radius

    values = [1.0, 2.0, 3.0, 4.0]
    assert median_filter_radius(values, 0) == values


def test_median_filter_radius_removes_spike() -> None:
    from vomic_rvc.infer import median_filter_radius

    # a single outlier in the middle must be smoothed away at radius 1
    values = [10.0, 10.0, 999.0, 10.0, 10.0]
    out = median_filter_radius(values, 1)
    assert out == [10.0, 10.0, 10.0, 10.0, 10.0], out


def test_median_filter_radius_edges_shrink() -> None:
    from vomic_rvc.infer import median_filter_radius

    values = [5.0, 1.0, 2.0]
    out = median_filter_radius(values, 1)
    # edges use a shrinking (unpadded) window:
    #   index 0 window = [5,1]  -> mean of central pair = 3.0
    #   index 1 window = [5,1,2] -> median = 2.0
    #   index 2 window = [1,2]  -> mean of central pair = 1.5
    assert out[0] == 3.0
    assert out[1] == 2.0
    assert out[2] == 1.5


def test_rms_envelope_mix_neutral_at_one() -> None:
    from vomic_rvc.infer import rms_envelope_mix

    src = [0.1] * 50
    conv = [0.5] * 50
    out = rms_envelope_mix(src, conv, 1.0)
    for a, b in zip(out, conv):
        assert abs(a - b) < 1e-9


def test_convert_params_clampa() -> None:
    from vomic_rvc.config import ConvertParams

    params = ConvertParams.from_request(
        {"transpose": 999.0, "indexRate": 5.0, "protect": 9.0,
         "filterRadius": 100.0, "f0Method": "bogus"}
    )
    assert params.transpose == 24.0
    assert params.index_rate == 1.0
    assert params.protect == 0.5
    assert params.filter_radius == 7
    assert params.f0_method == "rmvpe"  # unknown method coerced to default


# --------------------------------------------------------------------------- #
# Stdlib runner (for environments without pytest)
# --------------------------------------------------------------------------- #


def _run_all_standalone() -> int:
    tests = [
        (name, obj)
        for name, obj in sorted(globals().items())
        if name.startswith("test_") and callable(obj)
    ]
    failures = 0
    for name, fn in tests:
        try:
            fn()
            sys.stderr.write(f"PASS {name}\n")
        except Exception as exc:  # noqa: BLE001
            failures += 1
            sys.stderr.write(f"FAIL {name}: {exc}\n")
    sys.stderr.write(f"\n{len(tests) - failures}/{len(tests)} passed\n")
    return 1 if failures else 0


if __name__ == "__main__":
    raise SystemExit(_run_all_standalone())
