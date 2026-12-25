/** Faint still rings behind the microphone. */
export function AmbientField() {
    return (
        <svg
            viewBox="-300 -300 600 600"
            className="pointer-events-none absolute inset-0 h-full w-full"
            fill="none"
            stroke="rgb(var(--vm-accent-rgb))"
            aria-hidden="true"
        >
            {[190, 236, 282].map((r, i) => (
                <circle key={r} cy={-20} r={r} strokeWidth="1.5" opacity={0.1 - i * 0.03} />
            ))}
        </svg>
    );
}
