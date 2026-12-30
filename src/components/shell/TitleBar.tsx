import { motion } from "motion/react";
import { t } from "@/i18n";
import { Wordmark, IconGitHub, IconSettings, IconSun, IconMoon, IconMinimize, IconMaximize, IconClose } from "@/components/icons";
import { useAppStore, type ViewName } from "@/state/useAppStore";
import { useSettingsStore } from "@/state/useSettingsStore";
import { useTheme } from "@/hooks/useTheme";
import { bridge, isTauri } from "@/core/audio/tauri-bridge";
import { openRepository } from "@/core/links";
import { spring } from "@/design/motion";
import { Tooltip } from "@/components/ui";

const NAV: { view: ViewName; label: string }[] = [
    { view: "effects", get label() { return t("nav.effects"); } },
    { view: "recordings", get label() { return t("nav.recordings"); } },
    { view: "voicelab", get label() { return t("nav.voicelab"); } },
    { view: "discover", get label() { return t("nav.discover"); } },
];

/** Custom title bar: draggable, with nav + theme + window controls. */
export function TitleBar() {
    const view = useAppStore((s) => s.view);
    const setView = useAppStore((s) => s.setView);
    const side = useSettingsStore((s) => s.settings.appearance.layout === "side");
    const { resolved, cycle } = useTheme();
    const landed = useAppStore((s) => s.newTake?.landed ?? false);

    const windowControl = (cmd: "windowMinimize" | "windowMaximize" | "windowClose") => {
        if (isTauri()) void bridge[cmd]().catch(() => undefined);
    };

    return (
        <header
            className="drag relative z-[var(--vm-z-content)] flex h-[var(--vm-titlebar-h)] shrink-0 items-center justify-between px-[var(--vm-margin)]"
            // Above the icons of the "Sidebar" layout.
            style={{ paddingInlineStart: side ? 15 : undefined }}
        >
            {/* left: wordmark */}
            <span className="vomic-wordmark flex items-center" style={{ height: 24 }}>
                <Wordmark className="h-[22px] w-auto" />
            </span>

            {/* center: nav */}
            <nav className="no-drag absolute left-1/2 flex -translate-x-1/2 items-center gap-1" aria-label={t("nav.primary")}>
                {NAV.map((item) => {
                    const active = view === item.view;
                    return (
                        <button
                            key={item.view}
                            type="button"
                            data-nav={item.view}
                            onClick={() => setView(item.view)}
                            aria-current={active ? "page" : undefined}
                            className={`vomic-press relative rounded-[var(--vm-radius-small)] px-3 py-1.5 transition-colors ${item.view === "recordings" && landed ? "vomic-hit" : ""}`}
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
                <Tooltip label="GitHub" side="bottom">
                    <button className="vomic-iconbtn" aria-label="GitHub" onClick={openRepository}>
                        <IconGitHub width={16} height={16} />
                    </button>
                </Tooltip>
                <Tooltip label={t("nav.settings")} side="bottom">
                    <button className="vomic-iconbtn" aria-label={t("nav.settings")} onClick={() => setView("settings")}>
                        <IconSettings width={17} height={17} />
                    </button>
                </Tooltip>
                <Tooltip label={resolved === "light" ? t("window.dark") : t("window.light")} side="bottom">
                    <button className="vomic-iconbtn" aria-label={t("window.theme")} onClick={cycle}>
                        {resolved === "light" ? <IconMoon key="moon" className="vomic-spin-in" width={17} height={17} /> : <IconSun key="sun" className="vomic-spin-in" width={17} height={17} />}
                    </button>
                </Tooltip>

                <span className="mx-1 h-4 w-px" style={{ background: "var(--vm-line-strong)" }} />

                <Tooltip label={t("window.minimize")} side="bottom">
                    <button className="vomic-iconbtn" aria-label={t("window.minimize.label")} onClick={() => windowControl("windowMinimize")}>
                        <IconMinimize width={15} height={15} />
                    </button>
                </Tooltip>
                <Tooltip label={t("window.maximize")} side="bottom" align="end">
                    <button className="vomic-iconbtn" aria-label={t("window.maximize.label")} onClick={() => windowControl("windowMaximize")}>
                        <IconMaximize width={14} height={14} />
                    </button>
                </Tooltip>
                <Tooltip label={t("common.close")} side="bottom" align="end">
                    <button className="vomic-iconbtn" aria-label={t("window.close.label")} onClick={() => windowControl("windowClose")}>
                        <IconClose width={15} height={15} />
                    </button>
                </Tooltip>
            </div>
        </header>
    );
}
