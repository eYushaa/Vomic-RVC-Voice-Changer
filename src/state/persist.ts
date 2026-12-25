/**
 * Safe localStorage access.
 *
 * The Tauri webview and jsdom both expose `localStorage`, but it can throw
 * (private mode, quota, disabled storage). Every access is guarded so a
 * storage failure degrades to in-memory behaviour instead of crashing.
 */

const PREFIX = "vomic:";

export const storage = {
    get<T>(key: string, fallback: T): T {
        try {
            if (typeof localStorage === "undefined") return fallback;
            const raw = localStorage.getItem(PREFIX + key);
            if (raw == null) return fallback;
            return JSON.parse(raw) as T;
        } catch {
            return fallback;
        }
    },

    set<T>(key: string, value: T): void {
        try {
            if (typeof localStorage === "undefined") return;
            localStorage.setItem(PREFIX + key, JSON.stringify(value));
        } catch {
            /* storage unavailable — ignore */
        }
    },

    remove(key: string): void {
        try {
            if (typeof localStorage === "undefined") return;
            localStorage.removeItem(PREFIX + key);
        } catch {
            /* ignore */
        }
    },

    /** Clear every key this app owns (used by "clear local data"). */
    clearAll(): void {
        try {
            if (typeof localStorage === "undefined") return;
            const doomed: string[] = [];
            for (let i = 0; i < localStorage.length; i += 1) {
                const k = localStorage.key(i);
                if (k && k.startsWith(PREFIX)) doomed.push(k);
            }
            doomed.forEach((k) => localStorage.removeItem(k));
        } catch {
            /* ignore */
        }
    },
};
