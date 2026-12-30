import { useEffect, useRef, useState } from "react";
import { useMoves } from "@/design/moves";
import { useAppStore } from "@/state/useAppStore";
import { MIC_VIEWBOX } from "./geometry";

/** Rings run out from the microphone when a recording starts, and back into it when it ends. */
export function RecordingRings() {
    const recording = useAppStore((s) => s.isRecording);
    const lively = useMoves("recording");
    const [turns, setTurns] = useState(0);
    const before = useRef(recording);
    useEffect(() => {
        if (before.current !== recording) setTurns((n) => n + 1);
        before.current = recording;
    }, [recording]);
    if (!lively || turns === 0) return null;

    return (
        <svg
            key={turns}
            data-testid="recording-rings"
            aria-hidden="true"
            viewBox={`0 0 ${MIC_VIEWBOX.width} ${MIC_VIEWBOX.height}`}
            className="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
            fill="none"
            stroke="rgb(var(--vm-accent-rgb))"
        >
            {[0, 1, 2, 3].map((i) => (
                <circle
                    key={i}
                    cx={200}
                    cy={204}
                    r={250}
                    strokeWidth={5 - i}
                    className={recording ? "vomic-ring-out" : "vomic-ring-in"}
                    style={{ animationDelay: `${i * 120}ms` }}
                />
            ))}
        </svg>
    );
}
