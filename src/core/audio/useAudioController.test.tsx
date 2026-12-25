import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render } from "@testing-library/react";

/**
 * Guards the frontend half of the "recording saved 3 times" bug.
 *
 * `useAudioController()` is mounted by several components simultaneously
 * (`App`, `EffectsView`, `BottomBar`). Before the fix each instance registered
 * its own `vomic://recording` listener, so one backend stop event ran the
 * handler three times. The subscription is now a ref-counted singleton.
 */

const listeners = new Set<(payload: unknown) => void>();
const subscribeMock = vi.fn(
    async (_name: string, handler: (payload: unknown) => void) => {
        listeners.add(handler);
        return () => listeners.delete(handler);
    },
);

vi.mock("./tauri-bridge", () => ({
    isTauri: () => false,
    bridge: {},
    subscribe: (name: string, handler: (payload: unknown) => void) =>
        subscribeMock(name, handler),
}));

import { useAudioController, __resetRecordingSubscription } from "./useAudioController";

function Probe() {
    useAudioController();
    return null;
}

/** Let the pending subscribe/unsubscribe promises settle inside act(). */
async function flush() {
    await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
    });
}

describe("useAudioController recording subscription", () => {
    beforeEach(async () => {
        listeners.clear();
        subscribeMock.mockClear();
        __resetRecordingSubscription();
        await flush();
    });

    afterEach(async () => {
        __resetRecordingSubscription();
        await flush();
        listeners.clear();
    });

    it("registers exactly one native listener for several mounted hooks", async () => {
        const view = render(
            <>
                <Probe />
                <Probe />
                <Probe />
            </>,
        );
        await flush();
        expect(listeners.size).toBe(1);
        expect(subscribeMock).toHaveBeenCalledTimes(1);
        view.unmount();
        await flush();
    });

    it("keeps the listener while any consumer is mounted", async () => {
        const first = render(<Probe />);
        const second = render(<Probe />);
        await flush();
        expect(listeners.size).toBe(1);

        first.unmount();
        await flush();
        // The second consumer is still mounted, so the shared listener stays.
        expect(listeners.size).toBe(1);

        second.unmount();
        await flush();
        expect(listeners.size).toBe(0);
    });

    it("unsubscribes once the last consumer unmounts (StrictMode-safe cycles)", async () => {
        const a = render(<Probe />);
        await flush();
        a.unmount();
        await flush();

        const b = render(<Probe />);
        await flush();
        b.unmount();
        await flush();
        expect(listeners.size).toBe(0);

        // A remount re-acquires a fresh listener rather than leaking the old one.
        const c = render(<Probe />);
        await flush();
        expect(listeners.size).toBe(1);
        c.unmount();
        await flush();
        expect(listeners.size).toBe(0);
    });
});