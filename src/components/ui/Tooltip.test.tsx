import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Tooltip } from "./Tooltip";

/**
 * Guards the "black bubble on hover" bug: icon buttons must never carry a
 * native `title` (which renders the OS bubble). The app's own tooltip must show
 * instead and stay themeable.
 */
describe("Tooltip", () => {
    afterEach(cleanup);

    it("renders the label as an app tooltip, not a native title attribute", () => {
        const { container } = render(
            <Tooltip label="Close">
                <button aria-label="Close window">x</button>
            </Tooltip>,
        );
        const button = screen.getByRole("button", { name: "Close window" });
        expect(button).not.toHaveAttribute("title");

        const tip = container.querySelector(".vomic-tooltip") as HTMLElement;
        expect(tip).not.toBeNull();
        expect(tip).toHaveTextContent("Close");
        // Closed tooltips are hidden from the a11y tree (no phantom "tooltip").
        expect(tip).toHaveAttribute("aria-hidden", "true");
        expect(screen.queryByRole("tooltip")).toBeNull();
    });

    it("reveals on hover and focus, linking via aria-describedby", () => {
        const { container } = render(
            <Tooltip label="Minimize">
                <button aria-label="Minimize window">m</button>
            </Tooltip>,
        );
        const button = screen.getByRole("button", { name: "Minimize window" });
        const tip = container.querySelector(".vomic-tooltip") as HTMLElement;
        expect(tip).not.toBeNull();
        // The wrapper is the element that owns the hover/focus handlers.
        const wrap = tip.parentElement as HTMLElement;

        fireEvent.mouseEnter(wrap);
        expect(screen.getByRole("tooltip")).toHaveTextContent("Minimize");
        expect(button.getAttribute("aria-describedby") ?? "").toBe(tip.id);

        fireEvent.mouseLeave(wrap);
        expect(screen.queryByRole("tooltip")).toBeNull();

        fireEvent.focus(button);
        expect(screen.getByRole("tooltip")).toHaveTextContent("Minimize");
        fireEvent.blur(button);
        expect(screen.queryByRole("tooltip")).toBeNull();
    });

    it("uses the design-system class (warm surface), never an inline black fill", () => {
        const { container } = render(
            <Tooltip label="Maximize">
                <button aria-label="Maximize window">M</button>
            </Tooltip>,
        );
        const tip = container.querySelector(".vomic-tooltip") as HTMLElement;
        expect(tip.className).toContain("vomic-tooltip");
        expect(tip.getAttribute("style") ?? "").not.toMatch(/background/i);
    });

    it("positions below and right-aligned for titlebar corner buttons", () => {
        const { container } = render(
            <Tooltip label="Close" side="bottom" align="end">
                <button aria-label="Close window">x</button>
            </Tooltip>,
        );
        const tip = container.querySelector(".vomic-tooltip") as HTMLElement;
        expect(tip.style.top).toBe("calc(100% + 7px)");
        expect(tip.className).toContain("right-0");
    });
});