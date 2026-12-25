/** @type {import('tailwindcss').Config} */
export default {
    content: ["./index.html", "./src/**/*.{ts,tsx}"],
    darkMode: ["class", '[data-theme="dark"]'],
    theme: {
        extend: {
            colors: {
                // Semantic tokens are resolved from CSS custom properties so both
                // themes (light/dark) and dynamic accent colours stay in one place.
                canvas: "var(--vm-canvas)",
                "canvas-alt": "var(--vm-canvas-alt)",
                surface: "var(--vm-surface)",
                ink: "var(--vm-ink)",
                "ink-2": "var(--vm-ink-2)",
                "ink-3": "var(--vm-ink-3)",
                line: "var(--vm-line)",
                strip: "var(--vm-strip)",
                "strip-hover": "var(--vm-strip-hover)",
                accent: "var(--vm-accent)",
                "accent-ink": "var(--vm-accent-ink)",
                rec: "var(--vm-rec)",
            },
            fontFamily: {
                sans: ["var(--vm-font-sans)"],
                mono: ["var(--vm-font-mono)"],
            },
            borderRadius: {
                strip: "var(--vm-radius-strip)",
            },
            boxShadow: {
                lift: "var(--vm-shadow-lift)",
            },
            transitionTimingFunction: {
                vomic: "cubic-bezier(0.22, 1, 0.36, 1)",
            },
        },
    },
    plugins: [],
};
