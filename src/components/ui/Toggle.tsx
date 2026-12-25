export interface ToggleProps {
    checked: boolean;
    onChange: (checked: boolean) => void;
    label?: string;
    description?: string;
    disabled?: boolean;
    "aria-label"?: string;
}

/** Accessible switch with an animated accent knob. */
export function Toggle({
    checked,
    onChange,
    label,
    description,
    disabled,
    "aria-label": ariaLabel,
}: ToggleProps) {
    return (
        <label className="flex items-center justify-between gap-4">
            {(label || description) && (
                <span className="flex flex-col">
                    {label && <span className="text-ink">{label}</span>}
                    {description && <span className="text-ink-3" style={{ fontSize: "var(--vm-fs-desc)" }}>{description}</span>}
                </span>
            )}
            <button
                type="button"
                role="switch"
                aria-checked={checked}
                aria-label={ariaLabel ?? label}
                disabled={disabled}
                onClick={() => onChange(!checked)}
                className="relative shrink-0 transition-colors"
                style={{
                    width: 38,
                    height: 22,
                    borderRadius: "var(--vm-radius-pill)",
                    background: checked ? "var(--vm-accent)" : "var(--vm-line-strong)",
                    transitionDuration: "var(--vm-dur-hover)",
                }}
            >
                <span
                    className="absolute top-1/2 block -translate-y-1/2 rounded-full transition-transform"
                    style={{
                        width: 16,
                        height: 16,
                        left: 3,
                        background: "#fff",
                        transform: `translate(${checked ? 16 : 0}px, -50%)`,
                        transitionDuration: "var(--vm-dur-hover)",
                        boxShadow: "0 1px 2px rgba(0,0,0,0.2)",
                    }}
                />
            </button>
        </label>
    );
}
