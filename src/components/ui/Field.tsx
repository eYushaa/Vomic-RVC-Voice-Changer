import type { ReactNode } from "react";

export interface FieldProps {
    label: string;
    hint?: string;
    /** Stack controls under the label (default) or inline to the right. */
    orientation?: "stack" | "inline";
    children: ReactNode;
}

/** A labelled settings row with an optional muted hint. */
export function Field({ label, hint, orientation = "stack", children }: FieldProps) {
    if (orientation === "inline") {
        return (
            <div className="flex items-center justify-between gap-6 py-1.5">
                <div className="flex flex-col">
                    <span className="text-ink">{label}</span>
                    {hint && (
                        <span className="text-ink-3" style={{ fontSize: "var(--vm-fs-desc)" }}>
                            {hint}
                        </span>
                    )}
                </div>
                <div className="shrink-0">{children}</div>
            </div>
        );
    }
    return (
        <div className="flex flex-col gap-1.5 py-1.5">
            <span className="vomic-label">{label}</span>
            {children}
            {hint && (
                <span className="text-ink-3" style={{ fontSize: "var(--vm-fs-desc)" }}>
                    {hint}
                </span>
            )}
        </div>
    );
}
