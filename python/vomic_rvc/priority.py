"""Ask Windows to serve this process before others, on the CPU and the GPU.

A live chunk is little work, but it must be done within milliseconds. Behind a
game or another AI program it is late, and the delay of the voice grows.
"""

from __future__ import annotations

import ctypes
import sys

_HIGH_CPU = 0x80
_GPU_HIGH, _GPU_REALTIME = 4, 5


def go_first(gpu_first: bool = False) -> str:
    """Raise the priorities; returns the GPU priority now in force.

    Only "realtime" gets past other programs that keep the card busy. NVIDIA
    drivers are known to freeze with it now and then, which takes the whole
    computer down, so it is used only when asked for with ``gpu_first``.
    """
    if sys.platform != "win32":
        return "normal"
    try:
        kernel32, gdi32 = ctypes.WinDLL("kernel32"), ctypes.WinDLL("gdi32")
        kernel32.GetCurrentProcess.restype = ctypes.c_void_p
        me = ctypes.c_void_p(kernel32.GetCurrentProcess())
        kernel32.SetPriorityClass(me, _HIGH_CPU)
        level = _GPU_REALTIME if gpu_first else _GPU_HIGH
        if gdi32.D3DKMTSetProcessSchedulingPriorityClass(me, level) != 0:
            return "normal"
        return "realtime" if gpu_first else "high"
    except Exception:  # it works without, only less steadily
        return "normal"
