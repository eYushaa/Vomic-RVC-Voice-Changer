"""Keep the graphics card quick between live chunks.

A card that has nothing to do lowers its clock within milliseconds, and needs
longer than one chunk to raise it again. With 40 and 80 ms chunks it would work
at a quarter of its speed all the time. A little work right before the next
chunk is due keeps the clock up.

The card is left alone while other programs use it (it is quick then anyway, and
the work would take time from them) and while the computer runs on its battery.
"""

from __future__ import annotations

import ctypes
import sys
import threading
import time

#: How long before a chunk is due the work begins, by the length of the chunk in
#: ms. Shorter chunks leave the card no time to slow down.
LEAD = ((80.0, 0.030), (40.0, 0.010))
#: How long a chunk that is late is waited for.
GRACE = 0.010
#: Load of the card in percent from which on others are at work: the voice and
#: this work together stay below 50.
CROWDED = 70
#: Seconds the card is left alone then.
PAUSE = 5.0


def lead_for(chunk_ms: float) -> float:
    """Seconds of work before the next chunk; 0: not needed."""
    return next((lead for length, lead in LEAD if chunk_ms >= length), 0.0)


class KeepAwake:
    """``nudge`` does a short piece of work and waits for it; ``allowed`` says
    whether the card may be used for this."""

    def __init__(self, nudge, allowed=lambda: True) -> None:  # type: ignore[no-untyped-def]
        self._nudge, self._allowed = nudge, allowed
        self._from = self._until = 0.0
        self._closed = False
        self._planned = threading.Event()
        self._thread = threading.Thread(target=self._run, name="keep-awake", daemon=True)
        self._thread.start()

    def rest(self) -> None:
        """A chunk is here: the card belongs to it."""
        self._until = 0.0

    def expect(self, due: float, lead: float) -> None:
        """The next chunk comes at ``due`` (``time.perf_counter``)."""
        self._from, self._until = due - lead, due + GRACE
        self._planned.set()

    def close(self) -> None:
        self._closed, self._until = True, 0.0
        self._planned.set()
        self._thread.join(timeout=1.0)

    def _run(self) -> None:
        silent_until = 0.0
        while True:
            self._planned.wait()
            self._planned.clear()
            if self._closed:
                return
            asked = False
            while (now := time.perf_counter()) < self._until:
                if now < self._from:
                    time.sleep(min(self._from - now, 0.005))
                    continue
                if not asked:
                    asked = True
                    if now >= silent_until and not self._allowed():
                        silent_until = now + PAUSE
                if now < silent_until:
                    break
                try:
                    self._nudge()
                except Exception as exc:  # the voice works without, only slower
                    print(f"[vomic_rvc] the card is not kept awake: {exc}", file=sys.stderr)
                    return


def for_card(device: str):  # type: ignore[no-untyped-def]
    """A :class:`KeepAwake` for the graphics card in use, or ``None``."""
    if device != "cuda":
        return None
    try:
        import torch

        # Work of its own, in a stream of its own: a chunk never waits for it.
        a = torch.rand(1024, 1024, device="cuda")
        out, stream = torch.empty_like(a), torch.cuda.Stream()

        @torch.no_grad()
        def nudge() -> None:
            with torch.cuda.stream(stream):
                torch.mm(a, a, out=out)
            stream.synchronize()

        nudge()
        load = _card_load(torch)
    except Exception as exc:
        print(f"[vomic_rvc] the card is not kept awake: {exc}", file=sys.stderr)
        return None
    if load is None:  # without knowing about others, do not get in their way
        return None
    return KeepAwake(nudge, lambda: load() < CROWDED and not _on_battery())


def _card_load(torch):  # type: ignore[no-untyped-def]
    """A function for the load of the card in percent, or ``None``."""

    class Load(ctypes.Structure):
        _fields_ = [("gpu", ctypes.c_uint), ("memory", ctypes.c_uint)]

    try:
        windows = sys.platform == "win32"
        nvml = ctypes.WinDLL("nvml.dll") if windows else ctypes.CDLL("libnvidia-ml.so.1")
        card, load = ctypes.c_void_p(), Load()
        if nvml.nvmlInit_v2() != 0:
            return None
        uuid = str(torch.cuda.get_device_properties(torch.cuda.current_device()).uuid)
        uuid = uuid if uuid.startswith("GPU-") else f"GPU-{uuid}"
        if nvml.nvmlDeviceGetHandleByUUID(uuid.encode(), ctypes.byref(card)) != 0:
            return None

        def read() -> int:
            failed = nvml.nvmlDeviceGetUtilizationRates(card, ctypes.byref(load))
            return 100 if failed else load.gpu

        read()
        return read
    except (OSError, AttributeError):
        return None


def _on_battery() -> bool:
    if sys.platform != "win32":
        return False

    class Power(ctypes.Structure):
        _fields_ = [("line", ctypes.c_ubyte), ("rest", ctypes.c_ubyte * 11)]

    power = Power()
    return bool(ctypes.windll.kernel32.GetSystemPowerStatus(ctypes.byref(power))) and power.line == 0
