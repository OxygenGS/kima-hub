"use client";

import { useId, useRef, type KeyboardEvent, type ReactNode } from "react";
import Link from "next/link";
import { ArrowRight, ChevronRight, Music } from "lucide-react";
import { CachedImage } from "@/components/ui/CachedImage";
import { Chip } from "@/components/ui/Chip";
import { Toggle } from "@/components/ui/Toggle";
import { LyricsView } from "@/components/lyrics/LyricsView";
import { SoundLabTile } from "@/features/studio/SoundLabTile";
import { TransitionsTile } from "@/features/studio/TransitionsTile";
import { api } from "@/lib/api";
import type { Track } from "@/lib/audio-context";
import { cn } from "@/lib/cn";
import { formatTime } from "@/lib/format";
import { useLanguage } from "@/lib/i18n/language-context";
import type { TranslationKey } from "@/lib/i18n/translations";
import { SOUND_LAB_PRESETS, SOUND_LAB_PRESET_LABEL, SOUND_LAB_STATUS_LABEL } from "./useSoundLab";
import { usePlayerQueue, usePlayerStudio, type NextTransition } from "./usePlayerStudio";

export type PlayerPanelTab = "queue" | "lyrics" | "sound" | "dj";
export const PLAYER_PANEL_LABEL: Record<PlayerPanelTab, TranslationKey> = {
    queue: "Queue", lyrics: "Lyrics", sound: "Sound", dj: "DJ",
};
/** Upcoming rows shown in the panel; the Queue page holds the rest. */
const PANEL_QUEUE_LIMIT = 40;
const LINK = "inline-flex min-h-11 items-center gap-1.5 rounded-control px-3 text-sm font-semibold text-brand-fg hover:bg-white/[0.06] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand";

/** "Crossfade 6 s → Next title", or "Auto DJ → Next title" (Auto DJ picks the length per pair). */
export function NextTransitionLabel({ transition, className }: { transition: NextTransition | null; className?: string }) {
    const { t } = useLanguage();
    if (!transition) return null;
    const kind = transition.mode === "auto" ? t("Auto DJ") : `${t("Crossfade")} ${transition.seconds} s`;
    return (
        <p className={cn("flex min-w-0 items-center gap-2 text-xs font-semibold text-[var(--text-secondary)]", className)}
            data-next-transition={transition.mode}>
            <span className="sr-only">{t("Next transition")}: </span>
            <span className="h-3.5 w-px shrink-0 bg-[var(--brand-ring)]" aria-hidden="true" />
            <span className="shrink-0 text-brand-fg">{kind}</span>
            <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="min-w-0 truncate" title={transition.title}>{transition.title}</span>
        </p>
    );
}

function QueueCover({ track }: { track: Track }) {
    return (
        <span className="relative grid h-11 w-11 shrink-0 place-items-center overflow-hidden rounded-[10px] bg-surface-2 text-[var(--text-muted)]">
            <Music className="h-4 w-4" aria-hidden="true" />
            {track.album?.coverArt && <CachedImage src={api.getCoverArtUrl(track.album.coverArt, 100)} alt="" fill sizes="44px" className="object-cover" />}
        </span>
    );
}

/** The playing track, then what comes next. Rows play from that spot, like the Queue page. */
export function QueuePanel({ transition, onNavigate }: { transition: NextTransition | null; onNavigate?: () => void }) {
    const { t, locale } = useLanguage();
    const { queue, currentIndex, order, playbackType, playIndex } = usePlayerQueue();
    const current = playbackType === "track" ? queue[currentIndex] : undefined;
    // What plays next, in play order: the shuffle order while shuffle is on.
    const at = order.indexOf(currentIndex);
    const following = order.slice(at + 1);
    const upcoming = following.slice(0, PANEL_QUEUE_LIMIT);
    const more = Math.max(0, following.length - upcoming.length);
    const row = (track: Track, index: number, isCurrent: boolean) => {
        const title = track.displayTitle ?? track.title;
        const body = <>
            <QueueCover track={track} />
            <span className="min-w-0 flex-1 text-left">
                <span className={cn("block truncate text-sm font-bold", isCurrent ? "text-brand-fg" : "text-[var(--text-primary)]")}>{title}</span>
                <span className="block truncate text-xs text-[var(--text-secondary)]">{track.artist?.name}</span>
            </span>
            <span className="shrink-0 text-xs tabular-nums text-[var(--text-muted)]">{track.duration ? formatTime(track.duration) : ""}</span>
        </>;
        return isCurrent ? (
            <div className="flex min-h-14 items-center gap-3 rounded-control bg-brand-tint p-2" aria-current="true">{body}</div>
        ) : (
            <button type="button" onClick={() => playIndex(index)} aria-label={`${t("Play")}: ${title}`}
                className="flex min-h-14 w-full items-center gap-3 rounded-control p-2 transition-colors hover:bg-white/[0.05] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-brand">
                {body}
            </button>
        );
    };

    return (
        <div className="flex flex-col gap-1" data-player-panel="queue">
            {current && <>
                <p className="px-2 pb-1 text-xs font-bold uppercase tracking-[0.08em] text-[var(--text-muted)]">{t("Now Playing")}</p>
                {row(current, currentIndex, true)}
                <NextTransitionLabel transition={transition} className="px-2 py-1.5 pl-7" />
            </>}
            <p className="px-2 pb-1 pt-2 text-xs font-bold uppercase tracking-[0.08em] text-[var(--text-muted)]">{t("Next Up")}</p>
            {upcoming.length ? (
                <ol className="flex flex-col gap-0.5">
                    {upcoming.map((index) => (
                        <li key={`${queue[index].id}-${index}`}>{row(queue[index], index, false)}</li>
                    ))}
                </ol>
            ) : <p className="px-2 py-3 text-sm text-[var(--text-secondary)]">{t("Nothing queued after this track.")}</p>}
            <Link href="/queue" prefetch={false} onClick={onNavigate} className={cn(LINK, "mt-2 self-start")}>
                {more > 0 ? `${t("Open full queue")} (+${more.toLocaleString(locale)})` : t("Open full queue")}
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </Link>
        </div>
    );
}

/** The full Sound Lab tile, flattened into the panel. */
export function SoundPanel({ onNavigate }: { onNavigate?: () => void }) {
    const { t } = useLanguage();
    return (
        <div className="flex flex-col gap-3 [&_button]:min-h-11" data-player-panel="sound">
            <SoundLabTile className="border-0 bg-transparent p-0 sm:p-0" />
            <Link href="/studio" prefetch={false} onClick={onNavigate} className={cn(LINK, "self-start")}>
                {t("Open Studio")}<ChevronRight className="h-4 w-4" aria-hidden="true" />
            </Link>
        </div>
    );
}

/** Crossfade / Auto DJ choices plus what the next boundary will do. */
export function DjPanel({ transition, onNavigate }: { transition: NextTransition | null; onNavigate?: () => void }) {
    const { t } = useLanguage();
    return (
        <div className="flex flex-col gap-3 [&_button]:min-h-11" data-player-panel="dj">
            {transition && (
                <div className="rounded-card border border-hairline bg-brand-tint p-3">
                    <p className="text-xs font-bold uppercase tracking-[0.08em] text-[var(--text-muted)]">{t("Next transition")}</p>
                    <NextTransitionLabel transition={transition} className="mt-1.5 text-sm" />
                </div>
            )}
            <TransitionsTile className="border-0 bg-transparent p-0 sm:p-0" />
            <Link href="/studio" prefetch={false} onClick={onNavigate} className={cn(LINK, "self-start")}>
                {t("Open DJ Studio")}<ChevronRight className="h-4 w-4" aria-hidden="true" />
            </Link>
        </div>
    );
}

export function PanelContent({ tab, transition, onNavigate }: { tab: PlayerPanelTab; transition: NextTransition | null; onNavigate?: () => void }) {
    if (tab === "queue") return <QueuePanel transition={transition} onNavigate={onNavigate} />;
    if (tab === "lyrics") return <div className="flex h-full min-h-[320px] flex-col" data-player-panel="lyrics"><LyricsView variant="panel" /></div>;
    if (tab === "sound") return <SoundPanel onNavigate={onNavigate} />;
    return <DjPanel transition={transition} onNavigate={onNavigate} />;
}

/**
 * Accessible tabs (WAI-ARIA tabs pattern): one tab stop, arrow keys move and
 * select, Home/End jump. Panels render only when selected.
 */
export function PlayerTabs({ tabs, selected, onSelect, label, className, children }: {
    tabs: PlayerPanelTab[];
    selected: PlayerPanelTab;
    onSelect: (tab: PlayerPanelTab) => void;
    label: string;
    className?: string;
    children: ReactNode;
}) {
    const { t } = useLanguage();
    const id = useId();
    const list = useRef<HTMLDivElement>(null);
    const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
        const index = tabs.indexOf(selected);
        const target = event.key === "ArrowRight" ? (index + 1) % tabs.length
            : event.key === "ArrowLeft" ? (index - 1 + tabs.length) % tabs.length
            : event.key === "Home" ? 0 : event.key === "End" ? tabs.length - 1 : -1;
        if (target < 0) return;
        event.preventDefault();
        onSelect(tabs[target]);
        list.current?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[target]?.focus();
    };
    return (
        <div className={cn("flex min-h-0 flex-col", className)}>
            <div ref={list} role="tablist" aria-label={label} onKeyDown={onKeyDown}
                className="grid gap-1.5 p-3" style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }}>
                {tabs.map((tab) => {
                    const active = tab === selected;
                    return (
                        <button key={tab} type="button" role="tab" id={`${id}-${tab}-tab`} aria-selected={active}
                            aria-controls={`${id}-${tab}-panel`} tabIndex={active ? 0 : -1} onClick={() => onSelect(tab)}
                            data-player-tab={tab}
                            className={cn("min-h-11 rounded-control px-2 text-sm font-semibold transition-colors",
                                "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand",
                                active ? "bg-white/[0.1] text-[var(--text-primary)]" : "text-[var(--text-secondary)] hover:bg-white/[0.05] hover:text-[var(--text-primary)]")}>
                            {t(PLAYER_PANEL_LABEL[tab])}
                        </button>
                    );
                })}
            </div>
            <div role="tabpanel" id={`${id}-${selected}-panel`} aria-labelledby={`${id}-${selected}-tab`} tabIndex={0}
                className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-4 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-brand">
                {children}
            </div>
        </div>
    );
}

/** Compact Sound Lab controls for the dock popover; the Sound tab and Studio have the full set. */
export function SoundQuickControls({ onNavigate }: { onNavigate?: () => void }) {
    const { t } = useLanguage();
    const nightId = useId();
    const { sound } = usePlayerStudio();
    const { supported, session, settings, status, controlsDisabled, apply, setPreset } = sound;
    return (
        <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                    <p className="text-sm font-extrabold text-[var(--text-primary)]">Sound Lab</p>
                    <p className="text-xs text-[var(--text-secondary)]" role="status">
                        {t(supported ? SOUND_LAB_STATUS_LABEL[status] : "Unavailable on this device")}
                    </p>
                </div>
                {supported && <Toggle label={t("Sound Lab")} checked={settings.enabled} disabled={!session} onChange={(enabled) => apply({ enabled })} />}
            </div>
            {supported && <>
                <div role="group" aria-label={t("Sound profile")} className="flex flex-wrap gap-1.5">
                    {SOUND_LAB_PRESETS.filter((preset) => preset !== "custom" || settings.preset === "custom").map((preset) => (
                        <Chip key={preset} size="sm" selected={settings.preset === preset} disabled={controlsDisabled} onClick={() => setPreset(preset)}>
                            {t(SOUND_LAB_PRESET_LABEL[preset])}
                        </Chip>
                    ))}
                </div>
                <div className="flex items-center justify-between gap-3 rounded-control bg-white/[0.04] px-3 py-1">
                    <span id={nightId} className="text-sm font-semibold text-[var(--text-primary)]">{t("Night mode")}</span>
                    <Toggle checked={settings.nightMode} disabled={controlsDisabled} onChange={(nightMode) => apply({ nightMode })} aria-labelledby={nightId} />
                </div>
            </>}
            <Link href="/studio" prefetch={false} onClick={onNavigate} className={cn(LINK, "self-start -ml-3")}>
                {t("Open Studio")}<ChevronRight className="h-4 w-4" aria-hidden="true" />
            </Link>
        </div>
    );
}
