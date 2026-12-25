import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { DiscoverView } from "./DiscoverView";
import { FALLBACK_DISCOVER } from "./catalogFallback";

describe("DiscoverView", () => {
    it("shows every pack locked, with nothing to press", () => {
        render(<DiscoverView />);
        expect(screen.getByText("Coming soon")).toBeTruthy();
        const packs = within(screen.getByRole("list", { name: "Locked packs" })).getAllByRole("listitem");
        expect(packs).toHaveLength(FALLBACK_DISCOVER.length);
        expect(packs.every((p) => p.getAttribute("aria-disabled") === "true")).toBe(true);
        expect(screen.queryAllByRole("button")).toHaveLength(0);
    });
});
