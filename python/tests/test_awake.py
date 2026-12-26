"""The card is kept awake right before a chunk, and only then."""

from __future__ import annotations

import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from vomic_rvc.awake import GRACE, KeepAwake, lead_for  # noqa: E402


def _work():  # type: ignore[no-untyped-def]
    times: list = []

    def nudge() -> None:
        times.append(time.perf_counter())
        time.sleep(0.001)

    return times, nudge


def test_only_longer_chunks_need_it():
    assert [lead_for(ms) for ms in (10, 20, 40, 80, 160)] == [0, 0, 0.010, 0.030, 0.030]


def test_works_only_right_before_the_chunk():
    times, nudge = _work()
    awake = KeepAwake(nudge)
    due = time.perf_counter() + 0.15
    awake.expect(due, 0.05)
    time.sleep(0.3)  # the chunk never comes: the stream was stopped
    awake.close()
    assert times and due - 0.051 <= times[0] and times[-1] < due + GRACE + 0.005


def test_stops_for_the_chunk():
    times, nudge = _work()
    awake = KeepAwake(nudge)
    awake.expect(time.perf_counter() + 10.0, 10.0)
    time.sleep(0.05)
    awake.rest()
    time.sleep(0.02)
    count = len(times)
    time.sleep(0.05)
    awake.close()
    assert 0 < count == len(times)


def test_leaves_the_card_to_others():
    times, nudge = _work()
    asked = []
    awake = KeepAwake(nudge, lambda: bool(asked.append(1)))
    for _ in range(3):
        awake.expect(time.perf_counter() + 0.02, 0.02)
        time.sleep(0.04)
        awake.rest()
    awake.close()
    assert not times and len(asked) == 1  # not asked again for a while


def test_a_failure_ends_it_quietly():
    def nudge() -> None:
        raise RuntimeError("no memory")

    awake = KeepAwake(nudge)
    awake.expect(time.perf_counter() + 0.01, 0.01)
    time.sleep(0.05)
    awake.expect(time.perf_counter() + 0.01, 0.01)
    awake.close()
