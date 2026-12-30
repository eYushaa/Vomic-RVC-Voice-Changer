import { bridge, isTauri } from "@/core/audio/tauri-bridge";

export const REPOSITORY = "https://github.com/eYushaa/Vomic-RVC-Voice-Changer";

/** Vomic on GitHub, in the browser. */
export function openRepository(): void {
    if (isTauri()) void bridge.openUrl(REPOSITORY).catch(() => undefined);
    else window.open(REPOSITORY, "_blank", "noopener");
}
