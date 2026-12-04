"use client";

import React, { memo } from "react";
import { Play, Pause, Volume2, Music } from "lucide-react";
import { cn } from "@/lib/cn";
import { api } from "@/lib/api";
import type { Track, Artist } from "../types";
import { formatNumber, formatTime } from "@/lib/format";
import { SectionHeader } from "@/components/ui/SectionHeader";
import { useLanguage } from "@/lib/i18n/language-context";
import { cascadeStyle } from "@/lib/motion";
import { useDoubleTapList } from "@/hooks/useDoubleTap";
import { CachedImage } from "@/components/ui/CachedImage";

// A top track without a library album is not owned, so it can only be previewed.
const isUnownedTrack = (track: Track) =>
    !track.album?.id || !track.album?.title || track.album.title === "Unknown Album";

interface PopularTracksProps {
    tracks: Track[];
    artist: Artist;
    currentTrackId: string | undefined;
    onPlayTrack: (track: Track) => void;
    previewTrack: string | null;
    previewPlaying: boolean;
    onPreview: (track: Track) => void;
}

export const PopularTracks = memo(function PopularTracks({
    tracks,
    artist,
    currentTrackId,
    onPlayTrack,
    previewTrack,
    previewPlaying,
    onPreview,
}: PopularTracksProps) {
    const { t } = useLanguage();
    const activate = (track: Track) => {
        if (isUnownedTrack(track)) onPreview(track);
        else onPlayTrack(track);
    };
    const onTouchEnd = useDoubleTapList((index) => {
        if (tracks[index]) activate(tracks[index]);
    });

    return (
        <section id="artist-popular" className="scroll-mt-28">
            <SectionHeader type="track" title={t("Popular")} />
            <div data-tv-section="tracks" style={cascadeStyle(Math.min(tracks.length, 10))}>
                {tracks.slice(0, 10).map((track, index) => {
                    // While a preview plays, its row is the one marked as playing, not the paused main track.
                    const isPlaying = previewTrack ? previewTrack === track.id : currentTrackId === track.id;
                    const isPreviewPlaying =
                        previewTrack === track.id && previewPlaying;
                    const isUnowned = isUnownedTrack(track);
                    const coverUrl = track.album?.coverArt
                        ? api.getCoverArtUrl(track.album.coverArt, 80)
                        : null;

                    return (
                        <div
                            key={track.id}
                            data-track-row
                            data-tv-card
                            data-tv-card-index={index}
                            data-track-index={index}
                            tabIndex={0}
                            className={cn(
                                "grid grid-cols-[44px_minmax(0,1fr)_auto] md:grid-cols-[44px_minmax(200px,4fr)_minmax(80px,1fr)_80px] gap-2 sm:gap-4 px-1 sm:px-3 py-2 rounded-control hover:bg-white/[0.04] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand transition-colors group cursor-pointer touch-manipulation",
                                isPlaying && "bg-brand-tint",
                                "animate-rise motion-reduce:animate-none [animation-delay:calc(var(--i)*var(--stagger))]",
                            )}
                            style={{ "--i": index } as unknown as React.CSSProperties}
                            onDoubleClick={() => activate(track)}
                            onTouchEnd={onTouchEnd}
                            onKeyDown={(event) => {
                                if (event.key === "Enter" && event.target === event.currentTarget) {
                                    event.preventDefault();
                                    activate(track);
                                }
                            }}
                        >
                            <div className="flex items-center justify-center">
                                <button
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        activate(track);
                                    }}
                                    className="group/play w-11 h-11 flex items-center justify-center rounded-control hover:bg-white/[0.06] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                                    aria-label={t(isPlaying ? "Pause" : "Play")}
                                >
                                    <span
                                        className={cn(
                                            "text-sm group-hover:hidden group-focus-visible/play:hidden",
                                            isPlaying
                                                ? "text-brand-fg"
                                                : "text-[var(--text-secondary)]"
                                        )}
                                    >
                                        {isPlaying ? (
                                            <Music className="w-4 h-4 text-brand-fg animate-pulse" />
                                        ) : (
                                            index + 1
                                        )}
                                    </span>
                                    <Play className="w-4 h-4 text-[var(--text-primary)] hidden group-hover:block group-focus-visible/play:block" />
                                </button>
                            </div>

                            <div className="flex items-center gap-3 min-w-0">
                                <div className="w-10 h-10 bg-surface-2 rounded-[6px] shrink-0 overflow-hidden">
                                    {coverUrl ? (
                                        <CachedImage
                                            src={coverUrl}
                                            alt={track.title}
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
                                    <div
                                        className={cn(
                                            "text-sm font-medium truncate flex items-center gap-2",
                                            isPlaying
                                                ? "text-brand-fg"
                                                : "text-[var(--text-primary)]"
                                        )}
                                    >
                                        <span className="truncate">
                                            {track.displayTitle ?? track.title}
                                        </span>
                                        {isUnowned && (
                                            <span className="shrink-0 text-micro bg-white/[0.06] text-[var(--text-secondary)] px-1.5 py-0.5 rounded-pill border border-hairline font-medium">
                                                {t("Preview")}
                                            </span>
                                        )}
                                    </div>
                                    <p className="text-xs text-[var(--text-secondary)] truncate">
                                        {artist.name}
                                    </p>
                                </div>
                            </div>

                            <div className="hidden md:flex items-center text-sm text-[var(--text-secondary)]">
                                {track.playCount !== undefined &&
                                    track.playCount > 0 && (
                                        <span className="flex items-center gap-1">
                                            <Play className="w-3 h-3" />
                                            {formatNumber(track.playCount)}
                                        </span>
                                    )}
                            </div>

                            <div className="flex items-center justify-end gap-2">
                                {isUnowned && (
                                    <button
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            onPreview(track);
                                        }}
                                        aria-label={isPreviewPlaying ? `${t("Pause preview")}: ${track.title}` : `${t("Play preview")}: ${track.title}`}
                                        className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-control opacity-100 md:opacity-0 md:group-hover:opacity-100 focus-visible:opacity-100 transition-opacity duration-150 hover:bg-white/[0.06] text-[var(--text-secondary)] hover:text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                                    >
                                        {isPreviewPlaying ? (
                                            <Pause className="w-4 h-4" />
                                        ) : (
                                            <Volume2 className="w-4 h-4" />
                                        )}
                                    </button>
                                )}
                                {track.duration && (
                                    <span className="text-sm text-[var(--text-secondary)] w-10 text-right tabular-nums">
                                        {formatTime(track.duration)}
                                    </span>
                                )}
                            </div>
                        </div>
                    );
                })}
            </div>
        </section>
    );
});
