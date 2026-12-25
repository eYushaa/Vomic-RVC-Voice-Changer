import { useEffect } from "react";
import { getEffect } from "@/core/effects/catalog";
import { mixHex, readableInk, toRgbTriplet, themeAccent } from "@/design/colors";
import { useAppStore } from "@/state/useAppStore";
import { useSettingsStore } from "@/state/useSettingsStore";
import { useResolvedTheme } from "@/hooks/useTheme";

/**
 * Writes the resolved accent to the `--vm-accent*` CSS custom properties and
 * smoothly tweens between accents when the active effect changes.
 *
 * Tweening is done here with rAF rather than CSS transitions because
 * transitioning a custom property directly is still unreliable across engines;
 * interpolating with `mixHex` gives deterministic, testable results.
 */
export function ThemeController() {
    const activeEffectId = useAppStore((s) => s.activeEffectId);
    const settings = useSettingsStore((s) => s.settings);
    const resolvedTheme = useResolvedTheme();

    useEffect(() => {
        const root = document.documentElement;
        const effect = activeEffectId ? getEffect(activeEffectId) : null;
        const followEffect = settings.appearance.accentFollowsEffect;
        const targetHex = themeAccent(followEffect && effect ? effect.accent : "#343432", resolvedTheme);

        const reduce = settings.appearance.reducedMotion ||
            (typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);

        const current = root.style.getPropertyValue("--vm-accent").trim() || targetHex;
        const start = performance.now();
        const duration = reduce ? 0 : 380;
        let raf = 0;

        const apply = (hex: string) => {
            root.style.setProperty("--vm-accent", hex);
            root.style.setProperty("--vm-accent-rgb", toRgbTriplet(hex));
            root.style.setProperty("--vm-accent-ink", readableInk(hex));
        };

        const step = (now: number) => {
            const t = duration === 0 ? 1 : Math.min(1, (now - start) / duration);
            apply(mixHex(current, targetHex, t));
            if (t < 1) raf = requestAnimationFrame(step);
        };
        raf = requestAnimationFrame(step);

        return () => cancelAnimationFrame(raf);
    }, [activeEffectId, resolvedTheme, settings.appearance.accentFollowsEffect, settings.appearance.reducedMotion]);

    /* ---- interface scale + reduced motion flags on <html> ---- */
    useEffect(() => {
        const root = document.documentElement;
        root.style.fontSize = `${16 * settings.appearance.interfaceScale}px`;
        const reduce = settings.appearance.reducedMotion ||
            (typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
        root.dataset.reducedMotion = String(reduce);
    }, [settings.appearance.interfaceScale, settings.appearance.reducedMotion]);

    /* ---- theme attribute ---- */
    useEffect(() => {
        document.documentElement.dataset.theme = resolvedTheme;
    }, [resolvedTheme]);

    return null;
}
