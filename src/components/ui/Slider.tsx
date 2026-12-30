import { useCallback, useRef } from "react";
import { formatValue } from "@/lib/format";
import { Soon } from "./Soon";

export interface SliderProps {
    value: number;
    min: number;
    max: number;
    step?: number;
    unit?: string;
    /** Decimal places for the read-out. */
    digits?: number;
    label?: string;
    disabled?: boolean;
    /** Does nothing yet: locked, and marked as such. */
    soon?: boolean;
    onChange: (value: number) => void;
    /** Called once when the drag ends (commit point for the DSP engine). */
    onCommit?: (value: number) => void;
    "aria-label"?: string;
    className?: string;
}

/**
 * Accent-aware slider. Uses a native range input under the hood (free keyboard
 * support, correct ARIA) with the track painted via a CSS gradient so it stays
 * themable and grabs the current accent without JS on every move.
 */
export function Slider({
    value,
    min,
    max,
    step = 0.01,
    unit,
    digits = 2,
    label,
    disabled,
    soon,
    onChange,
    onCommit,
    className,
    "aria-label": ariaLabel,
}: SliderProps) {
    const inputRef = useRef<HTMLInputElement>(null);
    const pct = max > min ? ((value - min) / (max - min)) * 100 : 0;
    const displayValue = unit === "%" && min >= 0 && max <= 1 ? value * 100 : value;

    const commit = useCallback(() => {
        if (inputRef.current) onCommit?.(Number(inputRef.current.value));
    }, [onCommit]);

    return (
        <div className={["flex flex-col gap-1.5", className].filter(Boolean).join(" ")}>
            {(label || unit) && (
                <div className="flex items-baseline justify-between gap-2">
                    {label && <span className="vomic-label min-w-0 truncate">{label}</span>}
                    {soon ? (
                        <Soon />
                    ) : (
                        <span className="vomic-tech shrink-0 text-ink-2">{formatValue(displayValue, digits, unit)}</span>
                    )}
                </div>
            )}
            <input
                ref={inputRef}
                type="range"
                className="vomic-range no-drag"
                min={min}
                max={max}
                step={step}
                value={value}
                disabled={disabled || soon}
                aria-label={ariaLabel ?? label}
                onChange={(e) => onChange(Number(e.target.value))}
                onPointerUp={commit}
                onKeyUp={commit}
                style={{
                    background: `linear-gradient(var(--vm-forward), var(--vm-accent) 0%, var(--vm-accent) ${pct}%, var(--vm-line-strong) ${pct}%, var(--vm-line-strong) 100%)`,
                }}
            />
        </div>
    );
}
