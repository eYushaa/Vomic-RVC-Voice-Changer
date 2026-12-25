import type { Transition, Variants } from "motion/react";

/**
 * Centralised motion vocabulary.
 *
 * Every animated surface pulls from here so the whole instrument moves with one
 * personality: spring-based, minimal overshoot, no exaggerated bouncing.
 * Durations come from CSS timing tokens for the DOM-driven parts and from
 * these springs for the layout-driven parts (the strips).
 */

export const spring = {
    /** Selection / layout resize — 350-500ms feel, tiny overshoot. */
    select: {
        type: "spring",
        stiffness: 320,
        damping: 34,
        mass: 0.9,
    } satisfies Transition,

    /** Hover nudges — 150-220ms feel, nearly critically damped. */
    hover: {
        type: "spring",
        stiffness: 520,
        damping: 38,
        mass: 0.6,
    } satisfies Transition,

    /** Coordinated neighbour motion. Softer so it reads as a ripple. */
    neighbor: {
        type: "spring",
        stiffness: 260,
        damping: 32,
        mass: 0.9,
    } satisfies Transition,

    /** Entry animations for lists and panels. */
    enter: {
        type: "spring",
        stiffness: 280,
        damping: 30,
        mass: 0.8,
    } satisfies Transition,
} as const;

export const durations = {
    quick: 0.11,
    hover: 0.18,
    select: 0.44,
    color: 0.38,
    slow: 0.72,
    splash: 0.98,
} as const;

/* ---- Reusable variants --------------------------------------------------- */

export const fadeRise: Variants = {
    hidden: { opacity: 0, y: 10 },
    show: { opacity: 1, y: 0, transition: spring.enter },
    exit: { opacity: 0, y: -6, transition: { duration: durations.hover } },
};

export const staggerParent = (stagger = 0.028, delayChildren = 0): Variants => ({
    hidden: {},
    show: {
        transition: { staggerChildren: stagger, delayChildren },
    },
});

/** Horizontal entrance used for the effect strips on first paint. */
export const stripEntrance = (index: number): Variants => ({
    hidden: { opacity: 0, scaleX: 0.86, x: -14 },
    show: {
        opacity: 1,
        scaleX: 1,
        x: 0,
        transition: {
            ...spring.enter,
            delay: 0.18 + index * 0.028,
        },
    },
});

/** Cross-fade used when switching top-level views. */
export const viewTransition: Variants = {
    hidden: { opacity: 0, y: 8 },
    show: { opacity: 1, y: 0, transition: { ...spring.enter, delay: 0.02 } },
    exit: { opacity: 0, y: -6, transition: { duration: durations.hover } },
};

export const overlayTransition: Variants = {
    hidden: { opacity: 0 },
    show: { opacity: 1, transition: { duration: durations.hover } },
    exit: { opacity: 0, transition: { duration: durations.hover } },
};
