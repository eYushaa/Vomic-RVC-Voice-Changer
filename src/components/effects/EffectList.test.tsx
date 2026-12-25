import { describe, expect, it, beforeEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { EffectList } from "./EffectList";
import { allEffects } from "@/core/effects/catalog";
import { useAppStore } from "@/state/useAppStore";

describe("EffectList", () => {
    beforeEach(() => {
        cleanup();
        useAppStore.setState({
            activeEffectId: "natural",
            categoryFilter: "all",
            searchQuery: "",
        });
    });

    it("renders a strip for every effect", () => {
        render(<EffectList onOpenSettings={() => undefined} />);
        const strips = screen.getAllByRole("button").filter((el) => el.hasAttribute("data-effect-id"));
        expect(strips.length).toBe(allEffects.length);
    });

    it("marks the active effect as pressed", () => {
        render(<EffectList onOpenSettings={() => undefined} />);
        const active = document.querySelector('[data-effect-id="natural"]');
        expect(active).toHaveAttribute("aria-pressed", "true");
    });

    it("updates the store when a strip is selected", () => {
        render(<EffectList onOpenSettings={() => undefined} />);
        const robot = document.querySelector('[data-effect-id="robot"]') as HTMLElement;
        expect(robot).toBeTruthy();
        fireEvent.click(robot);
        expect(useAppStore.getState().activeEffectId).toBe("robot");
    });

    it("expands the selected strip's width fraction and shrinks the previous", () => {
        render(<EffectList onOpenSettings={() => undefined} />);
        // Initially natural is active.
        const naturalBefore = document.querySelector('[data-effect-id="natural"]');
        expect(Number(naturalBefore?.getAttribute("data-width-fraction"))).toBeGreaterThan(0.9);

        fireEvent.click(document.querySelector('[data-effect-id="robot"]') as HTMLElement);

        const robotAfter = document.querySelector('[data-effect-id="robot"]');
        const naturalAfter = document.querySelector('[data-effect-id="natural"]');
        expect(Number(robotAfter?.getAttribute("data-width-fraction"))).toBeGreaterThan(0.9);
        expect(Number(naturalAfter?.getAttribute("data-width-fraction"))).toBeLessThan(0.9);
    });

    it("filters strips when the search query changes", () => {
        render(<EffectList onOpenSettings={() => undefined} />);
        const input = screen.getByLabelText("Search effects");
        fireEvent.change(input, { target: { value: "echo" } });
        const strips = screen.getAllByRole("button").filter((el) => el.hasAttribute("data-effect-id"));
        expect(strips.length).toBeLessThan(allEffects.length);
        expect(document.querySelector('[data-effect-id="echo"]')).toBeTruthy();
    });
});
