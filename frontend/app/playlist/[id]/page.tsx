"use client";

import { useState, useMemo, useRef, useEffect, useLayoutEffect } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { useParams, useRouter } from "next/navigation";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Modal } from "@/components/ui/Modal";
import { api } from "@/lib/api";
import { useAudioState, useAudioPlayback, useAudioControls, Track as AudioTrack } from "@/lib/audio-context";
import { cn } from "@/lib/cn";
import { shuffleArray } from "@/lib/shuffle";
import { formatTime, plural } from "@/lib/format";
import { queryKeys, usePlaylistQuery, useRemoveFromPlaylistMutation, useDeletePlaylistMutation, useUpdatePlaylistMutation, useMoveTrackInPlaylistMutation } from "@/hooks/useQueries";
import { usePreview } from "@/hooks/usePreview";
import { useQueryClient } from "@tanstack/react-query";
import { notify } from "@/lib/notify";
import { mosaicCovers } from "@/features/playlist/coverMosaic";
import { dropAfterItemId } from "@/features/playlist/dropPosition";
import { GradientSpinner } from "@/components/ui/GradientSpinner";
import { LoadingScreen } from "@/components/ui/LoadingScreen";
import {
    Play,
    Pause,
    Trash2,
    Shuffle,
    Eye,
    EyeOff,
    ListPlus,
    ListMusic,
    Music,
    Volume2,
    RefreshCw,
    AlertCircle,
    X,
    ArrowLeft,
    Share2,
    Copy,
    Check,
    Link as LinkIcon,
    Globe,
    Lock,
    FileX,
    GripVertical,
    ChevronUp,
    ChevronDown,
    ImagePlus,
    ImageOff,
    Sparkles,
    SlidersHorizontal,
    Unlink,
} from "lucide-react";
import { useTrackFormat } from "@/hooks/useTrackFormat";
import { formatTrackDisplay } from "@/lib/track-format";
import { useDoubleTapList } from "@/hooks/useDoubleTap";
import { SectionHeader } from "@/components/ui/SectionHeader";
import { Button } from "@/components/ui/Button";
import { settingsFieldClass } from "@/features/settings/components/ui/fieldStyles";
import { CachedImage } from "@/components/ui/CachedImage";
import { PageMessage } from "@/components/ui/PageMessage";
import { copyText } from "@/lib/clipboard";
import { openActivityPanel } from "@/hooks/useActivityPanel";
import { useLanguage } from "@/lib/i18n/language-context";
import { timeAgo } from "@/lib/relative-time";
import { SmartPlaylistBuilder } from "@/features/playlist/SmartPlaylistBuilder";
import type { SmartRules } from "@/features/playlist/smartRules";
import {
    useConvertSmartPlaylistMutation,
    useRefreshSmartPlaylistMutation,
    useUpdateSmartRulesMutation,
} from "@/hooks/useQueries";

interface Track {
    id: string;
    title: string;
    duration: number;
    album: {
        id?: string;
        title: string;
        coverArt?: string;
        artist: {
            id?: string;
            name: string;
        };
    };
}

/** A playlist track as the player takes it. */
function toAudioTrack(track: Track): AudioTrack {
    return {
        id: track.id,
        title: track.title,
        artist: { name: track.album.artist.name, id: track.album.artist.id },
        album: { title: track.album.title, coverArt: track.album.coverArt, id: track.album.id },
        duration: track.duration,
    };
}

interface PlaylistItem {
    id: string;
    track: Track;
    type?: "track";
    sort?: number;
}

interface PendingTrack {
    id: string;
    type: "pending";
    sort: number;
    pending: {
        id: string;
        artist: string;
        title: string;
        album: string;
        previewUrl: string | null;
        missingFromDisk?: boolean;
    };
}

/**
 * Columns shared by header and rows: number/play (with the owner's drag handle),
 * title, album (hidden below md), actions, duration. Both strings are literal so
 * Tailwind compiles them.
 */
const TRACK_GRID = "grid-cols-[64px_minmax(0,2fr)_minmax(0,1fr)_56px_160px]";
const TRACK_GRID_MD = "md:grid-cols-[64px_minmax(0,2fr)_minmax(0,1fr)_56px_160px]";

export default function PlaylistDetailPage() {
    const { t, locale } = useLanguage();
    const params = useParams();
    const router = useRouter();
    const queryClient = useQueryClient();
    const { currentTrack } = useAudioState();
    const { format: trackFormat } = useTrackFormat();
    const { isPlaying } = useAudioPlayback();
    const { playTracks, addToQueue, pause, resumeWithGesture } = useAudioControls();
    const playlistId = params.id as string;

    const { mutateAsync: removeTrack } = useRemoveFromPlaylistMutation();
    const { mutateAsync: deletePlaylistMut } = useDeletePlaylistMutation();
    const { mutateAsync: updatePlaylist, isPending: isUpdatingPlaylist } = useUpdatePlaylistMutation();
    const { mutateAsync: moveTrack } = useMoveTrackInPlaylistMutation();
    const { mutateAsync: updateSmartRules } = useUpdateSmartRulesMutation();
    const { mutateAsync: refreshSmart, isPending: isRefreshingSmart } = useRefreshSmartPlaylistMutation();
    const { mutateAsync: convertSmart, isPending: isConvertingSmart } = useConvertSmartPlaylistMutation();
    const [showRulesEditor, setShowRulesEditor] = useState(false);
    const [showConvertConfirm, setShowConvertConfirm] = useState(false);
    const [draggedItemId, setDraggedItemId] = useState<string | null>(null);
    const [dragOverItemId, setDragOverItemId] = useState<string | null>(null);
    const [isEditingName, setIsEditingName] = useState(false);
    const [editName, setEditName] = useState("");
    const editSaveRef = useRef(false);
    const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
    const [isHiding, setIsHiding] = useState(false);
    const [retryingTrackId, setRetryingTrackId] = useState<string | null>(null);
    const [removingTrackId, setRemovingTrackId] = useState<string | null>(null);
    const [retryingAll, setRetryingAll] = useState(false);
    const [shareUrl, setShareUrl] = useState<string | null>(null);
    const [shareToken, setShareToken] = useState<string | null>(null);
    const [shareLoading, setShareLoading] = useState(false);
    const [shareCopied, setShareCopied] = useState(false);
    const [showSharePopover, setShowSharePopover] = useState(false);
    const [isDuplicating, setIsDuplicating] = useState(false);
    const [showDuplicateDialog, setShowDuplicateDialog] = useState(false);
    const [duplicateName, setDuplicateName] = useState("");
    const [duplicateError, setDuplicateError] = useState<string | null>(null);
    const preview = usePreview();
    const coverFileRef = useRef<HTMLInputElement>(null);
    const [isUploadingCover, setIsUploadingCover] = useState(false);
    const [isRemovingCover, setIsRemovingCover] = useState(false);
    const listRef = useRef<HTMLDivElement>(null);
    const scrollContainerRef = useRef<HTMLElement | null>(null);
    const [scrollMargin, setScrollMargin] = useState(0);

    // Capture the actual scroll container (#main-content) and measure the
    // list's offset within it so the element virtualizer positions rows correctly.
    useLayoutEffect(() => {
        const el = document.getElementById("main-content") as HTMLElement | null;
        scrollContainerRef.current = el;
    }, []);

    useEffect(() => {
        if (!showSharePopover) return;
        const handleClickOutside = (e: MouseEvent) => {
            const target = e.target as HTMLElement;
            if (!target.closest("[data-share-popover]")) {
                setShowSharePopover(false);
            }
        };
        const timer = setTimeout(() => {
            document.addEventListener("click", handleClickOutside);
        }, 0);
        return () => {
            clearTimeout(timer);
            document.removeEventListener("click", handleClickOutside);
        };
    }, [showSharePopover]);

    const handlePlayPreview = (pending: PendingTrack["pending"]) =>
        preview.toggle(pending.id, api.getPendingTrackPreviewStreamUrl(playlistId, pending.id),
            { title: pending.title, artist: pending.artist });

    const showRetryProgress = (reloadAfterMs: number) => {
        openActivityPanel("active");
        queryClient.invalidateQueries({ queryKey: ["notifications"] });
        setTimeout(() => {
            queryClient.invalidateQueries({
                queryKey: queryKeys.playlist(playlistId),
            });
        }, reloadAfterMs);
    };

    const handleRetryPendingTrack = async (pendingId: string) => {
        setRetryingTrackId(pendingId);
        try {
            const result = await api.retryPendingTrack(playlistId, pendingId);
            if (result.success) {
                showRetryProgress(10000);
            } else {
                notify.error(t("Track not found on Soulseek"), { message: result.message });
            }
        } catch (error) {
            console.error("Failed to retry download:", error);
            notify.error(t("Failed to retry download"));
        } finally {
            setRetryingTrackId(null);
        }
    };

    const handleRetryAllPending = async () => {
        setRetryingAll(true);
        try {
            const result = await api.retryAllPendingTracks(playlistId);
            if (result.success && result.queued > 0) {
                showRetryProgress(15000);
            } else {
                notify.info(t("No tracks to retry"), { message: result.message });
            }
        } catch (error) {
            console.error("Failed to retry all downloads:", error);
            notify.error(t("Failed to retry downloads"));
        } finally {
            setRetryingAll(false);
        }
    };

    const handleRemovePendingTrack = async (pendingId: string) => {
        setRemovingTrackId(pendingId);
        try {
            await api.removePendingTrack(playlistId, pendingId);
            queryClient.invalidateQueries({
                queryKey: queryKeys.playlist(playlistId),
            });
            queryClient.invalidateQueries({ queryKey: queryKeys.playlists() });
        } catch (error) {
            console.error("Failed to remove pending track:", error);
            notify.error(t("Failed to remove pending track"));
        } finally {
            setRemovingTrackId(null);
        }
    };

    const { data: playlist, isLoading } = usePlaylistQuery(playlistId);

    const isShared = playlist?.isOwner === false;
    const isSmart = playlist?.isSmart === true;
    /** Manual reorder/remove: owners of regular playlists only. Smart playlists follow their rules. */
    const canEditItems = Boolean(playlist?.isOwner) && !isSmart;

    const handleRefreshSmart = async () => {
        try {
            const result = await refreshSmart(playlistId);
            notify.info(t("Smart playlist refreshed"), {
                message: `${result.trackCount} ${t(result.trackCount === 1 ? "song" : "songs")}`,
            });
        } catch (error) {
            const status = (error as { status?: number })?.status;
            notify.error(t(status === 429
                ? "This smart playlist was refreshed moments ago. Try again shortly."
                : "Failed to refresh smart playlist"));
        }
    };

    const handleConvertSmart = async () => {
        setShowConvertConfirm(false);
        try {
            await convertSmart(playlistId);
            notify.info(t("Converted to a regular playlist"));
        } catch {
            notify.error(t("Failed to convert playlist"));
        }
    };

    const handleToggleHide = async () => {
        if (!playlist) return;
        setIsHiding(true);
        try {
            if (playlist.isHidden) {
                await api.unhidePlaylist(playlistId);
            } else {
                await api.hidePlaylist(playlistId);
            }

            queryClient.setQueryData(queryKeys.playlist(playlistId), (old: Record<string, unknown>) => ({
                ...old,
                isHidden: !playlist.isHidden,
            }));
            queryClient.invalidateQueries({ queryKey: queryKeys.playlists() });

            window.dispatchEvent(
                new CustomEvent("playlist-updated", { detail: { playlistId } })
            );

            if (!playlist.isHidden) {
                router.push("/playlists");
            }
        } catch (error) {
            console.error("Failed to toggle playlist visibility:", error);
            notify.error(t("Failed to update playlist visibility"));
        } finally {
            setIsHiding(false);
        }
    };

    const handleTogglePublic = async () => {
        if (!playlist?.isOwner) return;
        try {
            await updatePlaylist({
                playlistId,
                data: { isPublic: !playlist.isPublic },
            });
        } catch {
            notify.error(t("Failed to update playlist visibility"));
        }
    };

    const handlePlaylistCoverSelected = async (event: React.ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        event.target.value = ""; // Selecting the same file again should retry.
        if (!file || !playlist?.isOwner || isUploadingCover) return;
        if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
            !file.size || file.size > 3 * 1024 * 1024) {
            notify.error(t("Playlist cover must be JPEG, PNG or WebP under 3 MB"));
            return;
        }
        setIsUploadingCover(true);
        try {
            await api.uploadPlaylistCover(playlistId, file);
            void queryClient.invalidateQueries({ queryKey: queryKeys.playlist(playlistId) });
            void queryClient.invalidateQueries({ queryKey: queryKeys.playlists() });
            notify.info(t("Playlist cover updated"));
        } catch {
            notify.error(t("Failed to update playlist cover"));
        } finally {
            setIsUploadingCover(false);
        }
    };

    const handleRemovePlaylistCover = async () => {
        if (!playlist?.isOwner || isRemovingCover) return;
        setIsRemovingCover(true);
        try {
            await api.removePlaylistCover(playlistId);
            void queryClient.invalidateQueries({ queryKey: queryKeys.playlist(playlistId) });
            void queryClient.invalidateQueries({ queryKey: queryKeys.playlists() });
            notify.info(t("Playlist cover removed"));
        } catch {
            notify.error(t("Failed to remove playlist cover"));
        } finally {
            setIsRemovingCover(false);
        }
    };

    const coverUrls = useMemo(
        () => mosaicCovers((playlist?.items ?? []).map((item: PlaylistItem) => item.track.album?.coverArt)),
        [playlist],
    );

    const handleRemoveTrack = async (trackId: string) => {
        try {
            await removeTrack({ playlistId, trackId });
        } catch (error) {
            console.error("Failed to remove track:", error);
            notify.error(t("Failed to remove track"));
        }
    };

    const openDuplicateDialog = () => {
        if (!playlist) return;
        const suffix = t("Playlist copy suffix");
        setDuplicateName(playlist.name.slice(0, 200 - suffix.length) + suffix);
        setDuplicateError(null);
        setShowDuplicateDialog(true);
    };

    const closeDuplicateDialog = () => {
        if (!isDuplicating) setShowDuplicateDialog(false);
    };

    const handleDuplicatePlaylist = async () => {
        const name = duplicateName.trim();
        if (!playlist || isDuplicating || !name || name.length > 200) return;
        setIsDuplicating(true);
        setDuplicateError(null);
        try {
            const result = await api.duplicatePlaylist(playlistId, name);
            // The copy is committed; never report failure because a cache refresh fails.
            void queryClient.invalidateQueries({ queryKey: queryKeys.playlists() });
            const href = "/playlist/" + encodeURIComponent(result.id);
            window.dispatchEvent(new CustomEvent("playlist-updated", {
                detail: { playlistId: result.id },
            }));
            const skipped = result.skippedTrackCount + result.skippedPendingCount;
            notify.info(t("Playlist copied"), {
                message: String(result.copiedTrackCount) + " " + t("tracks copied") +
                    (skipped > 0
                        ? ". " + t("Unavailable skipped") + ": " + result.skippedTrackCount +
                            "; " + t("Pending skipped") + ": " + result.skippedPendingCount
                        : ""),
                href,
            });
            setShowDuplicateDialog(false);
            router.push(href);
        } catch (error) {
            const tooLarge = error instanceof Error && "status" in error && error.status === 413;
            setDuplicateError(t(tooLarge ? "Playlist copy is limited to 2,000 tracks" : "Failed to duplicate playlist"));
        } finally {
            setIsDuplicating(false);
        }
    };

    const handleDeletePlaylist = async () => {
        try {
            await deletePlaylistMut(playlistId);

            window.dispatchEvent(
                new CustomEvent("playlist-deleted", { detail: { playlistId } })
            );

            router.push("/playlists");
        } catch (error) {
            console.error("Failed to delete playlist:", error);
            notify.error(t("Failed to delete playlist"));
        }
    };

    const handleShare = async () => {
        if (shareUrl) {
            setShowSharePopover(true);
            return;
        }
        setShareLoading(true);
        try {
            const result = await api.createShareLink("playlist", playlistId);
            const fullUrl = `${window.location.origin}/share/${result.token}`;
            setShareToken(result.token);
            setShareUrl(fullUrl);
            setShowSharePopover(true);
        } catch (err) {
            console.error("Failed to create share link:", err);
            notify.error(t("Failed to create share link"));
        } finally {
            setShareLoading(false);
        }
    };

    const handleCopyShareUrl = async () => {
        if (!shareUrl) return;
        if (await copyText(shareUrl)) {
            setShareCopied(true);
            setTimeout(() => setShareCopied(false), 2000);
        }
    };

    const playlistTrackIds = useMemo(() => {
        return new Set(
            playlist?.items?.map((item: PlaylistItem) => item.track.id) || []
        );
    }, [playlist?.items]);

    // Whether the current song is from this playlist, playing or paused. It used to be false while
    // paused, so Play on a paused playlist started it over from the first song and replaced the queue.
    const isThisPlaylistPlaying = useMemo(() => {
        if (!currentTrack || !playlist?.items?.length)
            return false;
        return playlistTrackIds.has(currentTrack.id);
    }, [currentTrack, playlistTrackIds, playlist?.items?.length]);

    const totalDuration = useMemo(() => {
        if (!playlist?.items) return 0;
        return playlist.items.reduce(
            (sum: number, item: PlaylistItem) =>
                sum + (item.track.duration || 0),
            0
        );
    }, [playlist?.items]);

    const formatTotalDuration = (seconds: number) => {
        const hours = Math.floor(seconds / 3600);
        const mins = Math.floor((seconds % 3600) / 60);
        if (hours > 0) {
            return `${hours.toLocaleString(locale)} ${t("hr")} ${mins.toLocaleString(locale)} ${t("min")}`;
        }
        return `${mins.toLocaleString(locale)} ${t("min")}`;
    };

    const handlePlayPlaylist = () => {
        if (!playlist?.items || playlist.items.length === 0) return;

        if (isThisPlaylistPlaying) {
            if (isPlaying) {
                pause();
            } else {
                resumeWithGesture();
            }
            return;
        }

        const tracks = playlist.items.map((item: PlaylistItem) => toAudioTrack(item.track));
        playTracks(tracks, 0);
    };

    const handlePlayTrack = (index: number) => {
        if (!playlist?.items || playlist.items.length === 0) return;

        const tracks = playlist.items.map((item: PlaylistItem) => toAudioTrack(item.track));
        playTracks(tracks, index);
    };

    const handleRowTouchEnd = useDoubleTapList(handlePlayTrack);

    const handleAddToQueue = (track: Track) => addToQueue(toAudioTrack(track));

    // ── Drag-to-reorder ──────────────────────────────────────────────────────

    const handleDragStart = (itemId: string) => {
        setDraggedItemId(itemId);
    };

    const handleDragOver = (e: React.DragEvent, itemId: string) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";
        if (dragOverItemId !== itemId) {
            setDragOverItemId(itemId);
        }
    };

    const handleDragEnd = () => {
        setDraggedItemId(null);
        setDragOverItemId(null);
    };

    const handleDrop = async (targetItemId: string) => {
        if (!draggedItemId || draggedItemId === targetItemId) {
            handleDragEnd();
            return;
        }
        const items: PlaylistItem[] = playlist?.items ?? [];
        const afterItemId = dropAfterItemId(items.map((item) => item.id), draggedItemId, targetItemId);
        if (afterItemId === undefined) {
            handleDragEnd();
            return;
        }
        try {
            await moveTrack({
                playlistId,
                itemId: draggedItemId,
                afterItemId,
            });
        } catch {
            notify.error(t("Failed to reorder track"));
        }
        handleDragEnd();
    };

    // ── Up/down keyboard/touch reorder ───────────────────────────────────────

    const handleMoveTrackUp = async (itemId: string) => {
        if (!playlist?.items || playlist.items.length < 2) return;
        const idx = playlist.items.findIndex((i: PlaylistItem) => i.id === itemId);
        if (idx <= 0) return;
        try {
            await moveTrack({
                playlistId,
                itemId,
                // Move to position idx-1: place after the item two positions above,
                // or null (first position) when idx === 1.
                afterItemId: idx === 1 ? null : playlist.items[idx - 2].id,
            });
        } catch {
            notify.error(t("Failed to move track"));
        }
    };

    const handleMoveTrackDown = async (itemId: string) => {
        if (!playlist?.items || playlist.items.length < 2) return;
        const idx = playlist.items.findIndex((i: PlaylistItem) => i.id === itemId);
        if (idx === -1 || idx >= playlist.items.length - 1) return;
        try {
            await moveTrack({
                playlistId,
                itemId,
                afterItemId: playlist.items[idx + 1].id,
            });
        } catch {
            notify.error(t("Failed to move track"));
        }
    };

    // Items and pending tracks share one rank space; the server sends each list once.
    const rows: (PlaylistItem | PendingTrack)[] = useMemo(() => {
        const items = (playlist?.items || []) as (PlaylistItem | PendingTrack)[];
        const pending = (playlist?.pendingTracks || []) as PendingTrack[];
        if (pending.length === 0) return items;
        const rank = (row: PlaylistItem | PendingTrack) => (row as { rank?: string }).rank ?? "";
        return [...items, ...pending].sort((a, b) => (rank(a) < rank(b) ? -1 : rank(a) > rank(b) ? 1 : 0));
    }, [playlist?.items, playlist?.pendingTracks]);

    // The list's offset inside #main-content, re-measured whenever content above it reflows.
    useLayoutEffect(() => {
        const measure = () => {
            if (!listRef.current || !scrollContainerRef.current) return;
            const containerTop = scrollContainerRef.current.getBoundingClientRect().top;
            const listTop = listRef.current.getBoundingClientRect().top;
            const offset = listTop - containerTop + scrollContainerRef.current.scrollTop;
            setScrollMargin(offset);
        };
        measure();
        if (!scrollContainerRef.current || !listRef.current) return;
        const ro = new ResizeObserver(measure);
        ro.observe(scrollContainerRef.current);
        if (listRef.current.parentElement) ro.observe(listRef.current.parentElement);
        return () => ro.disconnect();
    }, [rows.length]);

    const virtualizer = useVirtualizer({
        count: rows.length,
        estimateSize: () => 56,
        overscan: 12,
        getScrollElement: () => scrollContainerRef.current,
        scrollMargin,
    });

    const renderRow = (item: PlaylistItem | PendingTrack, index: number) => {
            if (item.type === "pending") {
                const pending = (item as PendingTrack).pending;
                const isPreviewPlaying = preview.previewId === pending.id;
                const isRetrying = retryingTrackId === pending.id;
                const isRemoving = removingTrackId === pending.id;
                const isMissing = pending.missingFromDisk === true;

                return (
                    <div
                        key={`pending-${pending.id}`}
                        className={cn("grid grid-cols-[40px_minmax(0,1fr)_96px]", TRACK_GRID_MD, "gap-2 md:gap-4 px-4 py-2 rounded-control opacity-60 hover:opacity-80 group transition-opacity")}
                    >
                        <div className="flex items-center justify-center">
                            {isMissing ? (
                                <FileX className="w-4 h-4 text-warning" />
                            ) : (
                                <AlertCircle className="w-4 h-4 text-danger-light" />
                            )}
                        </div>

                        <div className="flex items-center gap-3 min-w-0">
                            <div className="w-10 h-10 bg-surface-2 border border-hairline rounded-[6px] shrink-0 overflow-hidden flex items-center justify-center">
                                <button
                                    onClick={() => handlePlayPreview(pending)}
                                    className="w-full h-full flex items-center justify-center hover:bg-white/[0.04] transition-colors"
                                    aria-label={t("Play a 30-second preview")}
                                    title={t("Play a 30-second preview")}
                                >
                                    {isPreviewPlaying ? (
                                        <Volume2 className="w-5 h-5 text-brand-fg animate-pulse" />
                                    ) : (
                                        <Play className="w-5 h-5 text-[var(--text-muted)] hover:text-[var(--text-primary)]" />
                                    )}
                                </button>
                            </div>
                            <div className="min-w-0">
                                <p className="text-sm font-medium truncate text-[var(--text-muted)]">
                                    {pending.title}
                                </p>
                                <p className="text-xs tabular-nums text-[var(--text-muted)] truncate">
                                    {pending.artist}
                                </p>
                            </div>
                        </div>

                        <p className="hidden md:block self-center text-xs tabular-nums text-[var(--text-muted)] truncate">
                            {pending.album}
                        </p>

                        <span aria-hidden="true" className="hidden md:block" />

                        <div className="flex items-center justify-end gap-1">
                            <span className={cn(
                                "text-xs tabular-nums mr-2 hidden sm:inline",
                                isMissing ? "text-warning" : "text-danger-light"
                            )}>
                                {t(isMissing ? "Missing from disk" : "Failed")}
                            </span>
                            {!isMissing && (
                                <button
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        handleRetryPendingTrack(pending.id);
                                    }}
                                    disabled={isRetrying}
                                    className={cn(
                                        "w-11 h-11 md:w-9 md:h-9 flex items-center justify-center rounded-control hover:bg-white/[0.06] transition-all",
                                        isRetrying
                                            ? "text-brand-fg"
                                            : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                                    )}
                                    aria-label={t("Retry download")}
                                    title={t("Retry download")}
                                >
                                    {isRetrying ? (
                                        <GradientSpinner size="sm" />
                                    ) : (
                                        <RefreshCw className="w-4 h-4" />
                                    )}
                                </button>
                            )}
                            {playlist?.isOwner && (
                                <button
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        handleRemovePendingTrack(pending.id);
                                    }}
                                    disabled={isRemoving}
                                    className="w-11 h-11 md:w-9 md:h-9 flex items-center justify-center rounded-control hover:bg-white/[0.06] text-[var(--text-muted)] hover:text-danger-light transition-all"
                                    aria-label={t("Remove from playlist")}
                                    title={t("Remove from playlist")}
                                >
                                    {isRemoving ? (
                                        <GradientSpinner size="sm" />
                                    ) : (
                                        <X className="w-4 h-4" />
                                    )}
                                </button>
                            )}
                        </div>
                    </div>
                );
            }

            const playlistItem = item as PlaylistItem;
            const isCurrentlyPlaying = currentTrack?.id === playlistItem.track.id;
            const trackIndex = playlist?.items?.findIndex(
                (i: PlaylistItem) => i.id === playlistItem.id
            ) ?? index;

            return (
                <div
                    key={playlistItem.id}
                    data-track-index={trackIndex}
                    draggable={canEditItems}
                    onDragStart={(e) => {
                        e.dataTransfer.setData("text/plain", playlistItem.id);
                        e.dataTransfer.effectAllowed = "move";
                        handleDragStart(playlistItem.id);
                    }}
                    onDragOver={(e) => handleDragOver(e, playlistItem.id)}
                    onDragEnd={handleDragEnd}
                    onDrop={(e) => {
                        e.preventDefault();
                        handleDrop(playlistItem.id);
                    }}
                    onDoubleClick={() => handlePlayTrack(trackIndex)}
                    onTouchEnd={handleRowTouchEnd}
                    className={cn(
                        "grid grid-cols-[40px_minmax(0,1fr)_96px]",
                        TRACK_GRID_MD,
                        "gap-2 md:gap-4 px-4 py-2 rounded-control hover:bg-white/[0.04] transition-colors group cursor-pointer border border-transparent hover:border-hairline touch-manipulation",
                        draggedItemId === playlistItem.id && "opacity-50",
                        dragOverItemId === playlistItem.id && "border-[var(--brand-ring)] bg-brand-tint",
                        isCurrentlyPlaying && "bg-brand-tint border-[var(--brand-ring)]"
                    )}
                >
                    <div className="flex items-center justify-center gap-1">
                        <button
                            onClick={(e) => {
                                e.stopPropagation();
                                handlePlayTrack(trackIndex);
                            }}
                            className="w-8 h-8 flex items-center justify-center"
                            aria-label={t(isCurrentlyPlaying && isPlaying ? "Pause" : "Play")}
                        >
                            <span
                                className={cn(
                                    "text-xs group-hover:hidden",
                                    isCurrentlyPlaying
                                        ? "text-brand-fg font-bold"
                                        : "text-[var(--text-muted)]"
                                )}
                            >
                                {isCurrentlyPlaying && isPlaying ? (
                                    <Music className="w-4 h-4 text-brand-fg animate-pulse" />
                                ) : (
                                    trackIndex + 1
                                )}
                            </span>
                            <Play className="w-4 h-4 text-[var(--text-primary)] hidden group-hover:block" />
                        </button>
                        {canEditItems && (
                            <button
                                draggable={false}
                                onDragStart={(e) => {
                                    e.stopPropagation();
                                    e.dataTransfer.setData("text/plain", playlistItem.id);
                                    e.dataTransfer.effectAllowed = "move";
                                    handleDragStart(playlistItem.id);
                                }}
                                onDragEnd={handleDragEnd}
                                aria-label={t("Drag to reorder")}
                                className="touch-reveal w-6 h-6 flex items-center justify-center rounded opacity-0 group-hover:opacity-60 hover:opacity-100 focus-visible:opacity-100 transition-all cursor-grab active:cursor-grabbing text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                            >
                                <GripVertical className="w-4 h-4" />
                            </button>
                        )}
                    </div>

                    <div className="flex items-center gap-3 min-w-0">
                        <div className="relative w-10 h-10 bg-surface-2 rounded-[6px] shrink-0 overflow-hidden border border-hairline">
                            {playlistItem.track.album?.coverArt ? (
                                <CachedImage
                                    src={api.getCoverArtUrl(
                                        playlistItem.track.album.coverArt,
                                        100
                                    )}
                                    alt={playlistItem.track.title}
                                    fill
                                    sizes="40px"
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
                                    "text-sm font-bold truncate tracking-tight",
                                    isCurrentlyPlaying
                                        ? "text-brand-fg"
                                        : "text-[var(--text-primary)]"
                                )}
                            >
                                {formatTrackDisplay(
                                    {
                                        title: playlistItem.track.title,
                                        artist: playlistItem.track.album.artist.name,
                                        album: playlistItem.track.album.title,
                                    },
                                    trackFormat,
                                )}
                            </p>
                            <p className="text-xs tabular-nums text-[var(--text-muted)] truncate">
                                {playlistItem.track.album.artist.name}
                                <span className="md:hidden">
                                    {" · "}
                                    {formatTime(playlistItem.track.duration)}
                                </span>
                            </p>
                        </div>
                    </div>

                    <p className="hidden md:block self-center text-xs tabular-nums text-[var(--text-muted)] truncate">
                        {playlistItem.track.album.title}
                    </p>

                    <span className="hidden md:block self-center text-xs tabular-nums text-[var(--text-muted)] text-right">
                        {formatTime(playlistItem.track.duration)}
                    </span>

                    <div className="flex items-center justify-end gap-1">
                        <button
                            className="w-11 h-11 md:w-9 md:h-9 flex items-center justify-center rounded-control hover:bg-white/[0.06] text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-all"
                            onClick={(e) => {
                                e.stopPropagation();
                                handleAddToQueue(playlistItem.track);
                            }}
                            aria-label={t("Add to queue")}
                            title={t("Add to queue")}
                        >
                            <ListPlus className="w-4 h-4" />
                        </button>
                        {canEditItems && (
                            <>
                                <button
                                    aria-label={t("Move up")}
                                    className="hidden md:flex w-9 h-9 items-center justify-center rounded-control hover:bg-white/[0.06] text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-all"
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        handleMoveTrackUp(playlistItem.id);
                                    }}
                                    title={t("Move up")}
                                >
                                    <ChevronUp className="w-4 h-4" />
                                </button>
                                <button
                                    aria-label={t("Move down")}
                                    className="hidden md:flex w-9 h-9 items-center justify-center rounded-control hover:bg-white/[0.06] text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-all"
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        handleMoveTrackDown(playlistItem.id);
                                    }}
                                    title={t("Move down")}
                                >
                                    <ChevronDown className="w-4 h-4" />
                                </button>
                                <button
                                    className="w-11 h-11 md:w-9 md:h-9 flex items-center justify-center rounded-control hover:bg-white/[0.06] text-[var(--text-muted)] hover:text-danger-light transition-all"
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        handleRemoveTrack(playlistItem.track.id);
                                    }}
                                    aria-label={t("Remove from playlist")}
                                    title={t("Remove from playlist")}
                                >
                                    <X className="w-4 h-4" />
                                </button>
                            </>
                        )}
                    </div>
                </div>
            );
    };

    if (isLoading) {
        return <LoadingScreen />;
    }

    if (!playlist) {
        return (
            <PageMessage
                title={t("Playlist not found")}
                description="Deleted or not shared."
                action={{ label: "Your playlists", href: "/playlists" }}
            />
        );
    }

    const customCoverUrl = playlist.coverUpdatedAt
        ? api.getPlaylistCoverUrl(playlistId, playlist.coverUpdatedAt)
        : null;
    const heroImage = customCoverUrl || (coverUrls.length > 0
        ? api.getCoverArtUrl(coverUrls[0] as string, 500) : null);

    return (
        <div className="min-h-screen bg-surface-0 section-stack">
            <div className="relative">
                {heroImage && (
                    <div className="absolute inset-0 overflow-hidden">
                        <div className="absolute inset-0 scale-110 blur-md opacity-20">
                            <CachedImage
                                src={heroImage}
                                alt=""
                                fill
                                sizes="100vw"
                                className="object-cover"
                                priority
                            />
                        </div>
                        <div className="absolute inset-0 bg-gradient-to-b from-transparent via-surface-0/80 to-surface-0" />
                    </div>
                )}

                <div className="relative page-shell pt-8 pb-6">
                    <div>
                        <button
                            onClick={() => router.push("/playlists")}
                            className="flex items-center gap-2 text-xs tabular-nums text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors mb-6"
                        >
                            <ArrowLeft className="w-3.5 h-3.5" />
                            {t("Playlists")}
                        </button>

                        <div className="flex items-center gap-2 mb-4">
                            <div className="w-1.5 h-1.5 bg-brand rounded-full" />
                            <span className="t-eyebrow">
                                {t(isShared ? "Public Playlist" : "Playlist")}
                            </span>
                        </div>

                        <div className="flex items-end gap-6">
                            <div className="w-[140px] h-[140px] md:w-[192px] md:h-[192px] bg-surface-2 rounded-tile shrink-0 overflow-hidden relative border border-hairline shadow-2xl">
                                {customCoverUrl ? (
                                    <CachedImage
                                        src={customCoverUrl}
                                        alt={playlist.name}
                                        fill
                                        className="object-cover"
                                        sizes="192px"
                                    />
                                ) : coverUrls.length === 1 ? (
                                    <CachedImage
                                        src={api.getCoverArtUrl(coverUrls[0], 400)}
                                        alt=""
                                        fill
                                        className="object-cover"
                                        sizes="192px"
                                    />
                                ) : coverUrls.length > 1 ? (
                                    <div className="grid grid-cols-2 gap-0 w-full h-full">
                                        {coverUrls.map((url, index) => {
                                            const proxiedUrl = api.getCoverArtUrl(url, 200);
                                            return (
                                                <div key={index} className="relative bg-surface-0">
                                                    <CachedImage
                                                        src={proxiedUrl}
                                                        alt=""
                                                        fill
                                                        className="object-cover"
                                                        sizes="96px"
                                                    />
                                                </div>
                                            );
                                        })}
                                    </div>
                                ) : (
                                    <div className="w-full h-full flex items-center justify-center">
                                        <ListMusic className="w-16 h-16 text-[var(--text-muted)]" />
                                    </div>
                                )}
                                {playlist.isOwner && (
                                    <>
                                        <input
                                            ref={coverFileRef}
                                            type="file"
                                            accept="image/jpeg,image/png,image/webp"
                                            className="sr-only"
                                            aria-label={t("Change playlist cover")}
                                            onChange={(event) => { void handlePlaylistCoverSelected(event); }}
                                            disabled={isUploadingCover}
                                        />
                                        <button
                                            type="button"
                                            onClick={() => coverFileRef.current?.click()}
                                            disabled={isUploadingCover}
                                            title={t("Change playlist cover")}
                                            aria-label={t("Change playlist cover")}
                                            className="absolute bottom-2 right-2 z-10 h-10 w-10 rounded-control border border-hairline-strong bg-black/70 backdrop-blur-sm flex items-center justify-center text-[var(--text-primary)] hover:bg-black/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:opacity-50"
                                        >
                                            {isUploadingCover
                                                ? <GradientSpinner size="sm" />
                                                : <ImagePlus className="h-5 w-5" />}
                                        </button>
                                    </>
                                )}
                            </div>

                            <div className="flex-1 min-w-0 pb-1">
                                {playlist.isOwner && isEditingName ? (
                                    <input
                                        type="text"
                                        value={editName}
                                        onChange={(e) => setEditName(e.target.value)}
                                        onKeyDown={async (e) => {
                                            if (e.key === "Enter") {
                                                e.preventDefault();
                                                editSaveRef.current = true;
                                                const trimmed = editName.trim();
                                                if (trimmed && trimmed !== playlist.name) {
                                                    try {
                                                        await updatePlaylist({ playlistId, data: { name: trimmed } });
                                                        setIsEditingName(false);
                                                    } catch {
                                                        editSaveRef.current = false;
                                                        notify.error(t("Failed to rename playlist"));
                                                    }
                                                } else {
                                                    setIsEditingName(false);
                                                }
                                            } else if (e.key === "Escape") {
                                                editSaveRef.current = true;
                                                setIsEditingName(false);
                                            }
                                        }}
                                        onBlur={async () => {
                                            if (editSaveRef.current) {
                                                editSaveRef.current = false;
                                                return;
                                            }
                                            const trimmed = editName.trim();
                                            if (trimmed && trimmed !== playlist.name) {
                                                try {
                                                    await updatePlaylist({ playlistId, data: { name: trimmed } });
                                                    setIsEditingName(false);
                                                } catch {
                                                    notify.error(t("Failed to rename playlist"));
                                                }
                                            } else {
                                                setIsEditingName(false);
                                            }
                                        }}
                                        autoFocus
                                        className="text-2xl md:text-4xl lg:text-5xl font-bold text-[var(--text-primary)] leading-tight tracking-tight bg-transparent border-b border-hairline-strong outline-none w-full"
                                    />
                                ) : (
                                    <h1
                                        className={`text-2xl md:text-4xl lg:text-5xl font-bold text-[var(--text-primary)] leading-tight line-clamp-2 mb-2 tracking-tight ${playlist.isOwner ? "cursor-text hover:underline hover:decoration-white/20 decoration-2 underline-offset-4" : ""}`}
                                        onClick={() => {
                                            if (playlist.isOwner) {
                                                setEditName(playlist.name);
                                                setIsEditingName(true);
                                            }
                                        }}
                                    >
                                        {playlist.name}
                                    </h1>
                                )}

                                <div className="flex flex-wrap items-center gap-3 text-xs tabular-nums text-[var(--text-secondary)]">
                                    {isShared && playlist.user?.username && (
                                        <>
                                            <span className="font-bold text-[var(--text-primary)] tracking-tight text-sm">
                                                {playlist.user.username}
                                            </span>
                                            <span className="text-[var(--text-muted)]">|</span>
                                        </>
                                    )}
                                    {isSmart && (
                                        <>
                                            <span
                                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-pill bg-brand-tint text-brand-fg font-semibold"
                                                title={t("Updates automatically from its rules")}
                                            >
                                                <Sparkles className="w-3 h-3" aria-hidden="true" />
                                                {t("Smart")}
                                            </span>
                                            <span className="text-[var(--text-muted)]">|</span>
                                        </>
                                    )}
                                    <span>{plural(playlist.items?.length || 0, "song")}</span>
                                    {totalDuration > 0 && (
                                        <>
                                            <span className="text-[var(--text-muted)]">|</span>
                                            <span>{formatTotalDuration(totalDuration)}</span>
                                        </>
                                    )}
                                    {isSmart && (
                                        <>
                                            <span className="text-[var(--text-muted)]">|</span>
                                            <span>
                                                {playlist.smartRefreshedAt
                                                    ? `${t("Updated")} ${timeAgo(playlist.smartRefreshedAt, locale)}`
                                                    : t("Not refreshed yet")}
                                            </span>
                                        </>
                                    )}
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            <div className="relative page-shell py-4">
                <div className="flex items-center gap-4">
                    {playlist.items && playlist.items.length > 0 && (
                        <button
                            onClick={handlePlayPlaylist}
                            aria-label={t(isThisPlaylistPlaying && isPlaying ? "Pause" : "Play all")}
                            className="h-12 w-12 rounded-full bg-brand text-brand-ink hover:bg-brand-hover hover:scale-105 flex items-center justify-center transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                        >
                            {isThisPlaylistPlaying && isPlaying ? (
                                <Pause className="w-5 h-5 fill-current" />
                            ) : (
                                <Play className="w-5 h-5 fill-current ml-0.5" />
                            )}
                        </button>
                    )}

                    {playlist.items && playlist.items.length > 1 && (
                        <button
                            onClick={() => playTracks(shuffleArray(playlist.items.map((item: PlaylistItem) => toAudioTrack(item.track))), 0)}
                            className="h-10 w-10 rounded-control hover:bg-white/[0.06] flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-all"
                            title={t("Shuffle play")}
                        >
                            <Shuffle className="w-5 h-5" />
                        </button>
                    )}

                    <div className="flex-1" />

                    {isSmart && playlist.isOwner && (
                        <>
                            <button
                                type="button"
                                onClick={() => setShowRulesEditor(true)}
                                aria-label={t("Edit rules")}
                                title={t("Edit rules")}
                                className="h-10 min-w-10 rounded-control px-2 flex items-center justify-center gap-2 text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-white/[0.06] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand transition-colors"
                            >
                                <SlidersHorizontal className="w-5 h-5" />
                                <span className="hidden lg:inline text-xs font-medium">{t("Edit rules")}</span>
                            </button>
                            <button
                                type="button"
                                onClick={() => { void handleRefreshSmart(); }}
                                disabled={isRefreshingSmart}
                                aria-label={t("Refresh now")}
                                title={t("Refresh now")}
                                className="h-10 min-w-10 rounded-control px-2 flex items-center justify-center gap-2 text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-white/[0.06] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand transition-colors disabled:opacity-50"
                            >
                                <RefreshCw className={cn("w-5 h-5", isRefreshingSmart && "animate-spin")} />
                                <span className="hidden lg:inline text-xs font-medium">{t("Refresh now")}</span>
                            </button>
                            <button
                                type="button"
                                onClick={() => setShowConvertConfirm(true)}
                                disabled={isConvertingSmart}
                                aria-label={t("Convert to regular playlist")}
                                title={t("Convert to regular playlist")}
                                className="h-10 min-w-10 rounded-control px-2 flex items-center justify-center gap-2 text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-white/[0.06] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand transition-colors disabled:opacity-50"
                            >
                                <Unlink className="w-5 h-5" />
                                <span className="hidden xl:inline text-xs font-medium">{t("Convert to regular playlist")}</span>
                            </button>
                        </>
                    )}

                    <button
                        type="button"
                        onClick={openDuplicateDialog}
                        disabled={isDuplicating}
                        aria-label={t("Duplicate playlist")}
                        title={t("Duplicate playlist")}
                        className="h-10 min-w-10 rounded-control px-2 flex items-center justify-center gap-2 text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-white/[0.06] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand transition-colors disabled:opacity-50"
                    >
                        {isDuplicating ? <GradientSpinner size="sm" /> : <Copy className="w-5 h-5" />}
                        <span className="hidden lg:inline text-xs font-medium">{t("Duplicate playlist")}</span>
                    </button>

                    {playlist.isOwner && playlist.coverUpdatedAt && (
                        <button
                            type="button"
                            onClick={() => { void handleRemovePlaylistCover(); }}
                            disabled={isRemovingCover}
                            title={t("Remove playlist cover")}
                            aria-label={t("Remove playlist cover")}
                            className="h-10 min-w-10 rounded-control flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-white/[0.06] focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50"
                        >
                            {isRemovingCover
                                ? <GradientSpinner size="sm" />
                                : <ImageOff className="h-5 w-5" />}
                        </button>
                    )}

                    {playlist.isOwner && (
                        <div className="relative" data-share-popover>
                            <button
                                onClick={handleShare}
                                disabled={shareLoading}
                                className={cn(
                                    "h-10 w-10 rounded-control flex items-center justify-center transition-colors hover:bg-white/[0.06] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand",
                                    showSharePopover
                                        ? "text-brand-fg"
                                        : "text-[var(--text-muted)] hover:text-[var(--text-primary)]",
                                    shareLoading && "opacity-50 cursor-not-allowed"
                                )}
                                title={t("Share playlist")}
                            >
                                {shareLoading ? (
                                    <GradientSpinner size="sm" />
                                ) : (
                                    <Share2 className="w-5 h-5" />
                                )}
                            </button>

                            {showSharePopover && shareUrl && (
                                <div className="absolute right-0 top-full mt-2 z-(--z-dropdown) w-80 max-w-[calc(100vw-2rem)] bg-surface-1 border border-hairline-strong rounded-card p-3 shadow-2xl">
                                    <div className="flex items-center gap-2 mb-2">
                                        <LinkIcon className="w-3.5 h-3.5 text-brand-fg" />
                                        <span className="text-xs text-[var(--text-secondary)]">
                                            {t("Share Link")}
                                        </span>
                                        <button
                                            type="button"
                                            onClick={() => setShowSharePopover(false)}
                                            aria-label={t("Close")}
                                            className="ml-auto text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                                        >
                                            <X className="w-3.5 h-3.5" />
                                        </button>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <input
                                            type="text"
                                            readOnly
                                            aria-label={t("Share Link")}
                                            value={shareUrl}
                                            className="min-w-0 flex-1 rounded-control border border-hairline bg-surface-2 px-2.5 py-1.5 font-mono text-xs tabular-nums text-[var(--text-secondary)] outline-none select-all focus:border-[var(--brand-ring)] focus:ring-2 focus:ring-[var(--brand-ring)]"
                                            onClick={(e) => (e.target as HTMLInputElement).select()}
                                        />
                                        <Button
                                            variant="primary"
                                            size="sm"
                                            onClick={handleCopyShareUrl}
                                            className="flex-shrink-0"
                                        >
                                            {shareCopied ? (
                                                <Check className="w-3.5 h-3.5" />
                                            ) : (
                                                <Copy className="w-3.5 h-3.5" />
                                            )}
                                            {t(shareCopied ? "Copied" : "Copy")}
                                        </Button>
                                    </div>
                                    <button
                                        onClick={async () => {
                                            if (!shareToken) return;
                                            try {
                                                await api.revokeShareLink(shareToken);
                                                setShareUrl(null);
                                                setShareToken(null);
                                                setShowSharePopover(false);
                                            } catch {
                                                notify.error(t("Failed to revoke share link"));
                                            }
                                        }}
                                        className="text-micro text-[var(--text-muted)] hover:text-danger-light/70 transition-colors mt-1"
                                    >
                                        {t("Revoke link")}
                                    </button>
                                </div>
                            )}
                        </div>
                    )}

                    {playlist.isOwner && (
                        <button
                            onClick={handleTogglePublic}
                            disabled={isUpdatingPlaylist}
                            className={cn(
                                "h-10 w-10 rounded-control flex items-center justify-center transition-colors hover:bg-white/[0.06] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand",
                                playlist.isPublic
                                    ? "text-brand-fg"
                                    : "text-[var(--text-muted)] hover:text-[var(--text-primary)]",
                                isUpdatingPlaylist && "opacity-50 cursor-not-allowed"
                            )}
                            title={t(playlist.isPublic ? "Make private" : "Make public")}
                        >
                            {playlist.isPublic ? (
                                <Globe className="w-5 h-5" />
                            ) : (
                                <Lock className="w-5 h-5" />
                            )}
                        </button>
                    )}

                    <button
                        onClick={handleToggleHide}
                        disabled={isHiding}
                        className={cn(
                            "h-10 w-10 rounded-control flex items-center justify-center transition-colors hover:bg-white/[0.06] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand",
                            playlist.isHidden
                                ? "text-brand-fg hover:text-brand-hover"
                                : "text-[var(--text-muted)] hover:text-[var(--text-primary)]",
                            isHiding && "opacity-50 cursor-not-allowed"
                        )}
                        title={t(playlist.isHidden ? "Show playlist" : "Hide playlist")}
                    >
                        {playlist.isHidden ? (
                            <Eye className="w-5 h-5" />
                        ) : (
                            <EyeOff className="w-5 h-5" />
                        )}
                    </button>

                    {playlist.isOwner && (
                        <button
                            onClick={() => setShowDeleteConfirm(true)}
                            className="h-10 w-10 rounded-control flex items-center justify-center text-[var(--text-muted)] hover:text-danger-light hover:bg-white/[0.06] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                            title={t("Delete Playlist")}
                        >
                            <Trash2 className="w-5 h-5" />
                        </button>
                    )}
                </div>
            </div>

            <div className="relative page-shell pb-32">
                <div>
                    {isSmart && playlist.isOwner && (
                        <p className="mb-4 px-4 py-3 rounded-card border border-hairline bg-surface-1 text-xs text-[var(--text-secondary)] flex items-start gap-2">
                            <Sparkles className="w-4 h-4 text-brand-fg shrink-0 mt-px" aria-hidden="true" />
                            <span>{t("This smart playlist fills itself from its rules, so songs cannot be reordered or removed by hand. Edit the rules, or convert it to a regular playlist to edit tracks yourself.")}</span>
                        </p>
                    )}
                    {playlist.pendingCount > 0 && (
                        <div className="mb-4 px-4 py-2 bg-danger/10 border border-danger/20 rounded-card flex items-center justify-between">
                            <div className="flex items-center gap-2">
                                <AlertCircle className="w-4 h-4 text-danger-light" />
                                <span className="text-xs tabular-nums text-danger-light">
                                    {playlist.pendingCount} {t(playlist.pendingCount === 1
                                        ? "track failed to download" : "tracks failed to download")}
                                </span>
                            </div>
                            <button
                                onClick={handleRetryAllPending}
                                disabled={retryingAll}
                                className="flex items-center gap-1.5 px-3 py-1 text-xs tabular-nums text-danger-light hover:brightness-125 hover:bg-danger/20 rounded transition-colors disabled:opacity-50"
                            >
                                <RefreshCw className={cn("w-3 h-3", retryingAll && "animate-spin")} />
                                {t("Retry All")}
                            </button>
                        </div>
                    )}

                    {playlist.items?.length > 0 || playlist.pendingTracks?.length > 0 ? (
                        <div className="w-full">
                            <SectionHeader type="track" title={t("Tracks")} count={playlist.items?.length || 0} />

                            {/* The number and the drag handle share a row's first cell,
                                so they share one heading. See TRACK_GRID. */}
                            <div className={cn("hidden md:grid", TRACK_GRID, "gap-4 px-4 py-2 text-xs text-[var(--text-muted)] border-b border-hairline mb-2")}>
                                <span className="text-center">#</span>
                                <span>{t("Title")}</span>
                                <span>{t("Album")}</span>
                                <span className="text-right">{t("Duration")}</span>
                                <span className="sr-only">{t("Actions")}</span>
                            </div>

                            <div
                                ref={listRef}
                                style={{
                                    height: virtualizer.getTotalSize(),
                                    position: "relative",
                                }}
                            >
                                {virtualizer.getVirtualItems().map((vi) => (
                                    <div
                                        key={vi.key}
                                        data-index={vi.index}
                                        ref={virtualizer.measureElement}
                                        style={{
                                            position: "absolute",
                                            top: 0,
                                            left: 0,
                                            width: "100%",
                                            transform: `translateY(${vi.start - virtualizer.options.scrollMargin}px)`,
                                        }}
                                    >
                                        {renderRow(rows[vi.index], vi.index)}
                                    </div>
                                ))}
                            </div>
                        </div>
                    ) : (
                        <div>
                            <div className="relative overflow-hidden rounded-tile border border-hairline bg-surface-1 p-8 sm:p-12">
                                <div className="flex items-center gap-3 mb-8 pb-4 border-b border-hairline">
                                    <span aria-hidden="true" className="w-1.5 h-1.5 rounded-full bg-brand" />
                                    <span className="text-sm font-bold text-brand-fg">
                                        {t("Empty Playlist")}
                                    </span>
                                </div>

                                <div className="flex flex-col items-center text-center">
                                    <div className="w-16 h-16 rounded-card bg-white/[0.05] border border-hairline flex items-center justify-center mb-6">
                                        <ListMusic className="w-8 h-8 text-[var(--text-muted)]" />
                                    </div>
                                    <h3 className="text-2xl font-bold tracking-tight text-[var(--text-primary)] mb-2">
                                        {t("No tracks yet")}
                                    </h3>
                                    <p className="text-xs text-[var(--text-muted)]">
                                        {t("Add some tracks to get started")}
                                    </p>
                                </div>
                            </div>
                        </div>
                    )}
                </div>
            </div>

            <Modal
                isOpen={showDuplicateDialog}
                onClose={closeDuplicateDialog}
                title={t("Duplicate playlist")}
            >
                <form
                    onSubmit={(event) => { event.preventDefault(); void handleDuplicatePlaylist(); }}
                    className="space-y-4"
                >
                    <div>
                        <label
                            htmlFor="duplicate-playlist-name"
                            className="mb-2 block text-sm font-medium text-[var(--text-secondary)]"
                        >
                            {t("Name for copied playlist")}
                        </label>
                        <input
                            id="duplicate-playlist-name"
                            type="text"
                            autoFocus
                            required
                            maxLength={200}
                            value={duplicateName}
                            onChange={(event) => {
                                setDuplicateName(event.target.value);
                                setDuplicateError(null);
                            }}
                            disabled={isDuplicating}
                            aria-describedby="duplicate-playlist-help"
                            className={settingsFieldClass}
                        />
                    </div>
                    <p
                        id="duplicate-playlist-help"
                        className="text-xs leading-relaxed text-[var(--text-muted)]"
                    >
                        {t("Copy includes playable local tracks only. It is private and does not change the original playlist.")}
                    </p>
                    {duplicateError && (
                        <p role="alert" className="text-xs text-danger-light">{duplicateError}</p>
                    )}
                    <div className="flex justify-end gap-3 pt-2">
                        <Button type="button" variant="secondary" onClick={closeDuplicateDialog} disabled={isDuplicating}>
                            {t("Cancel")}
                        </Button>
                        <Button
                            type="submit"
                            variant="primary"
                            isLoading={isDuplicating}
                            disabled={!duplicateName.trim() || duplicateName.trim().length > 200}
                        >
                            {t("Create private copy")}
                        </Button>
                    </div>
                </form>
            </Modal>

            {isSmart && playlist.isOwner && (
                <Modal
                    isOpen={showRulesEditor}
                    onClose={() => setShowRulesEditor(false)}
                    title={t("Edit rules")}
                    className="max-w-2xl max-h-[90vh] overflow-y-auto"
                >
                    {showRulesEditor && (
                        <SmartPlaylistBuilder
                            playlistId={playlistId}
                            initialRules={playlist.smartRules as SmartRules | undefined}
                            onCancel={() => setShowRulesEditor(false)}
                            onUpdate={async (rules) => {
                                const result = await updateSmartRules({ playlistId, rules });
                                return { id: result.id, trackCount: result.trackCount };
                            }}
                            onSaved={({ trackCount }) => {
                                setShowRulesEditor(false);
                                notify.info(t("Smart playlist updated"), {
                                    message: `${trackCount} ${t(trackCount === 1 ? "song" : "songs")}`,
                                });
                            }}
                        />
                    )}
                </Modal>
            )}

            <ConfirmDialog
                isOpen={showConvertConfirm}
                onClose={() => setShowConvertConfirm(false)}
                onConfirm={() => { void handleConvertSmart(); }}
                title={t("Convert to a regular playlist?")}
                message={t("The current songs stay. The rules are removed and the playlist no longer updates automatically.")}
                confirmText={t("Convert")}
                cancelText={t("Cancel")}
                variant="warning"
            />

            <ConfirmDialog
                isOpen={showDeleteConfirm}
                onClose={() => setShowDeleteConfirm(false)}
                onConfirm={handleDeletePlaylist}
                title={t("Delete Playlist?")}
                message={`Are you sure you want to delete "${playlist.name}"? This action cannot be undone.`}
                confirmText={t("Delete")}
                cancelText="Cancel"
                variant="danger"
            />
        </div>
    );
}
