import { useCallback, useLayoutEffect, useRef, useState, type ReactNode } from "react";

/** Rows kept ready above and below what can be seen. */
const SPARE = 2;

export interface RowsProps<T> {
    items: T[];
    /** Above the first row, scrolls with it. */
    header?: ReactNode;
    /** Height of a row before one has been measured. */
    guess: number;
    className?: string;
    "aria-label"?: string;
    /** Has to return a `<li>`. `entering`: it is among those the list opens with. */
    children: (item: T, index: number, entering: boolean) => ReactNode;
}

/**
 * A list that scrolls. Only the rows in sight exist, so a thousand recordings
 * cost no more than ten. The first row may be taller than the others.
 */
export function Rows<T>({ items, header, guess, className = "", "aria-label": label, children }: RowsProps<T>) {
    const scroller = useRef<HTMLDivElement>(null);
    const list = useRef<HTMLUListElement>(null);
    const heights = useRef({ first: guess, row: guess });
    const opened = useRef(false);
    const [[from, to], setRange] = useState<[number, number]>([0, 6]);

    const look = useCallback(() => {
        const box = scroller.current;
        const ul = list.current;
        if (!box || !ul) return;
        const { first, row } = heights.current;
        const above = box.scrollTop - ul.offsetTop - first;
        // Moves on in pairs: half as many renders while scrolling.
        const start = Math.max(0, Math.floor((1 + above / row - SPARE) / 2) * 2);
        const end = Math.ceil((1 + (above + (box.clientHeight || 900)) / row + SPARE) / 2) * 2;
        setRange((now) => (now[0] === start && now[1] === end ? now : [start, end]));
    }, []);

    useLayoutEffect(() => {
        const box = scroller.current;
        const ul = list.current;
        if (!box || !ul) return;
        const measure = () => {
            const rows = [...ul.children].filter((li): li is HTMLElement => li instanceof HTMLElement && li.dataset.gap === undefined);
            const [one, two] = rows;
            // The new take is still growing when it is measured: the others tell the height.
            if (two?.offsetHeight) heights.current.row = two.offsetHeight;
            if (one?.offsetHeight && ul.firstElementChild === one) heights.current.first = Math.max(one.offsetHeight, heights.current.row);
            look();
        };
        measure();
        const observer = new ResizeObserver(measure);
        observer.observe(box);
        return () => observer.disconnect();
    }, [look, items.length === 0]);

    useLayoutEffect(() => {
        opened.current = true;
    }, []);

    const last = Math.min(items.length, to);
    const first = Math.min(from, Math.max(0, last - 1));
    const { first: tall, row } = heights.current;
    return (
        <div ref={scroller} onScroll={look} className={`overflow-y-auto overflow-x-hidden ${className}`}>
            {header}
            <ul ref={list} aria-label={label}>
                {first > 0 && <li key="above" data-gap="" aria-hidden="true" style={{ height: tall + (first - 1) * row }} />}
                {items.slice(first, last).map((item, i) => children(item, first + i, !opened.current))}
                {last < items.length && <li key="below" data-gap="" aria-hidden="true" style={{ height: (items.length - last) * row }} />}
            </ul>
        </div>
    );
}
