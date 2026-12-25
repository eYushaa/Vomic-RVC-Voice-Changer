import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { latestOnly } from "./latest";

describe("latestOnly", () => {
    beforeEach(() => void vi.useFakeTimers());
    afterEach(() => void vi.useRealTimers());

    it("sends the first value at once and then only the newest", async () => {
        const send = vi.fn(async (_: number) => undefined);
        const push = latestOnly(send, 80);
        let done = Promise.resolve();
        for (let i = 0; i < 100; i += 1) done = push(i);
        expect(send.mock.calls).toEqual([[0]]);
        await vi.advanceTimersByTimeAsync(200);
        await done;
        expect(send.mock.calls).toEqual([[0], [99]]);
        void push(7);
        expect(send).toHaveBeenLastCalledWith(7);
    });

    it("goes on after a failure", async () => {
        const send = vi.fn(async (v: number) => {
            if (v === 1) throw new Error("no");
        });
        const push = latestOnly(send, 80);
        await expect(push(1)).rejects.toThrow("no");
        void push(2);
        expect(send).toHaveBeenLastCalledWith(2);
    });
});
