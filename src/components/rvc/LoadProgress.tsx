import { fromEngine, textFor, useLanguage } from "@/i18n";
import type { ModelLoadProgress } from "@/core/audio/types";

/** Thin progress bar with the current loading step. */
export function LoadProgress({ progress }: { progress: ModelLoadProgress }) {
    const said = progress.message && fromEngine(progress.message);
    // What the engine says only in English is told by its phase in other languages.
    const known = said && (said !== progress.message || useLanguage.getState().language === "en");
    const percent = Math.round(Math.max(0, Math.min(1, progress.progress)) * 100);
    return (
        <div className="flex flex-col gap-1">
            <div className="flex items-center justify-between text-ink-2" style={{ fontSize: "var(--vm-fs-micro)" }}>
                <span className="truncate">{known ? said : textFor(`ai.phase.${progress.phase}`) ?? progress.phase}</span>
                <span className="tabular">{percent}%</span>
            </div>
            <div className="h-1 w-full overflow-hidden rounded-full" style={{ background: "var(--vm-line-strong)" }}>
                <div
                    className="h-full transition-all"
                    style={{
                        width: `${Math.max(4, percent)}%`,
                        background: progress.phase === "error" ? "var(--vm-rec)" : "var(--vm-accent)",
                    }}
                />
            </div>
        </div>
    );
}
