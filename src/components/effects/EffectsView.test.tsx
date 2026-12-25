import { expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { useAppStore } from "@/state/useAppStore";

vi.mock("@/core/audio/useAudioController", () => ({
    useAudioController: () => ({ ensureStarted: async () => undefined }),
}));
vi.mock("@/components/microphone/Microphone", () => ({ Microphone: () => null }));
vi.mock("@/components/microphone/AmbientField", () => ({ AmbientField: () => null }));

import { EffectsView } from "./EffectsView";

it("folds the AI Voice card when the effects are scrolled, not when the card is", () => {
    render(<EffectsView />);
    const list = screen.getByRole("list", { name: "Voice effects" });
    for (const scroll of [() => fireEvent.scroll(list), () => fireEvent.wheel(list, { deltaY: 40 })]) {
        fireEvent.click(screen.getByRole("button", { name: /AI Voice/ }));
        fireEvent.wheel(screen.getByRole("radiogroup", { name: "Chunk (ms)" }), { deltaY: 40 });
        expect(useAppStore.getState().aiVoiceOpen).toBe(true);
        scroll();
        expect(useAppStore.getState().aiVoiceOpen).toBe(false);
    }
});
