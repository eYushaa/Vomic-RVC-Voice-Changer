import { fromEngine, t } from "@/i18n";
import { useSetupStore } from "@/state/useSetupStore";
import { LoadProgress } from "./LoadProgress";

const small = { fontSize: "var(--vm-fs-micro)" };
const gigabytes = (bytes: number) => `${(bytes / 1e9).toFixed(1)} GB`;

/** The button that installs what AI voices need, and how far it is. */
export function AiSetup() {
    const { plan, running, progress, error, start, cancel } = useSetupStore();
    if (!plan) return null;
    // Without a reading of the disk (0) the backend decides.
    const full = plan.freeBytes > 0 && plan.freeBytes < plan.diskBytes && plan.downloadBytes > 0;

    if (running) {
        return (
            <div className="flex items-end gap-4" role="status">
                <div className="min-w-0 flex-1">
                    <LoadProgress
                        progress={{
                            modelId: "setup",
                            phase: "downloading",
                            progress: progress?.progress ?? 0,
                            message: progress?.message ?? t("common.starting"),
                        }}
                    />
                </div>
                <button type="button" className="text-ink-2 underline hover:text-ink no-drag" style={small} onClick={cancel}>
                    {t("common.cancel")}
                </button>
            </div>
        );
    }
    return (
        <div className="flex flex-col gap-2">
            <div className="flex items-center gap-4">
                <p className="min-w-0 flex-1 text-ink-2" style={small}>
                    {t("ai.setup.size", { size: gigabytes(plan.downloadBytes) })}
                    {plan.graphics ? ` · ${plan.graphics.replace("NVIDIA GeForce ", "")}` : ""}
                </p>
                <button
                    type="button"
                    className="shrink-0 rounded-[var(--vm-radius-pill)] px-3.5 py-1.5 no-drag disabled:opacity-50"
                    style={{ background: "var(--vm-accent)", color: "var(--vm-accent-ink)", fontSize: "var(--vm-fs-desc)" }}
                    disabled={full}
                    onClick={() => void start()}
                >
                    {error ? t("common.again") : t("ai.setup")}
                </button>
            </div>
            {full && (
                <p style={{ ...small, color: "var(--vm-rec)" }}>
                    {t("ai.setup.space", { needed: gigabytes(plan.diskBytes), free: gigabytes(plan.freeBytes) })}
                </p>
            )}
            {plan.note && (
                <p className="text-ink-2" style={small}>
                    {fromEngine(plan.note)}
                </p>
            )}
            {error && (
                <p role="alert" style={{ ...small, color: "var(--vm-rec)" }}>
                    {fromEngine(error)}
                </p>
            )}
        </div>
    );
}
