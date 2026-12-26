import { IconLock } from "@/components/icons";
import { Soon } from "./Soon";

export interface SegmentedOption<T extends string | number> {
    value: T;
    label: string;
    disabled?: boolean;
    /** Does nothing yet: locked, and marked as such. */
    soon?: boolean;
    /** Shown when the mouse rests on it. */
    title?: string;
}

export interface SegmentedProps<T extends string | number> {
    options: SegmentedOption<T>[];
    value: T;
    onChange: (value: T) => void;
    label?: string;
    disabled?: boolean;
    /** The whole choice does nothing yet. */
    soon?: boolean;
    /** Compact variant used inside dense parameter rows. */
    size?: "sm" | "md";
    "aria-label"?: string;
}

/** A small segmented control with a sliding accent indicator. */
export function Segmented<T extends string | number>({
    options,
    value,
    onChange,
    label,
    disabled,
    soon,
    size = "md",
    "aria-label": ariaLabel,
}: SegmentedProps<T>) {
    return (
        <div className="flex flex-col gap-1.5">
            {(label || soon) && (
                <div className="flex items-baseline justify-between gap-2">
                    {label && <span className="vomic-label">{label}</span>}
                    {soon && <Soon />}
                </div>
            )}
            <div
                role="radiogroup"
                aria-label={ariaLabel ?? label}
                className="inline-flex items-center rounded-[var(--vm-radius-control)] border border-[var(--vm-line)] p-0.5"
                style={{ background: "var(--vm-strip)" }}
            >
                {options.map((opt) => {
                    const active = opt.value === value && !soon;
                    return (
                        <button
                            key={String(opt.value)}
                            type="button"
                            role="radio"
                            aria-checked={active}
                            disabled={disabled || soon || opt.disabled || opt.soon}
                            title={opt.soon ? "Coming soon" : opt.title}
                            onClick={() => onChange(opt.value)}
                            className="rounded-[var(--vm-radius-small)] transition-colors"
                            style={{
                                padding: size === "sm" ? "3px 9px" : "5px 12px",
                                fontSize: size === "sm" ? "var(--vm-fs-micro)" : "var(--vm-fs-body)",
                                background: active ? "var(--vm-accent)" : "transparent",
                                color: active ? "var(--vm-accent-ink)" : "var(--vm-ink-2)",
                                fontWeight: active ? 600 : 500,
                                opacity: soon || opt.soon || opt.disabled ? 0.4 : undefined,
                                transitionDuration: "var(--vm-dur-quick)",
                            }}
                        >
                            {opt.soon && <IconLock width={11} height={11} className="mr-1 inline-block align-[-1px]" />}
                            {opt.label}
                        </button>
                    );
                })}
                {!soon && options.some((opt) => opt.soon) && (
                    <span className="ml-auto px-2 text-ink-3" style={{ fontSize: "var(--vm-fs-micro)" }}>
                        Coming soon
                    </span>
                )}
            </div>
        </div>
    );
}
