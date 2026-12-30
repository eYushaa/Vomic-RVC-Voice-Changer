import { useState } from "react";
import { t } from "@/i18n";
import { eventToAccelerator } from "@/hooks/useHotkeys";

export interface ShortcutRecorderProps {
    value: string;
    onCapture: (accelerator: string) => void;
    onClear: () => void;
    label: string;
}

/** Click to record a key combo; Escape cancels, Backspace clears. */
export function ShortcutRecorder({ value, onCapture, onClear, label }: ShortcutRecorderProps) {
    const [recording, setRecording] = useState(false);

    const onKeyDown = (e: React.KeyboardEvent) => {
        e.preventDefault();
        if (e.key === "Escape") {
            setRecording(false);
            return;
        }
        if (e.key === "Backspace" || e.key === "Delete") {
            onClear();
            setRecording(false);
            return;
        }
        // Ignore lone modifier presses.
        if (["Control", "Alt", "Shift", "Meta"].includes(e.key)) return;
        const accel = eventToAccelerator(e.nativeEvent);
        onCapture(accel);
        setRecording(false);
    };

    return (
        <button
            type="button"
            aria-label={t("settings.shortcuts.record", { name: label })}
            className="min-w-[130px] rounded-[var(--vm-radius-control)] border px-3 py-1.5 text-center no-drag"
            style={{
                borderColor: recording ? "var(--vm-accent)" : "var(--vm-line)",
                background: "var(--vm-strip)",
                color: recording ? "var(--vm-accent)" : "var(--vm-ink-2)",
                fontFamily: "var(--vm-font-mono)",
                fontSize: "var(--vm-fs-micro)",
            }}
            onClick={() => setRecording(true)}
            onKeyDown={recording ? onKeyDown : undefined}
            onBlur={() => setRecording(false)}
        >
            {recording ? t("settings.shortcuts.press") : value || t("settings.shortcuts.unset")}
        </button>
    );
}
