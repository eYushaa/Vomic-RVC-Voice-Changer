import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { EffectInfo } from "./EffectInfo";
import { getEffect } from "@/core/effects/catalog";
import { useAppStore } from "@/state/useAppStore";

describe("EffectInfo", () => {
    beforeEach(() => {
        cleanup();
        useAppStore.setState({
            effectIntensity: {},
            effectParams: {},
            effectModules: {},
        });
    });

    afterEach(cleanup);

    it("formats the 0-1 intensity slider as an accurate percentage", () => {
        const highPitch = getEffect("highpitch")!;
        render(<EffectInfo effect={highPitch} />);
        expect(screen.getByText("100 %")).toBeInTheDocument();

        const intensityInput = screen.getByLabelText("High Pitch intensity") as HTMLInputElement;
        fireEvent.change(intensityInput, { target: { value: "0.4" } });
        expect(screen.getByText("40 %")).toBeInTheDocument();
        expect(useAppStore.getState().effectIntensity.highpitch).toBeCloseTo(0.4, 5);
    });

    it("has nothing to adjust without an effect", () => {
        render(<EffectInfo effect={getEffect("none")!} />);
        expect(screen.getByText("No Effect")).toBeInTheDocument();
        expect(screen.queryByRole("slider")).toBeNull();
        expect(screen.queryByRole("button", { name: /advanced/i })).toBeNull();
    });

    it("updates advanced parameter sliders immediately while open without mutating the catalog", () => {
        const highPitch = getEffect("highpitch")!;
        const originalShift = highPitch.chain
            .find((m) => m.id === "pitch")!
            .params.find((p) => p.id === "semitones")!.value;

        render(<EffectInfo effect={highPitch} />);
        fireEvent.click(screen.getByRole("button", { name: /advanced/i }));

        const shiftSlider = screen.getByLabelText("Pitch & Formant Shift") as HTMLInputElement;
        expect(Number(shiftSlider.value)).toBeCloseTo(originalShift, 5);

        fireEvent.change(shiftSlider, { target: { value: "6.5" } });

        // Slider value + formatted readout update immediately without toggling ADVANCED.
        expect(Number(shiftSlider.value)).toBeCloseTo(6.5, 5);
        expect(screen.getByText("6.5 st")).toBeInTheDocument();
        expect(useAppStore.getState().effectParams.highpitch["pitch.semitones"]).toBeCloseTo(6.5, 5);

        // Catalog definition itself remains unmutated.
        expect(
            highPitch.chain
                .find((m) => m.id === "pitch")!
                .params.find((p) => p.id === "semitones")!.value,
        ).toBe(originalShift);
    });

    it("toggles modules and resets all overrides back to catalog defaults", () => {
        const highPitch = getEffect("highpitch")!;
        render(<EffectInfo effect={highPitch} />);
        fireEvent.click(screen.getByRole("button", { name: /advanced/i }));

        const pitchToggle = screen.getByRole("switch", { name: "Toggle Pitch & Formant" });
        expect(pitchToggle).toHaveAttribute("aria-checked", "true");

        fireEvent.click(pitchToggle);
        expect(pitchToggle).toHaveAttribute("aria-checked", "false");
        expect(useAppStore.getState().effectModules.highpitch.pitch).toBe(false);
        expect(screen.getByLabelText("Pitch & Formant Shift")).toBeDisabled();

        const resetBtn = screen.getByRole("button", { name: "Reset effect settings" });
        fireEvent.click(resetBtn);

        expect(useAppStore.getState().effectModules.highpitch).toBeUndefined();
        expect(useAppStore.getState().effectParams.highpitch).toBeUndefined();
        expect(useAppStore.getState().effectIntensity.highpitch).toBeUndefined();
        expect(screen.getByRole("switch", { name: "Toggle Pitch & Formant" })).toHaveAttribute(
            "aria-checked",
            "true",
        );
    });
});
