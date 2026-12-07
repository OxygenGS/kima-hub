import React, { memo, useCallback, useLayoutEffect, useMemo, useRef } from "react";
import { Play, Pause, Volume2, ListPlus, Plus } from "lucide-react";
import { LikeButton } from "@/components/ui/LikeButton";
import { cn } from "@/lib/cn";
import { useLanguage } from "@/lib/i18n/language-context";
import type { Track, Album, AlbumSource } from "../types";
import { isPlayableAlbumTrack } from "../lib/availableTracks";
import type { ColorPalette } from "@/hooks/useImageColor";
import { formatNumber, formatTime } from "@/lib/format";
import { useDoubleTap } from "@/hooks/useDoubleTap";
import { cascadeStyle } from "@/lib/motion";

interface TrackListProps {
    tracks: Track[];
    album: Album;
    source: AlbumSource;
    currentTrackId: string | undefined;
    colors: ColorPalette | null;
    onPlayTrack: (track: Track, index: number) => void;
    onAddToQueue: (track: Track) => void;
    onAddToPlaylist: (trackId: string) => void;
    previewTrack: string | null;
    previewPlaying: boolean;
    onPreview: (track: Track) => void;
}

interface TrackRowProps {
    track: Track;
    index: number;
    album: Album;
    isOwned: boolean;
    isPlaying: boolean;
    isPreviewPlaying: boolean;
    colors: ColorPalette | null;
    onPlayTrack: (track: Track, index: number) => void;
    onAddToQueue: (track: Track) => void;
    onAddToPlaylist: (trackId: string) => void;
    onPreview: (track: Track) => void;
}

const TrackRow = memo(
    function TrackRow({
        track,
        index,
        album,
        isOwned,
        isPlaying,
        isPreviewPlaying,
        colors,
        onPlayTrack,
        onAddToQueue,
        onAddToPlaylist,
        onPreview,
    }: TrackRowProps) {
        const { t } = useLanguage();
        const isMissingTrack = !!track.isMissing;
        const isPreviewOnly = !isOwned || isMissingTrack;
        const displayTrackNumber =
            typeof track.trackNumber === "number" ? track.trackNumber : index + 1;

        const handleAddToQueue = useCallback(
            (e: React.MouseEvent) => {
                e.stopPropagation();
                onAddToQueue(track);
            },
            [track, onAddToQueue]
        );

        const handleAddToPlaylist = useCallback(
            (e: React.MouseEvent) => {
                e.stopPropagation();
                onAddToPlaylist(track.id);
            },
            [track.id, onAddToPlaylist]
        );

        const handlePreview = useCallback(
            (e: React.MouseEvent) => {
                e.stopPropagation();
                onPreview(track);
            },
            [track, onPreview]
        );

        const handleRowClick = useCallback(() => {
            if (isPreviewOnly) onPreview(track);
            else onPlayTrack(track, index);
        }, [isPreviewOnly, track, index, onPlayTrack, onPreview]);

        const doubleTapProps = useDoubleTap(handleRowClick);

        return (
            <div
                data-track-row
                data-tv-card
                data-tv-card-index={index}
                data-track-index={index}
                tabIndex={0}
                className={cn(
                    "group grid grid-cols-[40px_minmax(0,1fr)_auto_auto] md:grid-cols-[40px_minmax(0,2fr)_96px_152px_100px] gap-1 sm:gap-2 md:gap-4 px-2 sm:px-4 py-2 rounded-control hover:bg-white/[0.04] focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand focus-visible:outline-offset-2 transition-colors cursor-pointer touch-manipulation",
                    isPlaying && "bg-brand-tint border-l-2",
                    isPreviewOnly && "opacity-70 hover:opacity-90",
                    "animate-rise [animation-delay:calc(var(--i)*var(--stagger))]"
                )}
                style={
                    ((isPlaying
                        ? { "--i": index, borderLeftColor: colors?.vibrant || "var(--color-brand)" }
                        : { "--i": index }) as unknown) as React.CSSProperties
                }
                {...doubleTapProps}
                onKeyDown={(e) => {
                    // Enter on a button inside the row belongs to that button.
                    if (e.key === "Enter" && e.target === e.currentTarget) {
                        e.preventDefault();
                        handleRowClick();
                    }
                }}
            >
                {/* Column 1: Track number / play button */}
                <div className="flex items-center justify-center">
                    <button
                        onClick={(e) => {
                            e.stopPropagation();
                            handleRowClick();
                        }}
                        className="w-11 h-11 flex items-center justify-center rounded-control hover:bg-white/[0.06] transition-colors"
                        aria-label={t(isPlaying ? "Pause" : "Play")}
                    >
                        <span
                            className={cn(
                                "group-hover:hidden text-sm",
                                isPlaying
                                    ? "text-brand-fg font-bold animate-pulse"
                                    : "text-[var(--text-muted)]"
                            )}
                        >
                            {displayTrackNumber}
                        </span>
                        <Play
                            className="hidden group-hover:inline-block w-4 h-4 text-[var(--text-primary)]"
                            fill="currentColor"
                        />
                    </button>
                </div>

                {/* Column 2: Title + Artist */}
                <div className="flex items-center gap-3 min-w-0">
                    <div className={cn("min-w-0")}>
                        <div
                            className={cn(
                                "font-medium truncate text-sm md:text-base flex items-center gap-2",
                                isPlaying ? "text-brand-fg" : "text-[var(--text-primary)]"
                            )}
                        >
                            <span className="truncate">
                                {track.displayTitle ?? track.title}
                            </span>
                            {isMissingTrack && (
                                <span className="shrink-0 text-micro bg-warning/20 text-warning px-1.5 py-0.5 rounded-pill border border-warning/30 font-medium">
                                    {t("MISSING")}
                                </span>
                            )}
                            {isPreviewOnly && (
                                <span className="shrink-0 text-micro bg-white/[0.06] text-[var(--text-secondary)] px-1.5 py-0.5 rounded-pill border border-hairline font-medium">
                                    {t("Preview")}
                                </span>
                            )}
                        </div>
                        {track.artist?.name &&
                            track.artist.name !== album.artist?.name && (
                                <div className="text-xs md:text-sm text-[var(--text-secondary)] truncate">
                                    {track.artist.name}
                                </div>
                            )}
                    </div>
                </div>

                {/* Column 3: Play-count badge (hidden below md) */}
                {isOwned &&
                    track.playCount !== undefined &&
                    track.playCount > 0 ? (
                        <div className="hidden md:flex items-center gap-1.5 text-xs text-[var(--text-secondary)] bg-white/[0.05] px-2 py-1 rounded-pill">
                            <Play className="w-3 h-3" />
                            <span>{formatNumber(track.playCount)}</span>
                        </div>
                    ) : (
                        <span aria-hidden="true" className="hidden md:block" />
                    )}

                {/* Column 4: Row actions (Add to queue, Add to playlist) */}
                <div className="flex items-center gap-0.5 sm:gap-2 justify-end">
                    {isOwned && !isMissingTrack ? (
                        <>
                            {/* From sm up: on a phone the row has no room for a third button, and the open player carries the heart. */}
                            <LikeButton
                                trackId={track.id}
                                className="hidden sm:inline-flex min-h-11 min-w-11 items-center justify-center rounded-control hover:bg-white/[0.06] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:opacity-40"
                                iconClassName="w-4 h-4"
                                idleClassName="text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                                activeClassName="text-brand"
                            />
                            <button
                                onClick={handleAddToQueue}
                                className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-control hover:bg-white/[0.06] transition-colors text-[var(--text-secondary)] hover:text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                                aria-label={t("Add to queue")}
                                title={t("Add to queue")}
                            >
                                <ListPlus className="w-4 h-4" />
                            </button>
                            <button
                                onClick={handleAddToPlaylist}
                                className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-control hover:bg-white/[0.06] transition-colors text-[var(--text-secondary)] hover:text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                                aria-label={t("Add to playlist")}
                                title={t("Add to playlist")}
                            >
                                <Plus className="w-4 h-4" />
                            </button>
                        </>
                    ) : null}
                    {isPreviewOnly ? (
                        <button
                            onClick={handlePreview}
                            className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-control border border-hairline bg-white/[0.05] hover:bg-white/[0.09] transition-colors text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                            aria-label={
                                t(isPreviewPlaying ? "Pause preview" : "Play preview")
                            }
                        >
                            {isPreviewPlaying ? (
                                <Pause className="w-4 h-4" />
                            ) : (
                                <Volume2 className="w-4 h-4" />
                            )}
                        </button>
                    ) : null}
                </div>

                {/* Column 5: Duration */}
                {track.duration > 0 && (
                    <span className="self-center text-xs md:text-sm text-[var(--text-secondary)] text-right tabular-nums">
                        {formatTime(track.duration)}
                    </span>
                )}
            </div>
        );
    },
    (prevProps, nextProps) => {
        return (
            // Cached rows normally keep the same track object. When metadata
            // refreshes, do not freeze titles, play counts, badges or actions.
            prevProps.track === nextProps.track &&
            prevProps.isPlaying === nextProps.isPlaying &&
            prevProps.isPreviewPlaying === nextProps.isPreviewPlaying &&
            prevProps.index === nextProps.index &&
            prevProps.isOwned === nextProps.isOwned &&
            prevProps.album.artist?.name === nextProps.album.artist?.name &&
            (!prevProps.isPlaying || prevProps.colors?.vibrant === nextProps.colors?.vibrant) &&
            prevProps.onPlayTrack === nextProps.onPlayTrack &&
            prevProps.onAddToQueue === nextProps.onAddToQueue &&
            prevProps.onAddToPlaylist === nextProps.onAddToPlaylist &&
            prevProps.onPreview === nextProps.onPreview
        );
    }
);

export const TrackList = memo(function TrackList({
    tracks,
    album,
    source,
    currentTrackId,
    colors,
    onPlayTrack,
    onAddToQueue,
    onAddToPlaylist,
    previewTrack,
    previewPlaying,
    onPreview,
}: TrackListProps) {
    const { t } = useLanguage();
    // Availability is per track. One Soulseek single does not own an album.
    const isOwned = source === "library";

    // A playback-state change should update only the previously/currently
    // playing rows. Route clicks through stable functions so all other rows
    // avoid re-rendering without keeping stale album/playlist callbacks.
    const latestActions = useRef({ onPlayTrack, onAddToQueue, onAddToPlaylist, onPreview });
    useLayoutEffect(() => {
        latestActions.current = { onPlayTrack, onAddToQueue, onAddToPlaylist, onPreview };
    }, [onPlayTrack, onAddToQueue, onAddToPlaylist, onPreview]);
    const playTrack = useCallback((track: Track, index: number) => {
        latestActions.current.onPlayTrack(track, index);
    }, []);
    const addToQueue = useCallback((track: Track) => {
        latestActions.current.onAddToQueue(track);
    }, []);
    const addToPlaylist = useCallback((trackId: string) => {
        latestActions.current.onAddToPlaylist(trackId);
    }, []);
    const previewTrackAction = useCallback((track: Track) => {
        latestActions.current.onPreview(track);
    }, []);

    const discNumbers = useMemo(
        () => Array.from(new Set(tracks.map((track) => track.discNumber).filter((disc) => disc != null))),
        [tracks]
    );
    const shouldGroupByDisc = discNumbers.length > 1;

    return (
        <section>
            <div
                data-tv-section="tracks"
                className="divide-y divide-[var(--border-subtle)]"
                style={cascadeStyle(tracks.length)}
            >
                {tracks.map((track, index) => {
                    // While a preview plays, its row is the one marked as playing, not the paused main track.
                    const isPlaying = previewTrack ? previewTrack === track.id : currentTrackId === track.id;
                    const isPreviewPlaying =
                        previewTrack === track.id && previewPlaying;
                    const discNumber = track.discNumber ?? 1;
                    const previousDiscNumber =
                        index > 0 ? tracks[index - 1]?.discNumber ?? 1 : null;
                    const showDiscHeader =
                        shouldGroupByDisc &&
                        (index === 0 || discNumber !== previousDiscNumber);
                    const discLabel = track.discSubtitle?.trim();

                    return (
                        <React.Fragment key={track.id}>
                            {showDiscHeader && (
                                <div className="px-3 md:px-4 py-2 text-xs font-semibold tracking-wide text-[var(--text-secondary)] bg-surface-1 rounded-control">
                                    {t("Disc")} {discNumber}{discLabel ? ` -- ${discLabel}` : ""}
                                </div>
                            )}
                            <TrackRow
                                track={track}
                                index={index}
                                album={album}
                                isOwned={isPlayableAlbumTrack(track, album) || (isOwned && track.isAvailable === undefined && !track.isMissing)}
                                isPlaying={isPlaying}
                                isPreviewPlaying={isPreviewPlaying}
                                colors={colors}
                                onPlayTrack={playTrack}
                                onAddToQueue={addToQueue}
                                onAddToPlaylist={addToPlaylist}
                                onPreview={previewTrackAction}
                            />
                        </React.Fragment>
                    );
                })}
                </div>
        </section>
    );
});
