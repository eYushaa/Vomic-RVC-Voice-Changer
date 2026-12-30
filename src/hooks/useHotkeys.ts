import { useEffect, useRef } from "react";
import { t } from "@/i18n";
import { useSettingsStore } from "@/state/useSettingsStore";
import { useAppStore } from "@/state/useAppStore";
import { bridge, isTauri, subscribe } from "@/core/audio/tauri-bridge";
import { VOMIC_EVENTS } from "@/core/audio/types";

export interface HotkeyActions {
    toggleMute: () => void;
    toggleRecord: () => void;
    pauseRecord: () => void;
    toggleMonitor: () => void;
    cycleEffect: (direction: 1 | -1) => void;
    pushToTalkStart: () => void;
    pushToTalkEnd: () => void;
    openSettings: () => void;
}

const KEY_ALIASES: Record<string, string> = {
    " ": "Space",
    SPACE: "Space",
    COMMA: ",",
    PERIOD: ".",
    BRACKETLEFT: "[",
    BRACKETRIGHT: "]",
    MINUS: "-",
    EQUAL: "=",
    SLASH: "/",
    BACKSLASH: "\\",
    SEMICOLON: ";",
    QUOTE: "'",
    BACKQUOTE: "`",
};

/** Normalise both DOM and Tauri/OS accelerator strings to canonical form (`Ctrl+Shift+M`). */
export function normalizeAccelerator(accel: string): string {
    if (!accel.trim()) return "";
    const rawParts = accel
        .split("+")
        .map((p) => p.trim())
        .filter(Boolean);
    let ctrl = false;
    let alt = false;
    let shift = false;
    let main = "";

    for (const part of rawParts) {
        const upper = part.toUpperCase();
        if (upper === "CTRL" || upper === "CONTROL" || upper === "COMMANDORCONTROL" || upper === "CMDORCTRL" || upper === "META" || upper === "SUPER" || upper === "CMD") {
            ctrl = true;
        } else if (upper === "ALT" || upper === "OPTION") {
            alt = true;
        } else if (upper === "SHIFT") {
            shift = true;
        } else if (upper.startsWith("KEY") && part.length === 4) {
            main = part.slice(3).toUpperCase();
        } else if (upper.startsWith("DIGIT") && part.length === 6) {
            main = part.slice(5);
        } else if (KEY_ALIASES[upper]) {
            main = KEY_ALIASES[upper];
        } else if (part.length === 1) {
            main = part.toUpperCase();
        } else {
            main = part;
        }
    }

    const out: string[] = [];
    if (ctrl) out.push("Ctrl");
    if (alt) out.push("Alt");
    if (shift) out.push("Shift");
    if (main) out.push(main);
    return out.join("+");
}

/** Normalise a keyboard event into a Tauri-style accelerator string. */
export function eventToAccelerator(e: KeyboardEvent): string {
    const parts: string[] = [];
    if (e.ctrlKey || e.metaKey) parts.push("Ctrl");
    if (e.altKey) parts.push("Alt");
    if (e.shiftKey) parts.push("Shift");
    const rawKey = e.key === " " ? "Space" : e.key.length === 1 ? e.key.toUpperCase() : e.key;
    if (!["Control", "Alt", "Shift", "Meta"].includes(rawKey)) parts.push(rawKey);
    return normalizeAccelerator(parts.join("+"));
}

function isEditableTarget(target: EventTarget | null): boolean {
    if (!(target instanceof HTMLElement)) return false;
    const tag = target.tagName;
    return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable;
}

/**
 * Bind the user's configured shortcuts. Under Tauri the OS-level accelerator
 * registry is also updated via the bridge and `vomic://shortcut` events are
 * handled even when unfocused; the in-window listener covers browser mode.
 */
export function useHotkeys(actions: HotkeyActions): void {
    const shortcuts = useSettingsStore((s) => s.settings.shortcuts);
    const pushToast = useAppStore((s) => s.pushToast);
    const lastFiredRef = useRef<Record<string, number>>({});

    // Mirror the shortcut table to the native global-shortcut registry.
    useEffect(() => {
        if (!isTauri()) return;
        const list = shortcuts
            .filter((s) => s.accelerator.trim().length > 0)
            .map((s) => ({ id: s.id, accelerator: s.accelerator }));
        void bridge.globalShortcutsSet(list).catch(() => {
            pushToast({ kind: "error", message: t("shortcut.failed") });
        });
    }, [shortcuts, pushToast]);

    // Subscribe to OS global shortcuts forwarded from Rust (`vomic://shortcut`).
    useEffect(() => {
        if (!isTauri()) return;
        let off: (() => void) | null = null;
        void subscribe(VOMIC_EVENTS.shortcut, (payload) => {
            const norm = normalizeAccelerator(payload.accelerator);
            const match = shortcuts.find((s) => normalizeAccelerator(s.accelerator) === norm);
            if (!match) return;
            const now = performance.now();
            if (payload.state === "pressed") {
                if (match.id !== "pushToTalk" && now - (lastFiredRef.current[match.id] ?? 0) < 50) return;
                lastFiredRef.current[match.id] = now;
                dispatch(match.id, "down", actions);
            } else if (match.id === "pushToTalk") {
                dispatch(match.id, "up", actions);
            }
        }).then((u) => {
            off = u;
        });
        return () => {
            off?.();
        };
    }, [shortcuts, actions]);

    useEffect(() => {
        const resolve = (e: KeyboardEvent): string => eventToAccelerator(e);
        const onKeyDown = (e: KeyboardEvent) => {
            if (isEditableTarget(e.target)) return;
            const accel = resolve(e);
            const match = shortcuts.find((s) => normalizeAccelerator(s.accelerator) === accel);
            if (!match) return;
            if (e.repeat) return;
            const now = performance.now();
            if (match.id !== "pushToTalk" && now - (lastFiredRef.current[match.id] ?? 0) < 50) return;
            lastFiredRef.current[match.id] = now;
            e.preventDefault();
            dispatch(match.id, "down", actions);
        };
        const onKeyUp = (e: KeyboardEvent) => {
            if (isEditableTarget(e.target)) return;
            const accel = resolve(e);
            const match = shortcuts.find((s) => normalizeAccelerator(s.accelerator) === accel);
            if (match?.id === "pushToTalk") actions.pushToTalkEnd();
        };
        window.addEventListener("keydown", onKeyDown);
        window.addEventListener("keyup", onKeyUp);
        return () => {
            window.removeEventListener("keydown", onKeyDown);
            window.removeEventListener("keyup", onKeyUp);
        };
    }, [shortcuts, actions]);
}

function dispatch(id: string, phase: "down" | "up", actions: HotkeyActions): void {
    switch (id) {
        case "toggleMute":
            actions.toggleMute();
            break;
        case "toggleRecord":
            if (phase === "down") actions.toggleRecord();
            break;
        case "pauseRecord":
            if (phase === "down") actions.pauseRecord();
            break;
        case "toggleMonitor":
            if (phase === "down") actions.toggleMonitor();
            break;
        case "cycleEffect":
            if (phase === "down") actions.cycleEffect(1);
            break;
        case "pushToTalk":
            if (phase === "down") actions.pushToTalkStart();
            else actions.pushToTalkEnd();
            break;
        case "openSettings":
            if (phase === "down") actions.openSettings();
            break;
        default:
            break;
    }
}
