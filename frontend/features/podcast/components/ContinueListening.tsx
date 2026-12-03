"use client";

import { Play, Pause } from "lucide-react";
import { Episode } from "../types";
import { formatDuration } from "@/lib/format";
import { formatDate } from "../utils";
import { SectionHeader } from "@/components/ui/SectionHeader";
import { useLanguage } from "@/lib/i18n/language-context";

interface ContinueListeningProps {
    inProgressEpisodes: Episode[];
    sortedEpisodes: Episode[];
    isEpisodePlaying: (episodeId: string) => boolean;
    isPlaying: boolean;
    onPlayEpisode: (episode: Episode) => void;
    onPlayPause: (episode: Episode) => void;
}

export function ContinueListening({
    inProgressEpisodes,
    sortedEpisodes,
    isEpisodePlaying,
    isPlaying,
    onPlayEpisode,
    onPlayPause,
}: ContinueListeningProps) {
    const { t, locale } = useLanguage();
    if (inProgressEpisodes.length === 0) {
        return null;
    }

    const recentEpisode = inProgressEpisodes.reduce((prev, current) => {
        const prevDate = new Date(prev.progress?.lastPlayedAt || 0);
        const currentDate = new Date(current.progress?.lastPlayedAt || 0);
        return currentDate > prevDate ? current : prev;
    });

    const currentIndex = sortedEpisodes.findIndex(
        (ep) => ep.id === recentEpisode.id
    );
    const previousEpisode =
        currentIndex > 0 ? sortedEpisodes[currentIndex - 1] : null;
    const nextEpisode =
        currentIndex < sortedEpisodes.length - 1
            ? sortedEpisodes[currentIndex + 1]
            : null;

    const isCurrentPlaying = isEpisodePlaying(recentEpisode.id);

    return (
        <section>
            <SectionHeader title={t("Continue Listening")} variant="plain" />

            <div className="space-y-0.5">
                {previousEpisode && (
                    <AdjacentEpisode
                        episode={previousEpisode}
                        which="previous"
                        delayMs={0}
                        onPlay={onPlayEpisode}
                    />
                )}

                <div
                    className="flex items-center gap-3 px-3 py-2.5 rounded-card border border-hairline bg-surface-1 transition-all cursor-pointer animate-rise"
                    style={{ animationDelay: "45ms" }}
                    onClick={() => onPlayPause(recentEpisode)}
                >
                    <button
                        onClick={(e) => {
                            e.stopPropagation();
                            onPlayPause(recentEpisode);
                        }}
                        aria-label={t(isCurrentPlaying && isPlaying ? "Pause" : "Play")}
                        className="w-11 h-11 rounded-pill bg-brand hover:bg-brand-hover text-brand-ink flex items-center justify-center shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                    >
                        {isCurrentPlaying && isPlaying ? (
                            <Pause className="w-4 h-4 fill-current" />
                        ) : (
                            <Play className="w-4 h-4 ml-0.5 fill-current" />
                        )}
                    </button>
                    <div className="flex-1 min-w-0">
                        <h3 className="font-semibold text-[var(--text-primary)] truncate text-sm tracking-tight">
                            {recentEpisode.title}
                        </h3>
                        <div className="flex items-center gap-3 mt-0.5 text-xs tabular-nums text-[var(--text-muted)]">
                            <span>{formatDuration(recentEpisode.duration)}</span>
                            <span className="text-[var(--text-muted)]">|</span>
                            <span>{formatDate(recentEpisode.publishedAt, locale)}</span>
                        </div>
                        {recentEpisode.progress && (
                            <div className="mt-2">
                                <div className="flex items-center gap-2">
                                    <div className="flex-1 h-1 bg-white/[0.08] rounded-pill overflow-hidden">
                                        <div
                                            className="h-full bg-brand rounded-pill transition-all"
                                            style={{
                                                width: `${recentEpisode.progress.progress}%`,
                                            }}
                                        />
                                    </div>
                                    <span className="text-micro tabular-nums text-brand-fg">
                                        {Math.floor(recentEpisode.progress.progress)}%
                                    </span>
                                </div>
                            </div>
                        )}
                    </div>
                </div>

                {nextEpisode && (
                    <AdjacentEpisode episode={nextEpisode} which="next" delayMs={90} onPlay={onPlayEpisode} />
                )}
            </div>
        </section>
    );
}

/** The episode before or after the one in progress, as one control. */
function AdjacentEpisode({ episode, which, delayMs, onPlay }: {
    episode: Episode;
    which: "previous" | "next";
    delayMs: number;
    onPlay: (episode: Episode) => void;
}) {
    const { t } = useLanguage();
    return (
        <button
            type="button"
            onClick={() => onPlay(episode)}
            aria-label={`${t(which === "previous" ? "Play previous episode" : "Play next episode")}: ${episode.title}`}
            className="w-full text-left flex items-center gap-3 px-3 py-2 rounded-card hover:bg-white/[0.04] transition-all opacity-50 hover:opacity-80 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-brand animate-rise"
            style={{ animationDelay: `${delayMs}ms` }}
        >
            <span className="w-8 h-8 rounded-pill bg-white/[0.05] border border-hairline flex items-center justify-center shrink-0">
                <Play className="w-3 h-3 text-[var(--text-secondary)]" />
            </span>
            <span className="flex-1 min-w-0">
                <span className="block font-semibold text-[var(--text-primary)] truncate text-sm tracking-tight">
                    {episode.title}
                </span>
                <span className="block text-xs text-[var(--text-muted)]">{t(which === "previous" ? "previous episode" : "next episode")}</span>
            </span>
        </button>
    );
}
