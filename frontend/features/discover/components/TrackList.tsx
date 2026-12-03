"use client";

import { Play, Pause, Heart, Music } from "lucide-react";
import { cn } from "@/lib/cn";
import { DiscoverTrack } from "../types";
import { api } from "@/lib/api";
import { formatTime } from "@/lib/format";
import { tierColors, tierLabels } from "../constants";
import { CachedImage } from "@/components/ui/CachedImage";
import { useDoubleTapList } from "@/hooks/useDoubleTap";
import { useLanguage } from "@/lib/i18n/language-context";
import { translate } from "@/lib/i18n/translations";

interface TrackListProps {
    tracks: DiscoverTrack[];
    currentTrack?: { id: string } | null;
    isPlaying: boolean;
    onPlayTrack: (index: number) => void;
    onTogglePlay: () => void;
    onLike: (track: DiscoverTrack) => void;
}

export function TrackList({
    tracks,
    currentTrack,
    isPlaying,
    onPlayTrack,
    onTogglePlay,
    onLike,
}: TrackListProps) {
    const { t, locale } = useLanguage();
    const activate = (index: number) => {
        if (isPlaying && currentTrack?.id === tracks[index]?.id) {
            onTogglePlay();
        } else {
            onPlayTrack(index);
        }
    };
    const onTouchEnd = useDoubleTapList(activate);

    return (
        <div className="w-full">
            <div className="hidden md:grid grid-cols-[40px_minmax(200px,4fr)_minmax(100px,2fr)_80px_80px] gap-4 px-4 py-2 text-xs text-[var(--text-muted)] border-b border-hairline mb-2">
                <span className="text-center">#</span>
                <span>{t("Title")}</span>
                <span>{t("Album")}</span>
                <span className="text-center">{t("Match")}</span>
                <span className="text-right">{t("Duration")}</span>
            </div>

            <div>
                {tracks.map((track, index) => {
                    const isTrackPlaying = currentTrack?.id === track.id;
                    return (
                        <div
                            key={track.id}
                            data-track-index={index}
                            onDoubleClick={() => activate(index)}
                            onTouchEnd={onTouchEnd}
                            className={cn(
                                "grid grid-cols-[40px_minmax(0,1fr)_auto] md:grid-cols-[40px_minmax(200px,4fr)_minmax(100px,2fr)_80px_80px] gap-2 sm:gap-4 px-2 sm:px-4 py-2 rounded-control hover:bg-white/[0.04] focus-within:bg-white/[0.04] transition-colors group cursor-pointer touch-manipulation",
                                isTrackPlaying && "bg-brand-tint"
                            )}
                        >
                            <div className="flex items-center justify-center">
                                <button
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        activate(index);
                                    }}
                                    className="group/play w-11 h-11 flex items-center justify-center rounded-pill focus-visible:outline-2 focus-visible:outline-brand"
                                    aria-label={t(isTrackPlaying && isPlaying ? "Pause" : "Play")}
                                >
                                    <span
                                        className={cn(
                                            "hidden sm:block sm:group-hover:hidden sm:group-focus-visible/play:hidden text-sm",
                                            isTrackPlaying
                                                ? "text-brand-fg"
                                                : "text-[var(--text-secondary)]"
                                        )}
                                    >
                                        {isTrackPlaying && isPlaying ? (
                                            <Music className="w-4 h-4 text-brand-fg motion-safe:animate-pulse" />
                                        ) : (
                                            index + 1
                                        )}
                                    </span>
                                    {isTrackPlaying && isPlaying ? (
                                        <Pause aria-hidden="true" className="w-4 h-4 text-[var(--text-primary)] sm:hidden sm:group-hover:block sm:group-focus-visible/play:block" />
                                    ) : (
                                        <Play aria-hidden="true" className="w-4 h-4 text-[var(--text-primary)] sm:hidden sm:group-hover:block sm:group-focus-visible/play:block" />
                                    )}
                                </button>
                            </div>

                            <div className="flex items-center gap-3 min-w-0">
                                <div className="w-10 h-10 bg-surface-2 rounded-control shrink-0 overflow-hidden">
                                    {track.coverUrl ? (
                                        <CachedImage
                                            src={api.getCoverArtUrl(
                                                track.coverUrl,
                                                80
                                            )}
                                            alt={track.album}
                                            width={40}
                                            height={40}
                                            className="object-cover"
                                        />
                                    ) : (
                                        <div className="w-full h-full flex items-center justify-center">
                                            <Music className="w-5 h-5 text-[var(--text-muted)]" />
                                        </div>
                                    )}
                                </div>
                                <div className="min-w-0">
                                    <p
                                        className={cn(
                                            "text-sm font-medium truncate",
                                            isTrackPlaying
                                                ? "text-brand-fg"
                                                : "text-[var(--text-primary)]"
                                        )}
                                    >
                                        {track.title}
                                    </p>
                                    <p className="text-xs text-[var(--text-secondary)] truncate">
                                        {track.artist}
                                    </p>
                                    <span
                                        className={cn("md:hidden inline-block mt-1 text-[11px] font-medium", tierColors[track.tier])}
                                        aria-label={translate(locale, tierLabels[track.tier] ?? "Explore")}
                                    >
                                        {translate(locale, tierLabels[track.tier] ?? "Explore")}
                                    </span>
                                </div>
                            </div>

                            <p className="hidden md:flex items-center text-sm text-[var(--text-secondary)] truncate">
                                {track.album}
                            </p>

                            <div className="hidden md:flex items-center justify-center">
                                <span
                                    className={cn(
                                        "px-2.5 py-0.5 rounded-pill text-xs font-medium bg-white/[0.06]",
                                        tierColors[track.tier]
                                    )}
                                    title={translate(locale, tierLabels[track.tier] ?? "Explore")}
                                    aria-label={translate(locale, tierLabels[track.tier] ?? "Explore")}
                                >
                                    {translate(locale, tierLabels[track.tier] ?? "Explore")?.split(" ")[0]}
                                </span>
                            </div>

                            <div className="flex items-center justify-end gap-2">
                                <button
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        onLike(track);
                                    }}
                                    aria-label={`${t(track.isLiked ? "unlike" : "like")} ${track.title}`}
                                    aria-pressed={track.isLiked}
                                    className={cn(
                                        "p-2.5 min-w-[44px] min-h-[44px] rounded-pill opacity-100 sm:opacity-0 sm:group-hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-brand transition-all",
                                        track.isLiked
                                            ? "text-brand-fg"
                                            : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                                    )}
                                    title={
                                        t(track.isLiked ? "unlike" : "keep in library")
                                    }
                                >
                                    <Heart
                                        className={cn(
                                            "w-4 h-4",
                                            track.isLiked && "fill-current"
                                        )}
                                    />
                                </button>
                                <span className="text-sm text-[var(--text-secondary)] w-10 text-right">
                                    {formatTime(track.duration)}
                                </span>
                            </div>
                        </div>
                    );
                })}
            </div>
        </div>
    );
}
