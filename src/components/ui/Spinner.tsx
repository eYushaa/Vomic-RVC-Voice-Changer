import { t } from "@/i18n";
export interface SpinnerProps {
    size?: number;
    label?: string;
}

/** Minimal accent arc spinner. */
export function Spinner({ size = 16, label }: SpinnerProps) {
    return (
        <span
            role="status"
            aria-label={label ?? t("common.loading")}
            className="inline-block animate-spin rounded-full"
            style={{
                width: size,
                height: size,
                border: "2px solid var(--vm-line-strong)",
                borderTopColor: "var(--vm-accent)",
                animationDuration: "800ms",
            }}
        />
    );
}
