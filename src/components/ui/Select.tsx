import { useEffect, useId, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { t } from "@/i18n";
import { IconCheck, IconChevron } from "@/components/icons";
import { spring } from "@/design/motion";

export interface SelectOption {
    value: string;
    label: string;
    disabled?: boolean;
}

export interface SelectProps {
    options: SelectOption[];
    value: string;
    onChange: (value: string) => void;
    label?: string;
    placeholder?: string;
    disabled?: boolean;
    "aria-label"?: string;
}

/**
 * A Vomic-styled listbox popover — the shared replacement for the bare native
 * `<select>`. Warm surface, soft hairline border, accent check on the selected
 * row, and full keyboard support (Arrow keys, Home/End, Enter/Space, Escape).
 */
export function Select({
    options,
    value,
    onChange,
    label,
    placeholder,
    disabled,
    "aria-label": ariaLabel,
}: SelectProps) {
    const [open, setOpen] = useState(false);
    const [active, setActive] = useState(0);
    const wrapRef = useRef<HTMLDivElement>(null);
    const baseId = useId();

    const selected = options.find((o) => o.value === value) ?? null;
    const triggerText = selected?.label ?? placeholder ?? t("common.select");

    const close = (focusTrigger: boolean) => {
        setOpen(false);
        if (focusTrigger) {
            wrapRef.current?.querySelector<HTMLButtonElement>("[data-trigger]")?.focus();
        }
    };

    useEffect(() => {
        if (!open) return;
        const idx = options.findIndex((o) => o.value === value);
        setActive(idx >= 0 ? idx : 0);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open]);

    useEffect(() => {
        if (!open) return;
        const onPointer = (e: MouseEvent) => {
            if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
        };
        window.addEventListener("mousedown", onPointer);
        return () => window.removeEventListener("mousedown", onPointer);
    }, [open]);

    const choose = (opt: SelectOption) => {
        if (opt.disabled) return;
        onChange(opt.value);
        close(true);
    };

    const onListKeyDown = (e: React.KeyboardEvent) => {
        switch (e.key) {
            case "Escape":
                e.preventDefault();
                close(true);
                break;
            case "ArrowDown":
                e.preventDefault();
                setActive((i) => Math.min(options.length - 1, i + 1));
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
                setActive(options.length - 1);
                break;
            case "Enter":
            case " ": {
                e.preventDefault();
                const opt = options[active];
                if (opt) choose(opt);
                break;
            }
            default:
                break;
        }
    };

    return (
        <div className="flex flex-col gap-1.5">
            {label && <span className="vomic-label">{label}</span>}
            <div ref={wrapRef} className="relative">
                <button
                    type="button"
                    data-trigger
                    className="flex w-full items-center justify-between gap-2 rounded-[var(--vm-radius-control)] border px-3 py-2 text-start transition-colors"
                    style={{
                        background: "var(--vm-surface)",
                        borderColor: "var(--vm-line)",
                        color: selected ? "var(--vm-ink)" : "var(--vm-ink-3)",
                    }}
                    aria-haspopup="listbox"
                    aria-expanded={open}
                    aria-controls={`${baseId}-list`}
                    aria-label={ariaLabel ?? label}
                    disabled={disabled}
                    onClick={() => setOpen((v) => !v)}
                    onKeyDown={(e) => {
                        if (["ArrowDown", "ArrowUp", "Enter", " "].includes(e.key)) {
                            e.preventDefault();
                            setOpen(true);
                        }
                    }}
                >
                    <span className="truncate">{triggerText}</span>
                    <motion.span
                        className="flex shrink-0"
                        animate={{ rotate: open ? 180 : 0 }}
                        transition={spring.hover}
                        style={{ color: "var(--vm-ink-3)" }}
                    >
                        <IconChevron width={16} height={16} />
                    </motion.span>
                </button>

                <AnimatePresence>
                    {open && (
                        <motion.div
                            id={`${baseId}-list`}
                            role="listbox"
                            aria-label={ariaLabel ?? label}
                            tabIndex={-1}
                            onKeyDown={onListKeyDown}
                            initial={{ opacity: 0, y: -4, scale: 0.985 }}
                            animate={{ opacity: 1, y: 0, scale: 1 }}
                            exit={{ opacity: 0, y: -3, scale: 0.99 }}
                            transition={spring.enter}
                            className="absolute start-0 end-0 z-[var(--vm-z-overlay)] mt-1.5 max-h-[280px] overflow-y-auto rounded-[var(--vm-radius-control)] border p-1.5"
                            style={{
                                background: "var(--vm-surface-raised)",
                                borderColor: "var(--vm-line)",
                                boxShadow:
                                    "0 12px 32px rgba(20,20,16,0.14), 0 1px 2px rgba(20,20,16,0.06)",
                            }}
                        >
                            {options.map((o, i) => {
                                const isSelected = o.value === value;
                                const isActive = i === active;
                                return (
                                    <div
                                        key={o.value}
                                        role="option"
                                        aria-selected={isSelected}
                                        aria-disabled={o.disabled || undefined}
                                        data-selected={isSelected || undefined}
                                        data-active={isActive || undefined}
                                        onMouseEnter={() => setActive(i)}
                                        onMouseDown={(e) => e.preventDefault()}
                                        onClick={() => choose(o)}
                                        className="vomic-device-option"
                                        style={
                                            o.disabled
                                                ? { opacity: 0.4, cursor: "default" }
                                                : undefined
                                        }
                                    >
                                        <span className="vomic-device-check" aria-hidden="true">
                                            {isSelected && <IconCheck width={13} height={13} />}
                                        </span>
                                        <span className="truncate">{o.label}</span>
                                    </div>
                                );
                            })}
                            {options.length === 0 && (
                                <div
                                    className="px-2.5 py-3 text-ink-3"
                                    style={{ fontSize: "var(--vm-fs-desc)" }}
                                >
                                    {t("common.options.none")}
                                </div>
                            )}
                        </motion.div>
                    )}
                </AnimatePresence>
            </div>
        </div>
    );
}
