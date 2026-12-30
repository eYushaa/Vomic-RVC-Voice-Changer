import { cloneElement, isValidElement, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";

export interface TooltipProps {
    label: string;
    children: ReactNode;
    side?: "top" | "bottom";
    align?: "center" | "start" | "end";
}

const MARGIN = 8;

const ALIGN_CLASS: Record<NonNullable<TooltipProps["align"]>, string> = {
    center: "left-1/2 -translate-x-1/2",
    start: "left-0",
    end: "right-0",
};

/**
 * The app's own tooltip. Wraps a single focusable child; shows on hover and
 * focus so keyboard users see it too. Kept CSS-only (no portal).
 *
 * Styled with the warm surface tokens — deliberately NOT the native black OS
 * bubble. Native `title=` attributes were removed from icon buttons in favour
 * of this component (the black balon the user reported).
 */
export function Tooltip({ label, children, side = "top", align = "center" }: TooltipProps) {
    const [open, setOpen] = useState(false);
    const id = useId();
    const tip = useRef<HTMLSpanElement>(null);

    // Never past the edge of the window.
    useLayoutEffect(() => {
        const el = tip.current;
        if (!open || !el) return;
        el.style.marginLeft = "";
        const { left, right } = el.getBoundingClientRect();
        const over = Math.max(0, MARGIN - left) - Math.max(0, right - (window.innerWidth - MARGIN));
        if (over !== 0) el.style.marginLeft = `${over}px`;
    }, [open, label]);

    // Describe the *focusable* child, not the generic wrapper, so screen
    // readers associate the hint with the actual button.
    const described =
        isValidElement(children) && open
            ? cloneElement(children as React.ReactElement<{ "aria-describedby"?: string }>, {
                "aria-describedby": id,
            })
            : children;

    return (
        <span
            className="relative inline-flex"
            onMouseEnter={() => setOpen(true)}
            onMouseLeave={() => setOpen(false)}
            onFocus={() => setOpen(true)}
            onBlur={() => setOpen(false)}
        >
            {described}
            <span
                ref={tip}
                id={id}
                // A closed tooltip must not exist in the accessibility tree.
                role={open ? "tooltip" : undefined}
                aria-hidden={!open}
                className={`vomic-tooltip pointer-events-none absolute z-[var(--vm-z-overlay)] whitespace-nowrap transition-opacity ${ALIGN_CLASS[align]}`}
                style={{
                    [side === "top" ? "bottom" : "top"]: "calc(100% + 7px)",
                    opacity: open ? 1 : 0,
                    transitionDuration: "var(--vm-dur-quick)",
                }}
            >
                {label}
            </span>
        </span>
    );
}
