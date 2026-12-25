import { useEffect, useRef, useState } from "react";

/**
 * Smoothly tween a numeric value toward its target over `durationMs`.
 * Used for read-outs like the latency figure so they glide instead of jumping.
 * Falls back to the exact target immediately when `disabled` (reduced motion).
 */
export function useAnimatedNumber(target: number, durationMs = 380, disabled = false): number {
    const [value, setValue] = useState(target);
    const fromRef = useRef(target);
    const startRef = useRef(0);
    const rafRef = useRef(0);

    useEffect(() => {
        if (disabled || durationMs <= 0) {
            fromRef.current = target;
            setValue(target);
            return;
        }
        fromRef.current = value;
        startRef.current = performance.now();

        const step = (now: number) => {
            const t = Math.min(1, (now - startRef.current) / durationMs);
            // easeOutCubic for a settled, premium feel.
            const eased = 1 - Math.pow(1 - t, 3);
            setValue(fromRef.current + (target - fromRef.current) * eased);
            if (t < 1) rafRef.current = requestAnimationFrame(step);
        };
        rafRef.current = requestAnimationFrame(step);
        return () => cancelAnimationFrame(rafRef.current);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [target, durationMs, disabled]);

    return value;
}
