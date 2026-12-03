"use client";
import { useLanguage } from "@/lib/i18n/language-context";
import type { TranslationKey } from "@/lib/i18n/translations";
import { useUiPreferences } from "@/lib/ui-preferences";
import {
    AMBIENT_GLOW_MAX,
    GLOW_SOURCES,
    GLOW_SWATCHES,
    GLOW_STYLES,
    updateLayoutPreferences,
    useGlowPreferences,
    useLayoutPreferences,
    type GlowSource,
    type GlowStyle,
} from "@/lib/layout-preferences";
import { Pipette } from "lucide-react";
import { Chip } from "@/components/ui/Chip";
import { NowPlayingGlow } from "@/components/layout/NowPlayingGlow";
import { cn } from "@/lib/cn";
import { SettingsRow, SettingsSection, SettingsSelect, SettingsToggle } from "../ui";
import { BrandingSection } from "./BrandingSection";

const SOURCE_LABELS: Record<GlowSource, TranslationKey> = {
    cover: "Follow the cover",
    accent: "Accent colour",
    custom: "My own colour",
};

const STYLE_LABELS: Record<GlowStyle, TranslationKey> = {
    soft: "Soft",
    spotlight: "Spotlight",
    aurora: "Aurora",
    wash: "Wash",
};

/**
 * Appearance and the installation's branding on one page: first what each
 * listener sets for this browser, then (for administrators) the shared look.
 */
export function AppearanceSection({ isAdmin = false }: { isAdmin?: boolean }) {
    const { t } = useLanguage();
    const { textCase, setTextCase, hideBrowse, setHideBrowse } = useUiPreferences();
    const { ambientGlow, setAmbientGlow } = useLayoutPreferences();
    const { glowSource, glowColor, glowStyle, grain } = useGlowPreferences();
    const glowOff = ambientGlow === 0;

    return (
        <div className="space-y-6">
            <SettingsSection id="appearance" title={t("Appearance")}
                description={t("Personalize Kima in this browser. Changes apply immediately.")}>
                <div className="py-4">
                    <div data-glow-preview
                        className="relative isolate h-40 overflow-hidden rounded-tile border border-hairline bg-surface-0">
                        <NowPlayingGlow at="70% 0%" />
                        <div aria-hidden="true" className="relative z-10 flex h-full items-end gap-4 p-5">
                            <div className="h-20 w-20 shrink-0 rounded-tile bg-white/[0.08]" />
                            <div className="min-w-0 flex-1 space-y-2 pb-1">
                                <div className="h-3 w-2/5 rounded-pill bg-white/[0.16]" />
                                <div className="h-2.5 w-1/4 rounded-pill bg-white/[0.08]" />
                                <div className="mt-3 h-1.5 w-3/5 rounded-pill bg-brand" />
                            </div>
                        </div>
                        <span className="absolute right-3 top-3 z-10 rounded-pill bg-black/40 px-2.5 py-1 text-[11px] font-semibold text-[var(--text-secondary)]">
                            {t("Preview")}
                        </span>
                    </div>
                </div>

                <SettingsRow label={t("Ambient glow")} htmlFor="ambient-glow-strength"
                    description={t("A faint glow behind pages. 0% turns it off. Saved in this browser.")}>
                    <div className="flex items-center gap-3">
                        <input id="ambient-glow-strength" type="range" min={0} max={AMBIENT_GLOW_MAX} step={1}
                            value={ambientGlow} onChange={event => setAmbientGlow(Number(event.target.value))}
                            aria-valuetext={glowOff ? t("Off") : `${ambientGlow}%`}
                            className="min-w-0 flex-1 accent-brand" />
                        <output htmlFor="ambient-glow-strength" className="w-12 shrink-0 text-right text-sm tabular-nums text-[var(--text-secondary)]">
                            {glowOff ? t("Off") : `${ambientGlow}%`}
                        </output>
                    </div>
                </SettingsRow>

                <SettingsRow label={t("Glow colour")}
                    description={t("Follow the cover of what is playing, use the accent colour, or pick a colour of your own.")}>
                    <div className="space-y-3">
                        <div role="group" aria-label={t("Glow colour")} className="flex flex-wrap gap-2 sm:justify-end">
                            {GLOW_SOURCES.map(source => (
                                <Chip key={source} size="sm" selected={glowSource === source} disabled={glowOff}
                                    onClick={() => updateLayoutPreferences({ glowSource: source })}>
                                    {t(SOURCE_LABELS[source])}
                                </Chip>
                            ))}
                        </div>
                        {glowSource === "custom" && (
                            <div role="group" aria-label={t("Choose a glow colour")} className="flex flex-wrap items-center gap-2 sm:justify-end">
                                {GLOW_SWATCHES.map(swatch => (
                                    <button key={swatch} type="button" disabled={glowOff}
                                        aria-label={swatch} aria-pressed={glowColor === swatch}
                                        onClick={() => updateLayoutPreferences({ glowColor: swatch })}
                                        className={cn(
                                            "h-7 w-7 rounded-pill border border-hairline transition-transform hover:scale-110",
                                            "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand",
                                            glowColor === swatch && "ring-2 ring-white ring-offset-2 ring-offset-[var(--bg-secondary)]",
                                        )}
                                        style={{ backgroundColor: swatch }} />
                                ))}
                                <label className="relative h-7 w-7 cursor-pointer overflow-hidden rounded-pill border border-hairline"
                                    title={t("Any colour")}>
                                    <span className="sr-only">{t("Any colour")}</span>
                                    <input type="color" value={glowColor} disabled={glowOff}
                                        onChange={event => updateLayoutPreferences({ glowColor: event.target.value })}
                                        className="absolute -inset-2 h-11 w-11 cursor-pointer" />
                                    <span aria-hidden="true" className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/35">
                                        <Pipette className="h-3.5 w-3.5 text-white" />
                                    </span>
                                </label>
                            </div>
                        )}
                    </div>
                </SettingsRow>

                <SettingsRow label={t("Glow effect")}
                    description={t("Soft is a wide halo, Spotlight a smaller beam, Aurora two blended tones and Wash an even fade from the top.")}>
                    <div role="group" aria-label={t("Glow effect")} className="flex flex-wrap gap-2 sm:justify-end">
                        {GLOW_STYLES.map(style => (
                            <Chip key={style} size="sm" selected={glowStyle === style} disabled={glowOff}
                                onClick={() => updateLayoutPreferences({ glowStyle: style })}>
                                {t(STYLE_LABELS[style])}
                            </Chip>
                        ))}
                    </div>
                </SettingsRow>

                <SettingsRow label={t("Film grain")} htmlFor="ambient-grain"
                    description={t("A barely visible texture that gives the background some depth.")}>
                    <SettingsToggle id="ambient-grain" label={t("Film grain")} checked={grain}
                        onChange={value => updateLayoutPreferences({ grain: value })} />
                </SettingsRow>

                <SettingsRow label={t("Text capitalization")} htmlFor="text-capitalization"
                    description={t("Show music names as stored or use the lowercase look.")}>
                    <SettingsSelect id="text-capitalization" value={textCase}
                        onChange={value => { if (value === "original" || value === "lowercase") setTextCase(value); }}
                        options={[{ value: "lowercase", label: t("All lowercase") }, { value: "original", label: t("Original capitalization") }]} />
                </SettingsRow>
                <SettingsRow label={t("Show Browse in desktop navigation")} htmlFor="show-browse-nav"
                    description={t("Hiding the shortcut does not disable Browse or invalidate bookmarked pages.")}>
                    <SettingsToggle id="show-browse-nav" label={t("Show Browse in desktop navigation")} checked={!hideBrowse}
                        onChange={visible => setHideBrowse(!visible)} />
                </SettingsRow>
            </SettingsSection>

            {isAdmin && <BrandingSection />}
        </div>
    );
}
