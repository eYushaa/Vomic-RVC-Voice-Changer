import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RecordingMeta } from "@/core/audio/types";
import { fitting, formatName } from "@/core/audio/recordingFormat";
import { playbackAt, stopPlayback } from "@/core/audio/playback";
import { deleteTake, welcomeTake } from "@/core/audio/takes";
import { useAppStore } from "@/state/useAppStore";
import { useLibraryStore } from "@/state/useLibraryStore";
import { useSettingsStore } from "@/state/useSettingsStore";

vi.mock("@/core/audio/useAudioController", () => ({ useAudioController: () => ({ ensureStarted: async () => undefined }) }));
vi.mock("@/components/microphone/Microphone", () => ({ Microphone: () => null }));
vi.mock("@/components/microphone/AmbientField", () => ({ AmbientField: () => null }));

import { EffectsView } from "@/components/effects/EffectsView";
import { StageControls, StageTake } from "@/components/microphone/StageTake";
import { TakeFlight } from "./TakeFlight";
import { sprout, SPROUT_MS, toBars } from "./waveBars";
import { Waveform } from "./Waveform";

const take = (id: string, more: Partial<RecordingMeta> = {}) =>
    ({
        id, name: `Take ${id}`, createdAt: "2026-12-30T10:00:00Z", durationMs: 10_000, effectId: null, accent: "#000",
        path: `${id}.wav`, originalPath: null, format: "wav", sampleRate: 48000, bitDepth: 24, channels: 2, bytes: 1000,
        peaks: [0.1, 0.5, 0.2], favorite: false, tags: [], ...more,
    }) as RecordingMeta;

class Sound {
    static last: Sound;
    currentTime = 0;
    duration = 10;
    paused = true;
    onended: (() => void) | null = null;
    onerror: (() => void) | null = null;
    constructor(readonly src: string) {
        Sound.last = this;
    }
    async play() {
        this.paused = false;
    }
    pause() {
        this.paused = true;
    }
}

beforeEach(() => {
    vi.stubGlobal("Audio", Sound);
    useLibraryStore.setState({ recordings: [], playingId: null });
    useAppStore.setState({ view: "effects", sidePanel: "effects", newTake: null, stageTake: null, toasts: [], reducedMotion: true, isRecording: false });
});
afterEach(() => {
    cleanup();
    stopPlayback();
    useSettingsStore.getState().patch({ appearance: { layout: null }, recording: { afterStop: "list" } });
    vi.unstubAllGlobals();
});

describe("waveform", () => {
    const bar = () => {
        const slider = screen.getByRole("slider");
        slider.getBoundingClientRect = () => ({ left: 100, width: 200, top: 0, height: 40 }) as DOMRect;
        return slider;
    };
    const pointer = (type: string, clientX: number) =>
        fireEvent(bar(), Object.assign(new MouseEvent(type, { bubbles: true, clientX, button: 0 }), { pointerId: 1 }));

    it("plays from where it is clicked or dragged to", async () => {
        const id = "seek";
        render(<Waveform recording={take(id)} height={40} />);
        await act(async () => {
            pointer("pointerdown", 150);
            pointer("pointermove", 220);
            expect(useLibraryStore.getState().playingId).toBeNull();
            pointer("pointerup", 250);
        });
        expect(useLibraryStore.getState().playingId).toBe(id);
        expect(Sound.last.currentTime).toBeCloseTo(7.5);
        const playing = Sound.last;

        await act(async () => {
            pointer("pointerdown", 120);
            pointer("pointerup", 120);
        });
        expect(Sound.last).toBe(playing);
        expect(playing.currentTime).toBeCloseTo(1);
        expect(playing.paused).toBe(false);
    });

    it("goes on where it was stopped, and starts over once it has ended", async () => {
        const id = "again";
        render(<Waveform recording={take(id)} height={40} />);
        await act(async () => void fireEvent.keyDown(bar(), { key: "Enter" }));
        Sound.last.currentTime = 4;
        await act(async () => void fireEvent.keyDown(bar(), { key: "Enter" }));
        expect(playbackAt(id)).toBeCloseTo(0.4);
        fireEvent.keyDown(bar(), { key: "ArrowRight" });
        expect(playbackAt(id)).toBeCloseTo(0.5);
        await act(async () => void fireEvent.keyDown(bar(), { key: "Enter" }));
        expect(Sound.last.currentTime).toBeCloseTo(5);
        act(() => Sound.last.onended!());
        expect(playbackAt(id)).toBe(0);
        expect(useLibraryStore.getState().playingId).toBeNull();
    });

    it("draws the loudest moment of every stretch, and grows to exactly that", () => {
        expect(toBars([0.1, 0.4, 0.2, 0.2], 2)[0]).toBe(1);
        expect(toBars([0.001, 0.001], 2)[0]).toBeLessThan(0.1);
        expect(toBars([], 3)).toEqual([0, 0, 0]);
        expect(sprout(0, 0)).toBe(0);
        expect(sprout(1, SPROUT_MS)).toBe(1);
    });
});

describe("a finished take", () => {
    it("shows up in the side panel, which opens for it", () => {
        useSettingsStore.getState().patch({ appearance: { layout: "side" } });
        render(<EffectsView />);
        act(() => welcomeTake(take("one"), "wav"));
        expect(useAppStore.getState().sidePanel).toBe("recordings");
        expect(screen.getByRole("list", { name: "Recordings" }).textContent).toContain("Take one");
        expect(useAppStore.getState().toasts).toHaveLength(0);
    });

    it("leaves the other pages and the classic layout as they are", () => {
        useSettingsStore.getState().patch({ appearance: { layout: "classic" } });
        welcomeTake(take("two"), "wav");
        expect(useAppStore.getState().sidePanel).toBe("effects");
        expect(useAppStore.getState().toasts[0].message).toBe("Recording saved.");
    });

    it("waits behind the microphone instead, if that is wanted", async () => {
        useSettingsStore.getState().patch({ appearance: { layout: "side" }, recording: { afterStop: "microphone" } });
        act(() => welcomeTake(take("stage"), "wav"));
        expect(useAppStore.getState()).toMatchObject({ stageTake: "stage", newTake: null, sidePanel: "effects" });
        render(
            <>
                <StageTake />
                <StageControls />
            </>,
        );
        expect(screen.getByRole("slider")).toBeTruthy();
        await act(async () => fireEvent.click(screen.getByRole("button", { name: "Play" })));
        expect(useLibraryStore.getState().playingId).toBe("stage");
        await act(async () => fireEvent.click(screen.getByRole("button", { name: "Close" })));
        expect(useLibraryStore.getState().playingId).toBeNull();
        expect(screen.queryByRole("slider")).toBeNull();
        expect(useLibraryStore.getState().recordings).toHaveLength(1);
    });

    it("is only saved, if that is wanted", () => {
        useSettingsStore.getState().patch({ appearance: { layout: "side" }, recording: { afterStop: "none" } });
        act(() => welcomeTake(take("quiet"), "wav"));
        expect(useAppStore.getState()).toMatchObject({ stageTake: null, sidePanel: "effects" });
        expect(useAppStore.getState().toasts.map((toast) => toast.message)).toEqual(["Recording saved."]);
    });

    it("says so when it could not be written in the chosen format", () => {
        welcomeTake(take("three"), "mp3");
        expect(useAppStore.getState().toasts[0].message).toBe("Saved as WAV. This PC cannot write MP3.");
    });

    it("lands even if nothing can be drawn", () => {
        vi.useFakeTimers();
        useAppStore.setState({ reducedMotion: false });
        render(<TakeFlight />);
        act(() => welcomeTake(take("four"), "wav"));
        expect(screen.getByTestId("take-flight")).toBeTruthy();
        act(() => void vi.advanceTimersByTime(1300));
        expect(useAppStore.getState().newTake).toEqual({ id: "four", landed: true });
        act(() => void vi.advanceTimersByTime(2000));
        expect(useAppStore.getState().newTake).toBeNull();
        expect(screen.queryByTestId("take-flight")).toBeNull();
        vi.useRealTimers();
    });

    it("stops playing when it is deleted", async () => {
        const one = take("five");
        useLibraryStore.setState({ recordings: [one] });
        const { playFrom } = await import("@/core/audio/playback");
        await playFrom(one, 0);
        await deleteTake(one);
        expect(Sound.last.paused).toBe(true);
        expect(useLibraryStore.getState()).toMatchObject({ recordings: [], playingId: null });
    });
});

it("offers only what a format can hold", () => {
    const choice = { format: "flac", bitDepth: 32, sampleRate: 96000 } as const;
    expect(fitting(choice)).toEqual({ format: "flac", bitDepth: 24, sampleRate: 96000 });
    expect(fitting({ ...choice, format: "mp3" })).toEqual({ format: "mp3", bitDepth: 32, sampleRate: 48000 });
    expect(formatName({ format: "mp3", bitDepth: 24 })).toBe("MP3");
    expect(formatName({ format: "flac", bitDepth: 24 })).toBe("FLAC 24-bit");
});
