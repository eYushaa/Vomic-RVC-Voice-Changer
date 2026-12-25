#!/usr/bin/env python3
"""Vomic RVC inference sidecar — entry point.

Spawned by the Rust backend (``src-tauri/src/rvc/sidecar.rs``) as::

    <venv-python> rvc_service.py

and speaks **newline-delimited JSON over stdin/stdout**, exactly matching the
``RvcRequest`` / ``RvcResponse`` enums defined there.

Wire summary (see ``docs/RVC_INTEGRATION.md`` for the exhaustive table)
----------------------------------------------------------------------
Request (stdin) → Response (stdout):

* ``{"type":"ping","id":X}``
      → ``{"type":"pong","id":X}``
* ``{"type":"load","id":X,"modelPath":..,"indexPath":..|null,
   "device":..,"precision":..,"chunkMs":..,"crossfadeMs":..,
   "filterRadius":..,"f0Method":..}``
      → zero or more ``{"type":"progress","id":X,"progress":p,"phase":ph,
      "message":..?}`` frames, then ``{"type":"ready","id":X}`` — or a single
      ``{"type":"error","id":X,"message":..}``.
* ``{"type":"convert","audioB64":..,"sampleRate":..,"transpose":..,
   "indexRate":..,"f0Method":..,"filterRadius":..,"rmsMixRate":..,
   "protect":..,"chunkMs":..,"crossfadeMs":..,"device":..,"precision":..,
   "file":<true for a whole recording>}``
      → ``{"type":"audio","data":<b64 f32 LE PCM>,"sampleRate":..,
      "latencyMs":..}`` — or ``{"type":"error","id":"","message":..}``.
* ``{"type":"unload","id":X}`` → **no response** (see note below).

Notes
-----
* ``unload`` deliberately emits **nothing**. The Rust client sends the request
  but never reads a reply, and its ``load`` loop treats *any* ``ready`` frame
  as completion regardless of id. Emitting a frame here would desynchronise the
  next ``load``. This is the only correct behaviour for the given client.
* ``convert`` frames carry no ``id`` (the Rust ``ConvertRequest`` has none), so
  ``convert`` errors are emitted with ``"id": ""``.
* stdout is the wire: **every** human-readable message goes to stderr, and we
  additionally redirect raw fd 1 to fd 2 so native library chatter from
  torch/faiss cannot corrupt the stream.

The service starts and answers ``ping`` even with **no ML stack installed**;
``load``/``convert`` then report a clear error (or run in explicitly-labelled
passthrough mode with ``--mock``) rather than faking audio.
"""

from __future__ import annotations

import os

# PyTorch's CPU threads keep spinning for 200 ms after each task by default.
# Live chunks come faster than that, so six cores would be busy waiting. This
# has to be set before anything loads PyTorch.
os.environ.setdefault("KMP_BLOCKTIME", "0")
os.environ.setdefault("OMP_WAIT_POLICY", "PASSIVE")

import argparse
import json
import sys
import threading
import time
from typing import Any, Optional

# Make the sibling :mod:`vomic_rvc` package importable regardless of cwd.
_HERE = os.path.dirname(os.path.abspath(__file__))
if _HERE not in sys.path:
    sys.path.insert(0, _HERE)

from vomic_rvc import __version__  # noqa: E402
from vomic_rvc.config import (  # noqa: E402
    REQ_CONVERT,
    REQ_LOAD,
    REQ_PING,
    REQ_UNLOAD,
    RESP_AUDIO,
    RESP_ERROR,
    RESP_PONG,
    RESP_PROGRESS,
    RESP_READY,
    ConvertParams,
    ServiceConfig,
)
from vomic_rvc.f0 import installed_methods  # noqa: E402
from vomic_rvc.pb import ProgressReporter  # noqa: E402
from vomic_rvc.pipeline import RvcPipeline  # noqa: E402
from vomic_rvc.priority import go_first  # noqa: E402

# --------------------------------------------------------------------------- #
# stdout is the wire / stderr is for humans
# --------------------------------------------------------------------------- #


class _Wire:
    """Owns the single stdout write path.

    On construction we duplicate the real stdout file descriptor for the wire,
    then point fd 1 at fd 2 (stderr). Any stray C-level write to fd 1 from a
    native library (torch, faiss, …) therefore lands on stderr and can never
    corrupt a JSON frame. When the process's stdout has no usable fd (e.g. an
    in-process test harness), we fall back to a lock-guarded ``sys.stdout``.
    """

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._sink = None
        try:
            real_fd = os.dup(sys.stdout.fileno())
            self._sink = os.fdopen(real_fd, "w", encoding="utf-8", newline="\n")
            # Redirect raw fd 1 → stderr for everything else.
            try:
                os.dup2(sys.stderr.fileno(), sys.stdout.fileno())
            except Exception:
                pass
        except Exception:
            self._sink = sys.stdout
        # Python-level: any accidental print() goes to stderr, not the wire.
        try:
            sys.stdout = sys.stderr
        except Exception:
            pass

    def send(self, obj: dict[str, Any]) -> None:
        line = json.dumps(obj, separators=(",", ":"), ensure_ascii=False)
        with self._lock:
            assert self._sink is not None
            self._sink.write(line)
            self._sink.write("\n")
            self._sink.flush()


def _log(*parts: object) -> None:
    """Write a diagnostic line to stderr (never stdout)."""
    try:
        msg = " ".join(str(p) for p in parts)
        sys.stderr.write(f"[vomic_rvc] {msg}\n")
        sys.stderr.flush()
    except Exception:
        pass


# --------------------------------------------------------------------------- #
# numpy-optional audio codec
# --------------------------------------------------------------------------- #


def _decode_audio(audio_b64: str):
    """Decode the wire payload to a numpy array when possible, else a list."""
    from vomic_rvc import audioframe

    try:
        return audioframe.encode_to_ndarray(audio_b64)
    except Exception:
        return audioframe.decode_samples(audio_b64)


def _encode_audio(samples) -> str:  # type: ignore[no-untyped-def]
    from vomic_rvc import audioframe

    try:
        import numpy as np  # noqa: WPS433

        if isinstance(samples, np.ndarray):
            return audioframe.encode_from_ndarray(samples)
    except Exception:
        pass
    return audioframe.encode_samples(list(samples))


# --------------------------------------------------------------------------- #
# Service
# --------------------------------------------------------------------------- #


class RvcService:
    """Request dispatcher around :class:`vomic_rvc.pipeline.RvcPipeline`."""

    def __init__(self, config: ServiceConfig, wire: _Wire) -> None:
        self.wire = wire
        self.config = config
        self.pipeline = RvcPipeline(config)
        self._probe_done = threading.Event()

    # -- warmup ------------------------------------------------------------ #

    def start_background_probe(self) -> None:
        """Probe capabilities and warm the default F0 backend off the read path."""

        def _run() -> None:
            try:
                self.pipeline.probe()
                status = self.pipeline.status()
                _log(f"backend mode={status.mode} reason={status.reason}")
                if status.mode == "real":
                    self._warm_default_f0()
            except Exception as exc:  # never let the probe kill the service
                _log(f"probe failed: {exc}")
            finally:
                self._probe_done.set()

        threading.Thread(target=_run, name="vomic-probe", daemon=True).start()

    def _warm_default_f0(self) -> None:
        try:
            self.pipeline.warm_default_f0()
            _log("rmvpe f0 backend warmed")
        except Exception as exc:
            _log(f"f0 warmup skipped: {exc}")

    def _ensure_probe(self) -> None:
        if not self._probe_done.is_set():
            self._probe_done.wait(timeout=60)
        if not self._probe_done.is_set():
            # Background probe stalled; do it synchronously so we can answer.
            self.pipeline.probe()
            self._probe_done.set()

    # -- request handling -------------------------------------------------- #

    def handle(self, req: dict[str, Any]) -> None:
        rtype = req.get("type")
        if rtype == REQ_PING:
            self._handle_ping(req)
        elif rtype == REQ_LOAD:
            self._handle_load(req)
        elif rtype == REQ_CONVERT:
            self._handle_convert(req)
        elif rtype == REQ_UNLOAD:
            self._handle_unload(req)
        else:
            self.wire.send(
                {
                    "type": RESP_ERROR,
                    "id": str(req.get("id", "")),
                    "message": f"unknown request type: {rtype!r}",
                }
            )

    def _handle_ping(self, req: dict[str, Any]) -> None:
        self.wire.send({"type": RESP_PONG, "id": str(req.get("id", ""))})

    def _handle_load(self, req: dict[str, Any]) -> None:
        self._ensure_probe()
        req_id = str(req.get("id", ""))
        model_path = req.get("modelPath", "")
        index_path = req.get("indexPath") or None
        device = str(req.get("device", "cpu"))
        precision = str(req.get("precision", "fp32"))

        def sink(p: float, phase: str, message: Optional[str]) -> None:
            frame: dict[str, Any] = {
                "type": RESP_PROGRESS,
                "id": req_id,
                "progress": float(p),
                "phase": str(phase),
            }
            if message is not None:
                frame["message"] = str(message)
            self.wire.send(frame)

        reporter = ProgressReporter(req_id, sink)
        if not self.config.force_passthrough:
            level = go_first(bool(req.get("gpuFirst", False)))
            _log(f"graphics card priority: {level}")
        try:
            self.pipeline.load(
                model_path,
                index_path,
                device,
                precision,
                reporter,
                live=ConvertParams.from_request(req),
            )
            self.wire.send({"type": RESP_READY, "id": req_id})
        except Exception as exc:
            _log(f"load error: {exc}")
            # A load failure must not leave a stray ready behind: we emit only
            # the error frame, and the client's load loop returns on Error.
            self.wire.send(
                {"type": RESP_ERROR, "id": req_id, "message": _clean_error(exc)}
            )

    def _handle_convert(self, req: dict[str, Any]) -> None:
        self._ensure_probe()
        try:
            audio_b64 = req.get("audioB64")
            if not isinstance(audio_b64, str) or not audio_b64:
                raise ValueError("convert request is missing 'audioB64'")
            sample_rate = int(req.get("sampleRate", 0))
            if sample_rate <= 0:
                raise ValueError("convert request has an invalid 'sampleRate'")

            samples = _decode_audio(audio_b64)
            params = ConvertParams.from_request(req)

            # A whole recording has no live state and gets the best quality.
            whole = bool(req.get("file", False))
            convert = self.pipeline.convert_file if whole else self.pipeline.convert
            out, latency_ms, out_rate = convert(samples, sample_rate, params)
            data = _encode_audio(out)
            self.wire.send(
                {
                    "type": RESP_AUDIO,
                    "data": data,
                    "sampleRate": int(out_rate),
                    "latencyMs": float(latency_ms),
                }
            )
        except Exception as exc:
            _log(f"convert error: {exc}")
            # ConvertRequest has no id field, so we echo an empty id.
            self.wire.send(
                {"type": RESP_ERROR, "id": "", "message": _clean_error(exc)}
            )

    def _handle_unload(self, req: dict[str, Any]) -> None:
        # Deliberately emits NO frame. The Rust client never reads a reply to
        # unload, and its load loop treats any 'ready' as completion. A stray
        # frame here would desync the next request.
        try:
            self.pipeline.unload()
        except Exception as exc:
            _log(f"unload warning: {exc}")


def _clean_error(exc: BaseException) -> str:
    """Turn an exception into a single-line, wire-safe message."""
    text = str(exc).strip() or exc.__class__.__name__
    return " ".join(text.split())


# --------------------------------------------------------------------------- #
# main
# --------------------------------------------------------------------------- #


def _parse_args(argv: list[str]) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        prog="rvc_service",
        description="Vomic RVC inference sidecar (newline-JSON over stdio).",
    )
    parser.add_argument(
        "--mock",
        "--passthrough",
        "--selftest",
        dest="mock",
        action="store_true",
        help="Force the dependency-free passthrough backend (audio is NOT "
        "converted; used to smoke-test the protocol without torch).",
    )
    parser.add_argument(
        "--version", action="store_true", help="Print the version and exit."
    )
    parser.add_argument(
        "--check",
        action="store_true",
        help="Probe capabilities, print a JSON report to stderr, and exit.",
    )
    return parser.parse_args(argv)


def _run_check() -> int:
    from vomic_rvc.pipeline import RvcPipeline

    pipe = RvcPipeline()
    st = pipe.status()
    report = {
        "version": __version__,
        "python": sys.version.split()[0],
        **st.as_dict(),
        "f0Methods": installed_methods(),
    }
    sys.stderr.write(json.dumps(report, indent=2) + "\n")
    return 0


def main(argv: Optional[list[str]] = None) -> int:
    args = _parse_args(list(sys.argv[1:] if argv is None else argv))

    if args.version:
        sys.stderr.write(f"vomic_rvc {__version__}\n")
        return 0
    if args.check:
        return _run_check()

    wire = _Wire()
    config = ServiceConfig(force_passthrough=bool(args.mock))
    service = RvcService(config, wire)

    _log(f"vomic_rvc {__version__} starting (python {sys.version.split()[0]})")
    if args.mock:
        _log("passthrough mode forced (--mock): audio will NOT be converted")
    service.start_background_probe()

    # Main read loop. A malformed line or a request that raises must never
    # terminate the loop.
    try:
        for raw in sys.stdin:
            line = raw.strip()
            if not line:
                continue
            try:
                req = json.loads(line)
            except Exception as exc:
                _log(f"malformed request line: {exc}")
                wire.send(
                    {
                        "type": RESP_ERROR,
                        "id": "",
                        "message": f"malformed JSON request: {exc}",
                    }
                )
                continue
            if not isinstance(req, dict):
                wire.send(
                    {
                        "type": RESP_ERROR,
                        "id": "",
                        "message": "request must be a JSON object",
                    }
                )
                continue
            try:
                service.handle(req)
            except Exception as exc:
                # Last-resort guard; individual handlers already catch.
                _log(f"unhandled request error: {exc}")
                wire.send(
                    {
                        "type": RESP_ERROR,
                        "id": str(req.get("id", "")),
                        "message": _clean_error(exc),
                    }
                )
    except KeyboardInterrupt:
        _log("interrupted")
    except Exception as exc:
        _log(f"fatal read loop error: {exc}")
        return 1

    _log("stdin closed; exiting")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
