"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2, Pause, Play, SkipBack, SkipForward, Speaker, Square, Volume2 } from "lucide-react";
import { useLanguage } from "@/lib/i18n/language-context";
import type { CastStatus } from "@/lib/api";
import { castPosition, sendCastAction, stopServerCast } from "@/lib/server-cast";
import { cn } from "@/lib/cn";

function clock(seconds: number) {
    const s = Math.max(0, Math.floor(seconds));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** Re-renders every second while the speaker plays, so the playhead moves between polls. */
function useTicker(active: boolean) {
    const [, setTick] = useState(0);
    useEffect(() => {
        if (!active) return;
        const id = window.setInterval(() => setTick((n) => n + 1), 1000);
        return () => window.clearInterval(id);
    }, [active]);
}

const iconButton = "grid h-10 w-10 place-items-center rounded-full text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)] disabled:opacity-40";

/**
 * Remote controls for what the Kima server plays on a speaker. Every press goes to the server, which
 * drives the speaker; the speaker keeps playing whatever this browser or phone does next.
 */
export function CastControls({ status, compact = false }: { status: CastStatus; compact?: boolean }) {
    const { t } = useLanguage();
    const [pending, setPending] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [seekValue, setSeekValue] = useState<number | null>(null);
    const [volumeValue, setVolumeValue] = useState<number | null>(null);
    const volumeTimer = useRef<number | null>(null);
    useTicker(status.state === "PLAYING");

    const run = async (action: Parameters<typeof sendCastAction>[0], value?: number) => {
        setPending(action);
        setError(null);
        try {
            await sendCastAction(action, value);
        } catch (err) {
            setError(err instanceof Error && err.message ? err.message : t("The speaker did not respond"));
        } finally {
            setPending(null);
        }
    };

    useEffect(() => () => {
        if (volumeTimer.current !== null) window.clearTimeout(volumeTimer.current);
    }, []);

    const playing = status.state === "PLAYING" || status.state === "BUFFERING";
    const duration = status.track?.duration ?? 0;
    const position = seekValue ?? castPosition(status);
    const volume = volumeValue ?? (status.volume === null ? null : Math.round(status.volume * 100));

    return (
        <div data-cast-controls>
            <div className="flex items-center justify-center gap-1" aria-label={t("Speaker controls")}>
                <button type="button" className={iconButton} onClick={() => void run("previous")} disabled={!!pending}
                    aria-label={t("Previous track")} title={t("Previous track")}>
                    <SkipBack size={18} aria-hidden="true" />
                </button>
                <button type="button" onClick={() => void run(playing ? "pause" : "play")} disabled={!!pending}
                    aria-label={t(playing ? "Pause" : "Play")} title={t(playing ? "Pause" : "Play")}
                    className="grid h-11 w-11 place-items-center rounded-full bg-[var(--text-primary)] text-[var(--surface-0,#000)] transition-transform hover:scale-105 disabled:opacity-60">
                    {pending === "play" || pending === "pause" || status.state === "BUFFERING" || status.state === "CONNECTING"
                        ? <Loader2 size={18} className="animate-spin" aria-hidden="true" />
                        : playing ? <Pause size={18} aria-hidden="true" /> : <Play size={18} aria-hidden="true" />}
                </button>
                <button type="button" className={iconButton} onClick={() => void run("next")} disabled={!!pending || status.index + 1 >= status.queueLength}
                    aria-label={t("Next track")} title={t("Next track")}>
                    <SkipForward size={18} aria-hidden="true" />
                </button>
            </div>
            {!compact && duration > 0 && (
                <div className="mt-2 flex items-center gap-2 text-[11px] tabular-nums text-[var(--text-muted)]">
                    <span>{clock(position)}</span>
                    <input type="range" min={0} max={Math.round(duration)} step={1} value={Math.round(position)}
                        aria-label={t("Position")} className="h-1 flex-1 accent-[var(--brand)]"
                        onChange={(e) => setSeekValue(Number(e.target.value))}
                        onPointerUp={() => { if (seekValue !== null) { void run("seek", seekValue).finally(() => setSeekValue(null)); } }}
                        onKeyUp={() => { if (seekValue !== null) { void run("seek", seekValue).finally(() => setSeekValue(null)); } }} />
                    <span>{clock(duration)}</span>
                </div>
            )}
            {!compact && volume !== null && (
                <label className="mt-2 flex items-center gap-2 text-[var(--text-muted)]">
                    <Volume2 size={15} aria-hidden="true" />
                    <span className="sr-only">{t("Speaker volume")}</span>
                    <input type="range" min={0} max={100} step={1} value={volume} className="h-1 flex-1 accent-[var(--brand)]"
                        onChange={(e) => {
                            const next = Number(e.target.value);
                            setVolumeValue(next);
                            if (volumeTimer.current !== null) window.clearTimeout(volumeTimer.current);
                            volumeTimer.current = window.setTimeout(() => {
                                void run("volume", next / 100).finally(() => setVolumeValue(null));
                            }, 250);
                        }} />
                </label>
            )}
            {!compact && (
                <button type="button" onClick={() => { setPending("stop"); void stopServerCast().catch(() => {}).finally(() => setPending(null)); }}
                    disabled={!!pending}
                    className="mt-3 flex w-full items-center justify-center gap-2 rounded-control border border-hairline px-3 py-2 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-40">
                    <Square size={13} aria-hidden="true" />{t("Stop casting")}
                </button>
            )}
            {error && <p role="alert" className="mt-2 text-xs text-[var(--danger,#f87171)]">{error}</p>}
        </div>
    );
}

/** "Playing on Soundbar": shown on every page while the server casts for this person. */
export function CastNowPlayingBar({ status }: { status: CastStatus }) {
    const { t } = useLanguage();
    return (
        <div role="region" aria-label={t("Playing on a speaker")} data-cast-bar
            className={cn(
                "fixed left-1/2 z-[150] flex w-[min(560px,calc(100vw-24px))] -translate-x-1/2 items-center gap-3 rounded-card border border-hairline-strong bg-surface-2 px-3 py-2 text-[var(--text-primary)] shadow-2xl",
                "top-[calc(var(--topbar-h,56px)+var(--standalone-safe-area-top,0px)+8px)]",
            )}>
            <div className="flex min-w-0 flex-1 items-center gap-2">
                <Speaker size={18} className="shrink-0 text-brand-fg" aria-hidden="true" />
                <span className="min-w-0">
                    <span className="block truncate text-sm font-medium">{status.track?.title ?? t("Nothing playing")}</span>
                    <span className="block truncate text-[11px] text-brand-fg">{t("Playing on")} {status.device?.name}</span>
                </span>
            </div>
            <CastControls status={status} compact />
        </div>
    );
}
