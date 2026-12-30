import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { Rows } from "./Rows";

afterEach(cleanup);

const items = Array.from({ length: 1000 }, (_, i) => `row ${i}`);
const list = (rows: string[]) => (
    <Rows items={rows} guess={100} aria-label="rows">
        {(item) => <li key={item}>{item}</li>}
    </Rows>
);

it("only the rows in sight exist, wherever the list is scrolled to", () => {
    render(list(items));
    const box = screen.getByRole("list").parentElement!;
    Object.defineProperty(box, "clientHeight", { value: 500 });
    const shown = () => screen.getAllByText(/^row/).map((li) => Number(li.textContent!.slice(4)));

    fireEvent.scroll(box);
    expect(shown()[0]).toBe(0);
    expect(shown().length).toBeLessThan(20);

    box.scrollTop = 50_000;
    fireEvent.scroll(box);
    expect(shown().length).toBeLessThan(20);
    expect(shown()).toContain(500);
    expect(shown()).toContain(504);
    // What is missing keeps its room, so the scroll bar does not jump.
    const gaps = [...box.querySelectorAll<HTMLElement>("[data-gap]")].map((li) => parseFloat(li.style.height));
    expect(gaps[0] + gaps[1] + shown().length * 100).toBe(100_000);

    box.scrollTop = 99_500;
    fireEvent.scroll(box);
    expect(shown().at(-1)).toBe(999);
});

it("keeps showing something when most of the rows go away", () => {
    const { rerender } = render(list(items));
    const box = screen.getByRole("list").parentElement!;
    box.scrollTop = 50_000;
    fireEvent.scroll(box);
    rerender(list(items.slice(0, 3)));
    expect(screen.getAllByText(/^row/).length).toBeGreaterThan(0);
});
