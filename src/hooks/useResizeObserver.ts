import { useEffect, useRef, useState, type RefObject } from "react";

/**
 * Observe an element's size. Returns a ref to attach and the latest box.
 * Uses ResizeObserver where available and falls back to a window resize
 * listener so jsdom-based tests still get a usable (zero) box.
 */
export function useResizeObserver<T extends HTMLElement>(): {
    ref: RefObject<T>;
    width: number;
    height: number;
} {
    const ref = useRef<T>(null);
    const [size, setSize] = useState({ width: 0, height: 0 });

    useEffect(() => {
        const el = ref.current;
        if (!el) return;

        if (typeof ResizeObserver === "undefined") {
            const measure = () =>
                setSize({ width: el.clientWidth, height: el.clientHeight });
            measure();
            window.addEventListener("resize", measure);
            return () => window.removeEventListener("resize", measure);
        }

        const ro = new ResizeObserver((entries) => {
            const entry = entries[0];
            if (!entry) return;
            const box = entry.contentRect;
            setSize({ width: box.width, height: box.height });
        });
        ro.observe(el);
        setSize({ width: el.clientWidth, height: el.clientHeight });
        return () => ro.disconnect();
    }, []);

    return { ref, width: size.width, height: size.height };
}
