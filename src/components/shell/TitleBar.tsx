import { motion } from "motion/react";
import { Wordmark, IconSettings, IconSun, IconMoon, IconMinimize, IconMaximize, IconClose } from "@/components/icons";
import { useAppStore, type ViewName } from "@/state/useAppStore";
import { useTheme } from "@/hooks/useTheme";
import { bridge, isTauri } from "@/core/audio/tauri-bridge";
import { spring } from "@/design/motion";
import { Tooltip } from "@/components/ui";

const NAV: { view: ViewName; label: string }[] = [
    { view: "effects", label: "Effects" },
    { view: "recordings", label: "Recordings" },
    { view: "voicelab", label: "Voice Lab" },
    { view: "discover", label: "Discover" },
];

/** Custom title bar: draggable, with nav + theme + window controls. */
export function TitleBar() {
    const view = useAppStore((s) => s.view);
    const setView = useAppStore((s) => s.setView);
    const { resolved, cycle } = useTheme();

    const windowControl = (cmd: "windowMinimize" | "windowMaximize" | "windowClose") => {
        if (isTauri()) void bridge[cmd]().catch(() => undefined);
    };

    return (
        <header
            className="drag relative z-[var(--vm-z-content)] flex h-[var(--vm-titlebar-h)] shrink-0 items-center justify-between px-[var(--vm-margin)]"
        >
            {/* left: wordmark */}
            <span className="vomic-wordmark flex items-center" style={{ height: 24 }}>
                <Wordmark className="h-[22px] w-auto" />
            </span>

            {/* center: nav */}
            <nav className="no-drag absolute left-1/2 flex -translate-x-1/2 items-center gap-1" aria-label="Primary">
                {NAV.map((item) => {
                    const active = view === item.view;
                    return (
                        <button
                            key={item.view}
                            type="button"
                            onClick={() => setView(item.view)}
                            aria-current={active ? "page" : undefined}
                            className="relative rounded-[var(--vm-radius-small)] px-3 py-1.5 transition-colors"
                            style={{
                                color: active ? "var(--vm-ink)" : "var(--vm-ink-2)",
                                fontSize: "var(--vm-fs-nav)",
                                fontWeight: active ? 600 : 500,
                                transitionDuration: "var(--vm-dur-quick)",
                            }}
                        >
                            {item.label}
                            {active && (
                                <motion.span
                                    layoutId="vm-nav-indicator"
                                    className="absolute inset-x-1 -bottom-px h-[2px] rounded-full"
                                    style={{ background: "var(--vm-accent)" }}
                                    transition={spring.select}
                                />
                            )}
                        </button>
                    );
                })}
            </nav>

            {/* right: actions */}
            <div className="no-drag flex items-center gap-1.5">
                <Tooltip label="Settings" side="bottom">
                    <button className="vomic-iconbtn" aria-label="Settings" onClick={() => setView("settings")}>
                        <IconSettings width={17} height={17} />
                    </button>
                </Tooltip>
                <Tooltip label={resolved === "light" ? "Switch to dark" : "Switch to light"} side="bottom">
                    <button className="vomic-iconbtn" aria-label="Toggle theme" onClick={cycle}>
                        {resolved === "light" ? <IconMoon width={17} height={17} /> : <IconSun width={17} height={17} />}
                    </button>
                </Tooltip>

                <span className="mx-1 h-4 w-px" style={{ background: "var(--vm-line-strong)" }} />

                <Tooltip label="Minimize" side="bottom">
                    <button className="vomic-iconbtn" aria-label="Minimize window" onClick={() => windowControl("windowMinimize")}>
                        <IconMinimize width={15} height={15} />
                    </button>
                </Tooltip>
                <Tooltip label="Maximize" side="bottom" align="end">
                    <button className="vomic-iconbtn" aria-label="Maximize window" onClick={() => windowControl("windowMaximize")}>
                        <IconMaximize width={14} height={14} />
                    </button>
                </Tooltip>
                <Tooltip label="Close" side="bottom" align="end">
                    <button className="vomic-iconbtn" aria-label="Close window" onClick={() => windowControl("windowClose")}>
                        <IconClose width={15} height={15} />
                    </button>
                </Tooltip>
            </div>
        </header>
    );
}
