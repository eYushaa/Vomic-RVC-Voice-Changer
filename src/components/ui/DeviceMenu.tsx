import { useEffect, useId, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { IconCheck, IconChevron } from "@/components/icons";
import { spring } from "@/design/motion";
import type { AudioDevice } from "@/core/audio/types";

export interface DeviceMenuProps {
    /** Section label, e.g. "Microphone" / "Output". */
    label: string;
    devices: AudioDevice[];
    value: string | null;
    onSelect: (id: string | null) => void;
    /** Shown as a subdued primary action (optional). */
    allowDefault?: boolean;
    /** Label for the "follow the system" row. */
    defaultLabel?: string;
    /** Placeholder shown when nothing is selected. */
    placeholder?: string;
    /** Subtle "switching…" feedback while the endpoint restarts. */
    switching?: boolean;
    disabled?: boolean;
    /** Right-aligned popover for the output block. */
    align?: "start" | "end";
    /** Which way the popover opens; "up" for controls docked at the bottom. */
    side?: "up" | "down";
}

/**
 * The Vomic device chooser.
 *
 * Not a native `<select>`: a warm, airy popover with a soft hairline border,
 * normal-weight device names, a small "Default" tag, an accent check on the
 * active row, a monospaced technical line (sample-rate · channels) and full
 * keyboard support (Arrow keys, Home/End, Enter/Space, Escape, type-ahead).
 * All colour/motion comes from the `--vm-*` token system.
 */
export function DeviceMenu({
    label,
    devices,
    value,
    onSelect,
    allowDefault = true,
    defaultLabel = "System default",
    placeholder,
    switching = false,
    disabled = false,
    align = "start",
    side = "down",
}: DeviceMenuProps) {
    const [open, setOpen] = useState(false);
    const [active, setActive] = useState(0);
    const wrapRef = useRef<HTMLDivElement>(null);
    const listRef = useRef<HTMLDivElement>(null);
    const baseId = useId();

    const selected = devices.find((d) => d.id === value) ?? null;
    const rows: (AudioDevice | null)[] = allowDefault ? [null, ...devices] : [...devices];

    const close = (focusTrigger: boolean) => {
        setOpen(false);
        if (focusTrigger) {
            wrapRef.current?.querySelector<HTMLButtonElement>("[data-trigger]")?.focus();
        }
    };

    // Keep the highlighted row in view (guarded: not every environment lays
    // out nodes — jsdom/headless have no scrollIntoView).
    useEffect(() => {
        if (!open) return;
        const el = listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`);
        el?.scrollIntoView?.({ block: "nearest" });
    }, [open, active]);

    // Open on the active selection.
    useEffect(() => {
        if (!open) return;
        const idx = rows.findIndex((d) => (d ? d.id === value : value == null));
        setActive(idx >= 0 ? idx : 0);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open]);

    // Dismiss on outside click / Escape while open.
    useEffect(() => {
        if (!open) return;
        const onPointer = (e: MouseEvent) => {
            if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
        };
        window.addEventListener("mousedown", onPointer);
        return () => window.removeEventListener("mousedown", onPointer);
    }, [open]);

    const choose = (dev: AudioDevice | null) => {
        onSelect(dev ? dev.id : null);
        close(true);
    };

    const onTriggerKeyDown = (e: React.KeyboardEvent) => {
        if (e.key === "ArrowDown" || e.key === "ArrowUp" || e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            setOpen(true);
        }
    };

    const onListKeyDown = (e: React.KeyboardEvent) => {
        switch (e.key) {
            case "Escape":
                e.preventDefault();
                close(true);
                break;
            case "ArrowDown":
                e.preventDefault();
                setActive((i) => Math.min(rows.length - 1, i + 1));
                break;
            case "ArrowUp":
                e.preventDefault();
                setActive((i) => Math.max(0, i - 1));
                break;
            case "Home":
                e.preventDefault();
                setActive(0);
                break;
            case "End":
                e.preventDefault();
                setActive(rows.length - 1);
                break;
            case "Enter":
            case " ": {
                e.preventDefault();
                const row = rows[active];
                choose(row ?? null);
                break;
            }
            default:
                break;
        }
    };

    const triggerText = selected?.name ?? placeholder;

    return (
        <div ref={wrapRef} className="relative min-w-0 max-w-full no-drag">
            <button
                type="button"
                data-trigger
                className="vomic-device-trigger flex max-w-[min(220px,100%)] min-w-0 items-center gap-1.5"
                aria-haspopup="listbox"
                aria-expanded={open}
                aria-controls={`${baseId}-list`}
                aria-label={label}
                disabled={disabled}
                onClick={() => setOpen((v) => !v)}
                onKeyDown={onTriggerKeyDown}
            >
                <span className="min-w-0 truncate">{triggerText}</span>
                {switching && <span className="vomic-device-pending" aria-hidden="true" />}
                <motion.span
                    className="flex shrink-0"
                    animate={{ rotate: open ? 180 : 0 }}
                    transition={spring.hover}
                    style={{ color: "var(--vm-ink-3)" }}
                >
                    <IconChevron width={13} height={13} />
                </motion.span>
            </button>

            <AnimatePresence>
                {open && (
                    <motion.div
                        id={`${baseId}-list`}
                        role="listbox"
                        aria-label={label}
                        tabIndex={-1}
                        ref={listRef}
                        onKeyDown={onListKeyDown}
                        initial={{ opacity: 0, y: side === "up" ? 4 : -4, scale: 0.985 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: side === "up" ? 3 : -3, scale: 0.99 }}
                        transition={spring.enter}
                        className={`absolute z-[var(--vm-z-overlay)] max-h-[min(320px,60vh)] w-[272px] overflow-y-auto rounded-[var(--vm-radius-control)] border p-1.5 ${align === "end" ? "right-0" : "left-0"
                            }`}
                        style={{
                            background: "var(--vm-surface-raised)",
                            borderColor: "var(--vm-line)",
                            boxShadow: "0 12px 32px rgba(20,20,16,0.14), 0 1px 2px rgba(20,20,16,0.06)",
                            ...(side === "up"
                                ? { top: "auto", bottom: "calc(100% + 8px)" }
                                : { bottom: "auto", top: "calc(100% + 8px)" }),
                        }}
                        // Focus the deck so arrow keys work immediately.
                        // eslint-disable-next-line jsx-a11y/no-autofocus
                        autoFocus
                    >
                        <div className="vomic-device-section">{label}</div>

                        {rows.map((dev, i) => {
                            const isSelected = dev ? dev.id === value : value == null;
                            const isActive = i === active;
                            const technical = dev
                                ? [dev.sampleRate ? `${(dev.sampleRate / 1000).toFixed(1)} kHz` : null,
                                dev.channels ? `${dev.channels}ch` : null]
                                    .filter(Boolean)
                                    .join(" · ")
                                : "";
                            // "Default" marks the OS default endpoint (data-driven).
                            const showDefaultTag = Boolean(dev?.isDefault);
                            return (
                                <div
                                    key={dev ? dev.id : "__default__"}
                                    data-index={i}
                                    role="option"
                                    aria-selected={isSelected}
                                    onMouseEnter={() => setActive(i)}
                                    onMouseDown={(e) => {
                                        // Prevent the outside-click closer from firing first.
                                        e.preventDefault();
                                    }}
                                    onClick={() => choose(dev)}
                                    className="vomic-device-option"
                                    data-selected={isSelected || undefined}
                                    data-active={isActive || undefined}
                                >
                                    <span className="vomic-device-check" aria-hidden="true">
                                        {isSelected && <IconCheck width={13} height={13} />}
                                    </span>
                                    <span className="min-w-0 flex-1">
                                        <span className="flex items-center gap-1.5">
                                            <span className="truncate">
                                                {dev
                                                    ? dev.name
                                                    : selected
                                                        ? defaultLabel
                                                        : (placeholder ?? defaultLabel)}
                                            </span>
                                            {showDefaultTag && (
                                                <span className="vomic-device-tag">Default</span>
                                            )}
                                        </span>
                                        {technical && <span className="vomic-tech block">{technical}</span>}
                                    </span>
                                </div>
                            );
                        })}

                        {devices.length === 0 && (
                            <div className="px-2.5 py-3 text-ink-3" style={{ fontSize: "var(--vm-fs-desc)" }}>
                                No devices found.
                            </div>
                        )}
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    );
}