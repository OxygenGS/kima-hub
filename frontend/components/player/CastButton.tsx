"use client";

import { useState } from "react";
import { Cast, X } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { useLanguage } from "@/lib/i18n/language-context";
import { useAudioState } from "@/lib/audio-state-context";
import { useAudioPlayback } from "@/lib/audio-playback-context";
import { useAudioController } from "@/lib/audio-controller-context";
import { cn } from "@/lib/cn";
import { useServerCast } from "@/lib/server-cast";
import { SpeakersSection, type CastQueue } from "./SpeakersSection";
import { playOrder } from "@/features/queue/queuePresentation";

/** A speaker gets at most this many tracks from the current one onwards. */
const CAST_QUEUE_LIMIT = 1000;

/**
 * The cast menu: play the queue on Google Cast speakers and TVs through the Kima server. On phones the panel
 * is a sheet across the screen; from the desktop dock it opens above the button.
 */
export function CastButton({ className = "", placement = "above" }: { className?: string; placement?: "above" | "below" }) {
    const { t } = useLanguage();
    const { user } = useAuth();
    const audio = useAudioState();
    const playback = useAudioPlayback();
    const controller = useAudioController();
    const [open, setOpen] = useState(false);
    const serverCast = useServerCast(true);
    const label = t("Play on a speaker or TV");

    /** The queue from the current song on, for a speaker; null for podcasts, audiobooks or an empty queue. */
    const getCastQueue = (): CastQueue | null => {
        if (audio.playbackType !== "track" || audio.currentIndex < 0 || audio.currentIndex >= audio.queue.length) return null;
        // The speaker gets the songs in the order they would play here (the shuffle order while shuffle is on).
        const order = playOrder(audio.queue.length, audio.isShuffle, audio.shuffleIndices);
        const from = Math.max(0, order.indexOf(audio.currentIndex));
        const trackIds = order.slice(from, from + CAST_QUEUE_LIMIT).map((index) => audio.queue[index].id);
        return { trackIds, startIndex: 0, position: playback.getCurrentTime(), repeat: audio.repeatMode };
    };

    return (
        <div className="relative shrink-0">
            <button
                type="button"
                className={className || "inline-flex h-9 w-9 items-center justify-center rounded-lg text-[var(--text-secondary)] hover:text-[var(--color-brand)]"}
                aria-label={label}
                title={label}
                aria-expanded={open}
                onClick={() => setOpen(v => !v)}
            >
                <Cast size={18} aria-hidden="true" className={serverCast?.active ? "text-brand-fg" : undefined} data-casting={serverCast?.active ? "" : undefined} />
            </button>
            {open && user && (
                <div
                    role="dialog"
                    aria-label={label}
                    className={cn(
                        "z-[220] flex max-h-[min(560px,calc(100dvh-96px))] flex-col overflow-y-auto rounded-card border border-hairline-strong bg-surface-2 p-4 text-[var(--text-primary)] shadow-2xl",
                        // Phones: a sheet across the bottom (or below the top bar), never off the edge of the screen.
                        placement === "below"
                            ? "fixed inset-x-3 top-[calc(var(--topbar-h,56px)+var(--standalone-safe-area-top,0px)+8px)] sm:inset-x-auto sm:left-1/2 sm:w-[360px] sm:-translate-x-1/2"
                            : "fixed inset-x-3 bottom-[max(12px,env(safe-area-inset-bottom))] sm:absolute sm:inset-x-auto sm:bottom-full sm:right-0 sm:mb-3 sm:w-[360px]",
                    )}
                >
                    <button
                        type="button"
                        onClick={() => setOpen(false)}
                        aria-label={t("Close")}
                        className="absolute right-2 top-2 rounded-control p-1.5 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    >
                        <X size={15} />
                    </button>
                    <SpeakersSection open={open} getQueue={getCastQueue} onCastStarted={() => controller?.pause()} className="pr-8" />
                </div>
            )}
        </div>
    );
}
