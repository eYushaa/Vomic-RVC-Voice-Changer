import { fromEngine } from "@/i18n";

/**
 * What went wrong, in the words of the engine. Tauri rejects with plain
 * strings and objects as well as errors; empty when there is nothing to read.
 */
export function errorText(err: unknown): string {
    if (typeof err === "string") return err;
    return err && typeof err === "object" && "message" in err ? String(err.message) : "";
}

/** The same in the language of the app. */
export const describeError = (err: unknown): string => fromEngine(errorText(err));
