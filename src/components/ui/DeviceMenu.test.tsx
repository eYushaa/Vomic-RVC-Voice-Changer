import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { DeviceMenu } from "./DeviceMenu";
import type { AudioDevice } from "@/core/audio/types";

const devices: AudioDevice[] = [
    {
        id: "in:shure",
        name: "Shure MV7",
        nativeId: "Shure MV7",
        kind: "input",
        isDefault: true,
        sampleRate: 48000,
        channels: 1,
    },
    {
        id: "in:focusrite",
        name: "Focusrite Scarlett",
        nativeId: "Focusrite Scarlett",
        kind: "input",
        isDefault: false,
        sampleRate: 44100,
        channels: 2,
    },
];

describe("DeviceMenu", () => {
    afterEach(cleanup);

    it("is a custom listbox popover, not a native select", () => {
        const { container } = render(
            <DeviceMenu label="Microphone" devices={devices} value="in:shure" onSelect={() => { }} />,
        );
        expect(container.querySelector("select")).toBeNull();
        const trigger = screen.getByRole("button", { name: "Microphone" });
        expect(trigger).toHaveAttribute("aria-haspopup", "listbox");
        expect(trigger).toHaveAttribute("aria-expanded", "false");
    });

    it("opens, shows a Default tag and technical details, and selects with a click", () => {
        const onSelect = vi.fn();
        render(
            <DeviceMenu label="Microphone" devices={devices} value="in:shure" onSelect={onSelect} />,
        );
        fireEvent.click(screen.getByRole("button", { name: "Microphone" }));

        const list = screen.getByRole("listbox", { name: "Microphone" });
        expect(list).toBeInTheDocument();
        // The "Default" tag marks the OS-default endpoint (Shure has isDefault).
        expect(screen.getByText("Default")).toBeInTheDocument();
        expect(screen.getByText("48.0 kHz · 1ch")).toBeInTheDocument();

        fireEvent.click(screen.getByText("Focusrite Scarlett"));
        expect(onSelect).toHaveBeenCalledWith("in:focusrite");
    });

    it("is keyboard navigable (Arrow keys + Enter) and closes on Escape", () => {
        const onSelect = vi.fn();
        render(
            <DeviceMenu label="Microphone" devices={devices} value="in:shure" onSelect={onSelect} />,
        );
        const trigger = screen.getByRole("button", { name: "Microphone" });

        fireEvent.keyDown(trigger, { key: "ArrowDown" });
        const list = screen.getByRole("listbox", { name: "Microphone" });

        // Rows: [Default, Shure, Focusrite]; start on Shure (index 1).
        fireEvent.keyDown(list, { key: "ArrowDown" }); // -> Focusrite
        fireEvent.keyDown(list, { key: "Enter" });
        expect(onSelect).toHaveBeenCalledWith("in:focusrite");

        // Re-open and verify Escape closes it again. The popover lives inside an
        // AnimatePresence, so assert on the trigger state (synchronous) rather
        // than waiting out the exit animation.
        expect(trigger).toHaveAttribute("aria-expanded", "false");
        fireEvent.click(trigger);
        expect(trigger).toHaveAttribute("aria-expanded", "true");
        const list2 = screen.getByRole("listbox", { name: "Microphone" });
        fireEvent.keyDown(list2, { key: "Escape" });
        expect(trigger).toHaveAttribute("aria-expanded", "false");
    });

    it("marks the selected row with aria-selected", () => {
        render(
            <DeviceMenu label="Microphone" devices={devices} value="in:focusrite" onSelect={() => { }} />,
        );
        fireEvent.click(screen.getByRole("button", { name: "Microphone" }));
        const selected = screen
            .getAllByRole("option")
            .filter((o) => o.getAttribute("aria-selected") === "true");
        expect(selected).toHaveLength(1);
        expect(selected[0]).toHaveTextContent("Focusrite Scarlett");
    });

    it("shows the switching indicator while a device restarts", () => {
        const { container } = render(
            <DeviceMenu
                label="Microphone"
                devices={devices}
                value="in:shure"
                switching
                onSelect={() => { }}
            />,
        );
        expect(container.querySelector(".vomic-device-pending")).not.toBeNull();
    });
});