import { useEffect, useState } from "react";
import { useAppStore, type ThemeMode } from "@/state/useAppStore";
import { useSettingsStore } from "@/state/useSettingsStore";

/**
 * Resolve the effective theme (`light`/`dark`) honouring the `system` mode,
 * keeping it in sync with the OS preference while the app is open.
 */
export function useResolvedTheme(): "light" | "dark" {
    const theme = useAppStore((s) => s.theme);
    const [system, setSystem] = useState<"light" | "dark">(() => getSystem());

    useEffect(() => {
        if (typeof window === "undefined" || !window.matchMedia) return;
        const mq = window.matchMedia("(prefers-color-scheme: dark)");
        const onChange = () => setSystem(mq.matches ? "dark" : "light");
        onChange();
        mq.addEventListener?.("change", onChange);
        return () => mq.removeEventListener?.("change", onChange);
    }, []);

    return theme === "system" ? system : theme;
}

/** Read + write theme with a resolved value, for the title-bar toggle. */
export function useTheme(): {
    theme: ThemeMode;
    resolved: "light" | "dark";
    setTheme: (t: ThemeMode) => void;
    cycle: () => void;
} {
    const theme = useAppStore((s) => s.theme);
    const setTheme = useAppStore((s) => s.setTheme);
    const resolved = useResolvedTheme();

    const cycle = () => {
        const next = resolved === "light" ? "dark" : "light";
        setTheme(next);
        useSettingsStore.getState().patch({ appearance: { theme: next } });
    };

    return { theme, resolved, setTheme, cycle };
}

function getSystem(): "light" | "dark" {
    if (typeof window === "undefined" || !window.matchMedia) return "light";
    return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}
