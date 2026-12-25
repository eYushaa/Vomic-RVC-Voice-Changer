import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { DEFAULT_SETTINGS, useSettingsStore } from "@/state/useSettingsStore";
import { ServerTab } from "./ServerTab";

const server = () => useSettingsStore.getState().settings.server;

describe("ServerTab", () => {
    beforeEach(() => useSettingsStore.getState().replace(DEFAULT_SETTINGS));
    afterEach(cleanup);

    it("is off at first and makes a key when switched on", () => {
        render(<ServerTab />);
        expect(server()).toEqual({ enabled: false, port: 7755, key: "" });
        fireEvent.click(screen.getByRole("switch", { name: "Local server" }));
        expect(server().enabled).toBe(true);
        expect(server().key).toMatch(/^[0-9a-f]{48}$/);

        const first = server().key;
        fireEvent.click(screen.getByRole("switch", { name: "Local server" }));
        fireEvent.click(screen.getByRole("switch", { name: "Local server" }));
        expect(server().key).toBe(first);
        fireEvent.click(screen.getByRole("button", { name: "New key" }));
        expect(server().key).not.toBe(first);
    });

    it("takes only a port that exists", () => {
        render(<ServerTab />);
        const port = screen.getByRole("textbox", { name: "Port" }) as HTMLInputElement;
        for (const [typed, kept] of [["80", 7755], ["70000", 7755], ["abc", 7755], ["9000", 9000]] as const) {
            fireEvent.change(port, { target: { value: typed } });
            fireEvent.blur(port);
            expect(server().port).toBe(kept);
            expect(port.value).toBe(String(kept));
        }
    });
});
