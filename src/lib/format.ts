import { useLanguage } from "@/i18n";

/**
 * Formatting helpers. All numeric read-outs in the UI funnel through here so
 * units, padding and precision stay consistent across every surface.
 */

/** Human-readable byte size, e.g. `1.4 MB`. */
export function formatBytes(bytes: number, decimals = 1): string {
    if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
    const units = ["B", "KB", "MB", "GB", "TB"];
    const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
    const value = bytes / Math.pow(1024, i);
    const fixed = i === 0 ? 0 : decimals;
    return `${value.toFixed(fixed)} ${units[i]}`;
}

/** `mm:ss.cs` (centiseconds) — the recording timer format. */
export function formatDuration(ms: number): string {
    const total = Math.max(0, Math.floor(ms));
    const minutes = Math.floor(total / 60000);
    const seconds = Math.floor((total % 60000) / 1000);
    const centis = Math.floor((total % 1000) / 10);
    return `${pad(minutes)}:${pad(seconds)}.${pad(centis)}`;
}

/** Short `m:ss` for lists where centisecond precision is noise. */
export function formatDurationShort(ms: number): string {
    const total = Math.max(0, Math.floor(ms / 1000));
    const minutes = Math.floor(total / 60);
    const seconds = total % 60;
    return `${minutes}:${pad(seconds)}`;
}

/** Frequency with automatic Hz/kHz switching. */
export function formatFrequency(hz: number): string {
    if (!Number.isFinite(hz)) return "—";
    if (hz >= 1000) return `${(hz / 1000).toFixed(hz >= 10000 ? 1 : 2)} kHz`;
    return `${Math.round(hz)} Hz`;
}

/** Signed decibel value, e.g. `+3.5 dB`. */
export function formatDb(db: number, digits = 1): string {
    const sign = db > 0 ? "+" : "";
    return `${sign}${db.toFixed(digits)} dB`;
}

/** Percentage with the trailing `%`. */
export function formatPercent(fraction: number, digits = 0): string {
    return `${(fraction * 100).toFixed(digits)}%`;
}

/** Latency in ms, rounded. */
export function formatLatency(ms: number): string {
    return `${Math.round(ms)} ms`;
}

let formatter: { language: string; dates: Intl.DateTimeFormat } | null = null;

/** Making one takes long, and a list asks for many dates. */
function dates(): Intl.DateTimeFormat {
    const { language } = useLanguage.getState();
    if (formatter?.language !== language) {
        formatter = { language, dates: new Intl.DateTimeFormat(language, { dateStyle: "medium", calendar: "gregory" }) };
    }
    return formatter.dates;
}

/** ISO timestamp to a compact local date. */
export function formatDate(iso: string): string {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "—";
    return dates().format(d);
}

/** Generic number formatter with fixed precision and an optional unit. */
export function formatValue(value: number, digits = 2, unit?: string): string {
    const rendered = value.toFixed(digits);
    return unit ? `${rendered} ${unit}` : rendered;
}

function pad(n: number): string {
    return n.toString().padStart(2, "0");
}
