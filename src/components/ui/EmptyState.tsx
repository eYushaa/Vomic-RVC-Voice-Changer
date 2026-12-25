import type { ReactNode } from "react";

export interface EmptyStateProps {
    title: string;
    description?: string;
    icon?: ReactNode;
    action?: ReactNode;
}

/** Quiet, centered empty placeholder with generous negative space. */
export function EmptyState({ title, description, icon, action }: EmptyStateProps) {
    return (
        <div className="flex h-full flex-col items-center justify-center gap-3 px-8 text-center">
            {icon && <div className="text-ink-3" style={{ opacity: 0.7 }}>{icon}</div>}
            <div className="vomic-heading" style={{ fontSize: "var(--vm-fs-effect)" }}>
                {title}
            </div>
            {description && (
                <p className="max-w-[42ch] text-ink-3" style={{ fontSize: "var(--vm-fs-desc)" }}>
                    {description}
                </p>
            )}
            {action && <div className="mt-1">{action}</div>}
        </div>
    );
}
