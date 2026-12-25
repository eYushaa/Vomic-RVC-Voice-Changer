import { beforeEach, describe, expect, it, vi } from "vitest";
import type { RecordingMeta } from "@/core/audio/types";
import type { CustomPreset } from "@/core/effects/types";

const take = (id: string) => ({ id, name: `Take ${id}`, favorite: false }) as RecordingMeta;

/** The store as it is after the app has been started again. */
async function start() {
    vi.resetModules();
    return (await import("./useLibraryStore")).useLibraryStore;
}

beforeEach(() => localStorage.clear());

describe("after a restart", () => {
    it("presets and favourites are still there", async () => {
        const first = await start();
        first.getState().addPreset({ id: "p1", name: "Mine" } as CustomPreset);
        first.getState().updatePreset("p1", { name: "Mine, louder" });
        first.getState().toggleFavorite("robot");
        const next = (await start()).getState();
        expect(next.presets).toEqual([{ id: "p1", name: "Mine, louder" }]);
        expect(next.favorites).toEqual(["robot"]);
    });

    it("recordings from the disk keep the name and star the user gave them", async () => {
        const first = await start();
        first.getState().setRecordings([take("a"), take("b")]);
        first.getState().renameRecording("a", "Interview");
        first.getState().updateRecording("a", { favorite: true });
        const next = await start();
        expect(next.getState().recordings).toEqual([]);
        next.getState().setRecordings([take("a"), take("b")]);
        expect(next.getState().recordings.map((r) => [r.name, r.favorite])).toEqual([["Interview", true], ["Take b", false]]);
    });

    it("a trimmed recording gets its new length", async () => {
        const store = await start();
        store.getState().setRecordings([{ ...take("a"), durationMs: 5000 }]);
        store.getState().updateRecording("a", { durationMs: 2000, favorite: false });
        expect(store.getState().recordings[0]!.durationMs).toBe(2000);
    });

    it("nothing is kept about a deleted recording", async () => {
        const first = await start();
        first.getState().setRecordings([take("a")]);
        first.getState().renameRecording("a", "Interview");
        first.getState().removeRecording("a");
        expect((await start()).getState().recordingMarks).toEqual({});
    });

    it("a recording that is already listed is not listed twice", async () => {
        const store = await start();
        store.getState().setRecordings([take("a")]);
        store.getState().addRecording(take("a"));
        expect(store.getState().recordings).toHaveLength(1);
    });
});
