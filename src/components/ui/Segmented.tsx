export interface SegmentedOption<T extends string | number> {
    value: T;
    label: string;
    disabled?: boolean;
    /** Shown when the mouse rests on it. */
    title?: string;
}

export interface SegmentedProps<T extends string | number> {
    options: SegmentedOption<T>[];
    value: T;
    onChange: (value: T) => void;
    label?: string;
    disabled?: boolean;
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
    size = "md",
    "aria-label": ariaLabel,
}: SegmentedProps<T>) {
    return (
        <div className="flex flex-col gap-1.5">
            {label && <span className="vomic-label">{label}</span>}
            <div
                role="radiogroup"
                aria-label={ariaLabel ?? label}
                className="inline-flex rounded-[var(--vm-radius-control)] border border-[var(--vm-line)] p-0.5"
                style={{ background: "var(--vm-strip)" }}
            >
                {options.map((opt) => {
                    const active = opt.value === value;
                    return (
                        <button
                            key={String(opt.value)}
                            type="button"
                            role="radio"
                            aria-checked={active}
                            disabled={disabled || opt.disabled}
                            title={opt.title}
                            onClick={() => onChange(opt.value)}
                            className="rounded-[var(--vm-radius-small)] transition-colors"
                            style={{
                                padding: size === "sm" ? "3px 9px" : "5px 12px",
                                fontSize: size === "sm" ? "var(--vm-fs-micro)" : "var(--vm-fs-body)",
                                background: active ? "var(--vm-accent)" : "transparent",
                                color: active ? "var(--vm-accent-ink)" : "var(--vm-ink-2)",
                                fontWeight: active ? 600 : 500,
                                opacity: opt.disabled ? 0.4 : undefined,
                                transitionDuration: "var(--vm-dur-quick)",
                            }}
                        >
                            {opt.label}
                        </button>
                    );
                })}
            </div>
        </div>
    );
}
