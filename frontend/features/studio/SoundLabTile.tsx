"use client";

import { useId } from "react";
import { Chip } from "@/components/ui/Chip";
import { Surface } from "@/components/ui/Surface";
import { Toggle } from "@/components/ui/Toggle";
import { VolumeLevelingToggle } from "@/components/player/VolumeLevelingToggle";
import { SOUND_LAB_BANDS, SOUND_LAB_PRESETS, useSoundLab } from "@/components/player/useSoundLab";
import { useLanguage } from "@/lib/i18n/language-context";
import type { TranslationKey } from "@/lib/i18n/translations";
import type { SoundLabStatus } from "@/lib/sound-lab-session";
import type { SoundPreset } from "@/lib/sound-lab-policy";

const PRESET_LABEL: Record<SoundPreset, TranslationKey> = {
    flat: "Flat",
    bass: "Bass",
    voice: "Voice",
    warm: "Warm",
    custom: "Custom",
};
const BAND_LABEL: TranslationKey[] = ["Low · 120 Hz", "Mid · 1 kHz", "High · 6 kHz"];
const STATUS_LABEL: Record<SoundLabStatus, TranslationKey> = {
    off: "Off — original player",
    starting: "Activating audio chain…",
    active: "Sound Lab active",
    bypass: "Bypass active",
    unsupported: "Unavailable on this device",
    interrupted: "Audio interrupted — resume manually",
    failed: "Audio chain unavailable — reload the page if needed",
};

/** The three EQ gains as a smooth curve; ±6 dB fills the height. */
function EqCurve({ low, mid, high, label }: { low: number; mid: number; high: number; label: string }) {
    const y = (db: number) => 70 - db * 9;
    const line = `M0 ${y(low)} C 60 ${y(low)}, 110 ${y(low)}, 140 ${(y(low) + y(mid)) / 2} S 230 ${y(mid)}, 270 ${y(mid)} S 360 ${y(high)}, 400 ${y(high)}`;
    return (
        <svg viewBox="0 0 400 140" className="h-28 w-full sm:h-36" role="img" aria-label={label} preserveAspectRatio="none">
            <path d="M0 70 H400" stroke="currentColor" strokeOpacity="0.14" strokeDasharray="4 6" fill="none" vectorEffect="non-scaling-stroke" />
            <path d={`${line} V140 H0 Z`} fill="var(--brand-tint-soft)" />
            <path d={line} fill="none" stroke="var(--color-brand)" strokeWidth="3" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
        </svg>
    );
}

export function SoundLabTile({ className }: { className?: string }) {
    const { t } = useLanguage();
    const headingId = useId();
    const nightId = useId();
    const { supported, session, settings, status, controlsDisabled, apply, setPreset } = useSoundLab();
    const formatDb = (db: number) => `${db > 0 ? "+" : ""}${db} dB`;
    const curveLabel = `${t("EQ curve")}: ${SOUND_LAB_BANDS.map((band, index) => `${t(BAND_LABEL[index])} ${formatDb(settings[band])}`).join(", ")}`;

    return (
        <Surface as="section" radius="tile" padding="lg" aria-labelledby={headingId} className={className} data-studio-tile="sound-lab">
            <div className="flex flex-col gap-5">
                <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0">
                        <h2 id={headingId} className="text-xl font-extrabold tracking-tight text-[var(--text-primary)] sm:text-2xl">Sound Lab</h2>
                        <p className="mt-1 text-sm text-[var(--text-secondary)]" role="status" data-sound-status={status}>
                            {t(supported ? STATUS_LABEL[status] : "Unavailable on this device")}
                        </p>
                    </div>
                    {supported ? (
                        <Toggle
                            label={t("Sound Lab")}
                            checked={settings.enabled}
                            disabled={!session}
                            onChange={(enabled) => apply({ enabled })}
                        />
                    ) : (
                        <span className="shrink-0 rounded-pill bg-white/[0.06] px-3 py-1.5 text-xs font-semibold text-[var(--text-muted)]">{t("Desktop only")}</span>
                    )}
                </div>

                {supported ? (
                    <>
                        <div role="group" aria-label={t("Sound profile")} className="flex flex-wrap gap-2">
                            {SOUND_LAB_PRESETS.map((preset) => (
                                <Chip key={preset} size="sm" selected={settings.preset === preset} disabled={controlsDisabled} onClick={() => setPreset(preset)}>
                                    {t(PRESET_LABEL[preset])}
                                </Chip>
                            ))}
                        </div>

                        <div className="rounded-card border border-hairline bg-black/30 p-4 sm:p-5">
                            <EqCurve low={settings.lowDb} mid={settings.midDb} high={settings.highDb} label={curveLabel} />
                            <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-3">
                                {SOUND_LAB_BANDS.map((band, index) => (
                                    <label key={band} className="min-w-0 text-center">
                                        <span className={`block text-xl font-extrabold tabular-nums ${settings[band] !== 0 ? "text-brand-fg" : "text-[var(--text-primary)]"}`}>
                                            {formatDb(settings[band])}
                                        </span>
                                        <span className="block text-xs text-[var(--text-secondary)]">{t(BAND_LABEL[index])}</span>
                                        <input
                                            type="range"
                                            min={-6}
                                            max={6}
                                            step={1}
                                            value={settings[band]}
                                            disabled={controlsDisabled}
                                            aria-label={t(BAND_LABEL[index])}
                                            onChange={(event) => apply({ preset: "custom", [band]: Number(event.target.value) })}
                                            className="mt-2 w-full accent-brand"
                                        />
                                    </label>
                                ))}
                            </div>
                        </div>

                        <div className="grid grid-cols-1 gap-3">
                            <div className="flex items-center justify-between gap-3 rounded-control bg-white/[0.04] p-3">
                                <span id={nightId} className="text-sm font-bold text-[var(--text-primary)]">{t("Night mode")}</span>
                                <Toggle
                                    checked={settings.nightMode}
                                    disabled={controlsDisabled}
                                    onChange={(nightMode) => apply({ nightMode })}
                                    aria-labelledby={nightId}
                                />
                            </div>
                            <VolumeLevelingToggle />
                        </div>
                        <p className="text-xs leading-relaxed text-[var(--text-muted)]">
                            {t("Your sound profile stays on this device. Turning Sound Lab on applies to this browser session; reload the page for the original player.")}
                        </p>
                    </>
                ) : (
                    <>
                        <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
                            {t("The equalizer works in desktop browsers. On this device you can still level the volume between songs.")}
                        </p>
                        <VolumeLevelingToggle />
                    </>
                )}
            </div>
        </Surface>
    );
}
