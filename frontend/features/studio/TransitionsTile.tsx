"use client";

import { useId } from "react";
import { Chip } from "@/components/ui/Chip";
import { Surface } from "@/components/ui/Surface";
import { Toggle } from "@/components/ui/Toggle";
import { TRANSITION_OPTIONS, useSoundLab, type TransitionOption } from "@/components/player/useSoundLab";
import { useLanguage } from "@/lib/i18n/language-context";
import type { TranslationKey } from "@/lib/i18n/translations";
import type { BeatTimingStatus } from "@/lib/sound-lab-session";

const TIMING_LABEL: Record<BeatTimingStatus, TranslationKey> = {
    idle: "Waiting for the next track",
    checking: "Checking measured transition",
    ready: "Measured timing available",
    guided: "Overlap following measured timing advice",
    fallback: "Regular transition — timing not reliable",
};

/** Crossfade length (Off/2/4/6/8 s) or Auto DJ, from the Sound Lab session. */
export function TransitionsTile({ className }: { className?: string }) {
    const { t } = useLanguage();
    const headingId = useId();
    const beatId = useId();
    const { supported, session, transition, transitionsReady, setTransition, autoDj, beatGuided, crossfadeSeconds, beatTimingStatus } = useSoundLab();
    const label = (option: TransitionOption) => option === "auto" ? t("Auto DJ") : option === 0 ? t("Off") : `${option} s`;
    const note: TranslationKey = !supported
        ? "Crossfades work in desktop browsers."
        : !transitionsReady
            ? "Turn on Sound Lab first. Transitions keep working when you switch it to bypass."
            : autoDj
                ? "Auto picks a fade length per song from Kima's measured intro and outro, skips silence at the start and end, and keeps tempo and pitch unchanged."
                : "Optional overlap at natural song boundaries. Foreground only.";

    return (
        <Surface as="section" radius="tile" padding="lg" aria-labelledby={headingId} className={className} data-studio-tile="transitions">
            <div className="flex h-full flex-col gap-4">
                <div className="flex items-center justify-between gap-3">
                    <h2 id={headingId} className="text-xl font-extrabold tracking-tight text-[var(--text-primary)]">{t("Transitions")}</h2>
                    {!supported && <span className="rounded-pill bg-white/[0.06] px-3 py-1.5 text-xs font-semibold text-[var(--text-muted)]">{t("Desktop only")}</span>}
                </div>
                <div role="group" aria-label={t("Transitions")} className="grid grid-cols-3 gap-2">
                    {TRANSITION_OPTIONS.map((option) => (
                        <Chip
                            key={String(option)}
                            size="sm"
                            selected={transition === option}
                            disabled={!transitionsReady}
                            onClick={() => setTransition(option)}
                            className="rounded-control"
                        >
                            {label(option)}
                        </Chip>
                    ))}
                </div>
                <p className="text-sm leading-relaxed text-[var(--text-secondary)]">{t(note)}</p>
                {supported && (
                    <div className="mt-auto flex items-center justify-between gap-3 rounded-control bg-white/[0.04] p-3">
                        <span className="min-w-0">
                            <span id={beatId} className="block text-sm font-bold text-[var(--text-primary)]">{t("Beat-guided crossfade")}</span>
                            <span className="block text-xs text-[var(--text-muted)]">{t("Adjusts the overlap by up to 0.75 s to measured beats.")}</span>
                        </span>
                        <Toggle
                            checked={beatGuided}
                            disabled={!transitionsReady || crossfadeSeconds === 0 || autoDj}
                            onChange={(enabled) => session?.setBeatGuided(enabled)}
                            aria-labelledby={beatId}
                        />
                    </div>
                )}
                {(beatGuided || autoDj) && (
                    <p className="text-xs font-semibold text-brand-fg" role="status" data-beat-timing-status={beatTimingStatus}>
                        {t(TIMING_LABEL[beatTimingStatus])}
                    </p>
                )}
            </div>
        </Surface>
    );
}
