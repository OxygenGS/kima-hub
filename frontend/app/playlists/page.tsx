"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { usePlaylistStudioQuery } from "@/hooks/useQueries";
import { useQueryClient } from "@tanstack/react-query";
import { queryKeys } from "@/hooks/useQueries";
import { useAudioControls } from "@/lib/audio-context";
import {
    Play,
    Music,
    Eye,
    EyeOff,
    ListMusic,
    Plus,
    Link2,
    FileMusic,
    Compass,
    X,
    Check,
    Search,
    ArrowLeft,
    ArrowRight,
    Sparkles,
} from "lucide-react";
import { LoadingScreen } from "@/components/ui/LoadingScreen";
import { api } from "@/lib/api";
import { notify } from "@/lib/notify";
import { useLanguage } from "@/lib/i18n/language-context";
import { translate } from "@/lib/i18n/translations";
import { cn } from "@/lib/cn";
import { settingsFieldClass } from "@/features/settings/components/ui/fieldStyles";
import { PageHeader } from "@/components/layout/PageHeader";
import { SectionHeader } from "@/components/ui/SectionHeader";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { MediaCard } from "@/components/cards/MediaCard";
import { mosaicCovers } from "@/features/playlist/coverMosaic";
import { SmartPlaylistBuilder } from "@/features/playlist/SmartPlaylistBuilder";
import { useCreateSmartPlaylistMutation } from "@/hooks/useQueries";
import { PLAYLIST_CREATE_EVENT, type PlaylistCreateKind } from "@/lib/command-palette";

type ActionPanel = "create" | "smart" | "importUrl" | "importFile" | null;

interface PlaylistItem {
    id: string;
    track: {
        album?: {
            coverUrl?: string | null;
        };
    };
}

interface Playlist {
    id: string;
    name: string;
    trackCount?: number;
    items?: PlaylistItem[];
    isOwner?: boolean;
    isHidden?: boolean;
    isSmart?: boolean;
    coverUpdatedAt?: string | null;
    user?: {
        username: string;
    };
}

function mosaicUrls(items: PlaylistItem[] | undefined): string[] {
    return mosaicCovers((items ?? []).map((item) => item.track?.album?.coverUrl)).map(
        (cover) => api.getCoverArtUrl(cover, 200),
    );
}

function PlaylistCard({
    playlist,
    index,
    onPlay,
    onToggleHide,
    isHiddenView = false,
}: {
    playlist: Playlist;
    index: number;
    onPlay: (playlistId: string) => void;
    onToggleHide: (playlistId: string, hide: boolean) => void;
    isHiddenView?: boolean;
}) {
    const { t } = useLanguage();
    const isShared = playlist.isOwner === false;
    const [isHiding, setIsHiding] = useState(false);
    const imageUrl = useMemo(() => mosaicUrls(playlist.items), [playlist.items]);

    const handleToggleHide = async (e: React.MouseEvent) => {
        e.preventDefault();
        e.stopPropagation();
        setIsHiding(true);
        try {
            await onToggleHide(playlist.id, !playlist.isHidden);
        } finally {
            setIsHiding(false);
        }
    };

    return (
        <MediaCard
            href={`/playlist/${playlist.id}`}
            title={playlist.name}
            subtitle={`${playlist.isSmart ? `${t("Smart")} · ` : ""}${isShared && playlist.user?.username ? `${playlist.user.username} · ` : ""}${playlist.trackCount || 0} ${t((playlist.trackCount || 0) === 1 ? "song" : "songs")}`}
            imageUrl={playlist.coverUpdatedAt
                ? api.getPlaylistCoverUrl(playlist.id, playlist.coverUpdatedAt)
                : imageUrl}
            fallbackIcon={Music}
            type="track"
            index={index}
            className={cn(isHiddenView && "opacity-60 hover:opacity-100")}
            action={{ icon: Play, label: t("Play"), onClick: () => onPlay(playlist.id) }}
            corner={
                (isHiddenView || isShared) && (
                    <button
                        type="button"
                        onClick={handleToggleHide}
                        disabled={isHiding}
                        aria-label={t(playlist.isHidden ? "Show playlist" : "Hide playlist")}
                        title={t(playlist.isHidden ? "Show playlist" : "Hide playlist")}
                        className={cn(
                            "w-10 h-10 rounded-control flex items-center justify-center bg-black/70 backdrop-blur-sm opacity-100 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 focus-visible:opacity-100 transition-opacity duration-150",
                            playlist.isHidden ? "text-success" : "text-[var(--text-muted)]",
                            isHiding && "opacity-50 cursor-not-allowed",
                        )}
                    >
                        {playlist.isHidden ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                    </button>
                )
            }
        />
    );
}

// --- Inline action panels ---

/** The Settings field look, sized to share a row with its buttons. */
const PANEL_INPUT = cn(settingsFieldClass, "w-auto px-3 py-2");

function PanelCloseButton({ onClick, disabled }: { onClick: () => void; disabled?: boolean }) {
    const { t } = useLanguage();
    return (
        <button
            type="button"
            aria-label={t("Close")}
            title={t("Close")}
            onClick={onClick}
            disabled={disabled}
            className="inline-grid h-11 w-11 place-items-center rounded-control text-[var(--text-muted)] hover:bg-white/[0.06] hover:text-[var(--text-primary)] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
        >
            <X className="w-4 h-4" />
        </button>
    );
}

function CreatePanel({ onClose }: { onClose: () => void }) {
    const { t, locale } = useLanguage();
    const router = useRouter();
    const queryClient = useQueryClient();
    const [name, setName] = useState("");
    const [isPublic, setIsPublic] = useState(false);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const inputRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        inputRef.current?.focus();
    }, []);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        const trimmed = name.trim();
        if (!trimmed) return;

        setIsSubmitting(true);
        setError(null);
        try {
            const result = await api.createPlaylist(trimmed, isPublic);
            queryClient.invalidateQueries({ queryKey: queryKeys.playlists() });
            onClose();
            if (result?.id) {
                router.push(`/playlist/${result.id}`);
            }
        } catch (err) {
            setError(err instanceof Error ? err.message : t("Failed to create playlist"));
            setIsSubmitting(false);
        }
    };

    return (
        <form onSubmit={handleSubmit} className="flex flex-wrap items-center gap-3">
            <input
                ref={inputRef}
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={t("Playlist name...")}
                className={cn("flex-1 min-w-[180px]", PANEL_INPUT)}
                disabled={isSubmitting}
            />
            <button
                type="button"
                onClick={() => setIsPublic(!isPublic)}
                className={cn(
                    "min-h-11 px-3 py-2 rounded-pill text-xs font-semibold border transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand",
                    isPublic
                        ? "bg-brand-tint border-[var(--brand-ring)] text-brand-fg"
                        : "bg-white/[0.05] border-hairline text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-white/[0.09]"
                )}
            >
                {t(isPublic ? "Public" : "Private")}
            </button>
            <Button
                variant="primary"
                size="sm"
                type="submit"
                disabled={!name.trim()}
                isLoading={isSubmitting}
            >
                {!isSubmitting && <Check className="w-3.5 h-3.5" />}
                {t("Create")}
            </Button>
            <PanelCloseButton onClick={onClose} />
            {error && (
                <p className="w-full text-xs tabular-nums text-danger-light mt-1">{translate(locale, error)}</p>
            )}
        </form>
    );
}

function SmartCreatePanel({ onClose }: { onClose: () => void }) {
    const router = useRouter();
    const { mutateAsync: createSmart } = useCreateSmartPlaylistMutation();
    return (
        <SmartPlaylistBuilder
            onCancel={onClose}
            onCreate={async ({ name, isPublic, rules }) => {
                const created = await createSmart({ name, isPublic, rules });
                return { id: created.id, trackCount: created.trackCount };
            }}
            onSaved={({ id }) => {
                onClose();
                router.push(`/playlist/${id}`);
            }}
        />
    );
}

function ImportUrlPanel({ onClose }: { onClose: () => void }) {
    const { t, locale } = useLanguage();
    const [url, setUrl] = useState("");
    const [error, setError] = useState<string | null>(null);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const inputRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        inputRef.current?.focus();
    }, []);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        const trimmed = url.trim();
        if (!trimmed) return;

        setIsSubmitting(true);
        setError(null);
        try {
            await api.post<{ jobId: string }>("/spotify/import/quick", { url: trimmed });
            onClose();
        } catch (err) {
            setError(err instanceof Error ? err.message : t("Failed to start import"));
        } finally {
            setIsSubmitting(false);
        }
    };

    return (
        <form onSubmit={handleSubmit} className="flex flex-wrap items-center gap-3">
            <input
                ref={inputRef}
                type="text"
                value={url}
                onChange={(e) => { setUrl(e.target.value); setError(null); }}
                placeholder={t("Paste a playlist URL (Spotify, YouTube, SoundCloud...)")}
                className={cn("flex-1 min-w-[220px]", PANEL_INPUT)}
                disabled={isSubmitting}
            />
            <Button
                variant="primary"
                size="sm"
                type="submit"
                disabled={!url.trim()}
                isLoading={isSubmitting}
            >
                {!isSubmitting && <Link2 className="w-3.5 h-3.5" />}
                {t("Import")}
            </Button>
            <PanelCloseButton onClick={onClose} disabled={isSubmitting} />
            {error && (
                <p className="w-full text-xs tabular-nums text-danger-light mt-1">{translate(locale, error)}</p>
            )}
        </form>
    );
}

function ImportM3UPanel({ onClose }: { onClose: () => void }) {
    const { t, locale } = useLanguage();
    const queryClient = useQueryClient();
    const [file, setFile] = useState<File | null>(null);
    const [playlistName, setPlaylistName] = useState("");
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [result, setResult] = useState<{ playlistId: string; matched: number; total: number } | null>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);
    const nameInputRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        fileInputRef.current?.click();
    }, []);

    useEffect(() => {
        if (file) {
            nameInputRef.current?.focus();
        }
    }, [file]);

    const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const selected = e.target.files?.[0];
        if (!selected) {
            onClose();
            return;
        }
        setFile(selected);
        const nameWithoutExt = selected.name.replace(/\.(m3u8?|M3U8?)$/, "");
        setPlaylistName(nameWithoutExt);
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!file || !playlistName.trim()) return;

        setIsSubmitting(true);
        setError(null);
        try {
            const res = await api.importM3U(file, playlistName.trim());
            setResult({ playlistId: res.playlistId, matched: res.matched, total: res.total });
            queryClient.invalidateQueries({ queryKey: queryKeys.playlists() });
        } catch (err) {
            setError(err instanceof Error ? err.message : "M3U import failed");
            setIsSubmitting(false);
        }
    };

    if (result) {
        return (
            <div className="flex flex-wrap items-center gap-3">
                <div className="flex items-center gap-2 text-sm text-[var(--text-primary)]">
                    <Check className="w-4 h-4 text-success shrink-0" />
                    <span>
                        {t("Created")} &ldquo;{playlistName}&rdquo; — {result.matched} {t("of")} {result.total} {t("tracks matched")}.
                    </span>
                </div>
                <Link
                    href={`/playlist/${result.playlistId}`}
                    className="inline-flex min-h-11 items-center justify-center gap-2 px-3.5 rounded-control bg-brand text-brand-ink text-xs font-semibold hover:bg-brand-hover transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                >
                    {t("View Playlist")}
                </Link>
                <PanelCloseButton onClick={onClose} />
            </div>
        );
    }

    return (
        <>
            <input
                ref={fileInputRef}
                type="file"
                accept=".m3u,.m3u8"
                onChange={handleFileChange}
                className="hidden"
            />
            {file && (
                <form onSubmit={handleSubmit} className="flex flex-wrap items-center gap-3">
                    <div className="flex items-center gap-2 px-3 py-2 rounded-control bg-surface-2 border border-hairline text-xs tabular-nums text-[var(--text-secondary)] shrink-0">
                        <FileMusic className="w-3.5 h-3.5 text-brand-fg" />
                        {file.name}
                    </div>
                    <input
                        ref={nameInputRef}
                        type="text"
                        value={playlistName}
                        onChange={(e) => setPlaylistName(e.target.value)}
                        placeholder={t("Playlist name...")}
                        className={cn("flex-1 min-w-[180px]", PANEL_INPUT)}
                        disabled={isSubmitting}
                    />
                    <Button
                        variant="primary"
                        size="sm"
                        type="submit"
                        disabled={!playlistName.trim()}
                        isLoading={isSubmitting}
                    >
                        {!isSubmitting && <Check className="w-3.5 h-3.5" />}
                        {t("Create Playlist")}
                    </Button>
                    <PanelCloseButton onClick={onClose} />
                    {error && (
                        <p className="w-full text-xs tabular-nums text-danger-light mt-1">{translate(locale, error)}</p>
                    )}
                </form>
            )}
        </>
    );
}

// --- Action bar button ---

function ActionButton({
    icon: Icon,
    label,
    active,
    onClick,
    primary = false,
}: {
    icon: React.ComponentType<{ className?: string }>;
    label: string;
    active: boolean;
    onClick: () => void;
    primary?: boolean;
}) {
    return (
        <button
            onClick={onClick}
            aria-label={label}
            aria-expanded={active}
            className={cn(
                "flex min-h-11 items-center gap-2 px-3.5 py-2 rounded-control border text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand",
                primary
                    ? active
                        ? "border-transparent bg-brand text-brand-ink ring-2 ring-[var(--brand-ring)]"
                        : "border-transparent bg-brand text-brand-ink hover:bg-brand-hover"
                    : active
                        ? "bg-brand-tint text-brand-fg border-[var(--brand-ring)]"
                        : "bg-white/[0.05] text-[var(--text-primary)] border-hairline hover:bg-white/[0.09] hover:border-hairline-strong"
            )}
        >
            <Icon className="w-4 h-4" />
            <span className="hidden sm:inline">{label}</span>
        </button>
    );
}

// --- Getting started ---

function ActionRow({
    icon: Icon,
    title,
    subtitle,
    brand = false,
    onClick,
    children,
}: {
    icon: React.ComponentType<{ className?: string }>;
    title: string;
    subtitle: string;
    brand?: boolean;
    onClick: () => void;
    children?: React.ReactNode;
}) {
    return (
        <div className="space-y-3">
            <button onClick={onClick} className="flex items-center gap-3 rounded-control text-left group focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand">
                <div
                    className={cn(
                        "w-10 h-10 rounded-control border flex items-center justify-center shrink-0 transition-colors",
                        brand
                            ? "bg-brand-tint border-transparent group-hover:bg-brand-tint-strong"
                            : "bg-white/[0.05] border-hairline group-hover:bg-white/[0.09]"
                    )}
                >
                    <Icon className={cn("w-5 h-5", brand ? "text-brand-fg" : "text-[var(--text-muted)]")} />
                </div>
                <div>
                    <h3 className="text-sm font-bold tracking-tight text-[var(--text-primary)]">{title}</h3>
                    <p className="text-xs text-[var(--text-muted)]">{subtitle}</p>
                </div>
            </button>
            {children && <div className="pl-[52px]">{children}</div>}
        </div>
    );
}

function GettingStarted({
    activeAction,
    toggle,
    close,
}: {
    activeAction: ActionPanel;
    toggle: (a: ActionPanel) => void;
    close: () => void;
}) {
    const { t } = useLanguage();
    return (
        <div className="relative overflow-hidden rounded-tile border border-hairline bg-surface-1 p-6 sm:p-8 md:p-10">
            <div className="flex items-center gap-3 mb-8 pb-4 border-b border-hairline">
                <span aria-hidden="true" className="w-1.5 h-1.5 rounded-full bg-brand" />
                <span className="text-sm font-bold text-brand-fg">
                    {t("Getting Started")}
                </span>
            </div>

            <div className="grid gap-6 md:grid-cols-2">
                <ActionRow
                    icon={Plus}
                    title={t("Create your first playlist")}
                    subtitle={t("Start from scratch")}
                    brand
                    onClick={() => toggle("create")}
                >
                    {activeAction === "create" && <CreatePanel onClose={close} />}
                </ActionRow>

                <ActionRow
                    icon={Sparkles}
                    title={t("New smart playlist")}
                    subtitle={t("Fills itself from rules and stays up to date")}
                    onClick={() => toggle("smart")}
                >
                    {activeAction === "smart" && <SmartCreatePanel onClose={close} />}
                </ActionRow>

                <ActionRow
                    icon={Link2}
                    title={t("Import from Spotify or Deezer")}
                    subtitle={t("Paste a playlist URL")}
                    onClick={() => toggle("importUrl")}
                >
                    {activeAction === "importUrl" && <ImportUrlPanel onClose={close} />}
                </ActionRow>

                <ActionRow
                    icon={FileMusic}
                    title={t("Import from M3U file")}
                    subtitle={t("Upload .m3u or .m3u8")}
                    onClick={() => toggle("importFile")}
                >
                    {activeAction === "importFile" && <ImportM3UPanel onClose={close} />}
                </ActionRow>

                <div>
                    <Link
                        href="/browse/playlists"
                        className="flex items-center gap-3 rounded-control text-left group focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand"
                    >
                        <div className="w-10 h-10 rounded-control bg-white/[0.05] border border-hairline flex items-center justify-center shrink-0 group-hover:bg-white/[0.09] transition-colors">
                            <Compass className="w-5 h-5 text-[var(--text-muted)]" />
                        </div>
                        <div>
                            <h3 className="text-sm font-bold tracking-tight text-[var(--text-primary)]">{t("Browse public playlists")}</h3>
                            <p className="text-xs text-[var(--text-muted)]">{t("Discover shared music")}</p>
                        </div>
                    </Link>
                </div>
            </div>
        </div>
    );
}

// --- Main page ---

export default function PlaylistsPage() {
    const { t } = useLanguage();
    const { playTracks } = useAudioControls();
    const queryClient = useQueryClient();
    const [showHiddenTab, setShowHiddenTab] = useState(false);
    const [activeAction, setActiveAction] = useState<ActionPanel>(null);
    const [searchInput, setSearchInput] = useState("");
    const [searchQuery, setSearchQuery] = useState("");
    const [ownerFilter, setOwnerFilter] = useState<"all" | "mine" | "shared">("all");
    const [sortOrder, setSortOrder] = useState<"recent" | "oldest" | "name-asc" | "name-desc">("recent");
    const [page, setPage] = useState(1);
    const pageSize = 24;

    useEffect(() => {
        const timer = window.setTimeout(() => {
            setSearchQuery(searchInput.trim());
            setPage(1);
        }, 250);
        return () => window.clearTimeout(timer);
    }, [searchInput]);

    const { data: studio, isLoading, isFetching, isError, isPlaceholderData } = usePlaylistStudioQuery({
        q: searchQuery,
        scope: showHiddenTab ? "hidden" : "visible",
        owner: ownerFilter,
        sort: sortOrder,
        page,
        limit: pageSize,
    });
    const visibleCount = studio?.counts.visible ?? 0;
    const hiddenCount = studio?.counts.hidden ?? 0;
    const displayedPlaylists = isPlaceholderData ? [] : (studio?.items ?? []);
    const resultCount = studio?.total ?? 0;

    // A filter that leaves fewer pages clamps the current page to the last one.
    if (!isPlaceholderData && studio && page > studio.pages) setPage(studio.pages);

    // ?new=playlist|smart, or the create-playlist event when already here (both
    // from the command palette), opens that create form. The parameter is dropped
    // so a reload does not reopen it.
    useEffect(() => {
        const openForm = (kind: unknown) => {
            if (kind === "smart") setActiveAction("smart");
            else if (kind === "playlist") setActiveAction("create");
        };
        const params = new URLSearchParams(window.location.search);
        const requested = params.get("new");
        if (requested) {
            params.delete("new");
            const rest = params.toString();
            window.history.replaceState(window.history.state, "", window.location.pathname + (rest ? `?${rest}` : "") + window.location.hash);
            openForm(requested);
        }
        const onCreate = (event: Event) => openForm((event as CustomEvent<PlaylistCreateKind>).detail);
        window.addEventListener(PLAYLIST_CREATE_EVENT, onCreate);
        return () => window.removeEventListener(PLAYLIST_CREATE_EVENT, onCreate);
    }, []);

    useEffect(() => {
        const handlePlaylistEvent = () => {
            queryClient.invalidateQueries({ queryKey: queryKeys.playlists() });
        };

        window.addEventListener("playlist-created", handlePlaylistEvent);
        window.addEventListener("playlist-updated", handlePlaylistEvent);
        window.addEventListener("playlist-deleted", handlePlaylistEvent);

        return () => {
            window.removeEventListener("playlist-created", handlePlaylistEvent);
            window.removeEventListener("playlist-updated", handlePlaylistEvent);
            window.removeEventListener("playlist-deleted", handlePlaylistEvent);
        };
    }, [queryClient]);

    const handlePlayPlaylist = async (playlistId: string) => {
        try {
            const playlist = await api.getPlaylist(playlistId);
            if (playlist?.items && playlist.items.length > 0) {
                const tracks = playlist.items.map((item: { track: { id: string; title: string; duration: number; album?: { id?: string; title?: string; coverArt?: string; artist?: { id?: string; name?: string } } } }) => ({
                    id: item.track.id,
                    title: item.track.title,
                    artist: {
                        name: item.track.album?.artist?.name || "Unknown",
                        id: item.track.album?.artist?.id,
                    },
                    album: {
                        title: item.track.album?.title || "Unknown",
                        coverArt: item.track.album?.coverArt,
                        id: item.track.album?.id,
                    },
                    duration: item.track.duration,
                }));
                playTracks(tracks, 0);
            }
        } catch (error) {
            console.error("Failed to play playlist:", error);
        }
    };

    const handleToggleHide = async (playlistId: string, hide: boolean) => {
        try {
            if (hide) {
                await api.hidePlaylist(playlistId);
            } else {
                await api.unhidePlaylist(playlistId);
            }
            queryClient.invalidateQueries({ queryKey: queryKeys.playlists() });
        } catch (error) {
            console.error("Failed to toggle playlist visibility:", error);
            notify.error(t("Failed to update playlist visibility"));
        }
    };

    const toggleAction = (action: ActionPanel) => {
        setActiveAction((prev) => (prev === action ? null : action));
    };

    if (isLoading) {
        return <LoadingScreen />;
    }

    const emptyStateHasForms = Boolean(studio) && visibleCount === 0 && !showHiddenTab &&
        !searchInput.trim() && ownerFilter === "all" && !isPlaceholderData && !isError;

    return (
        <div className="min-h-screen bg-surface-0 section-stack">
            <PageHeader
                eyebrow={t("Your library")}
                title={t("Playlists")}
                description={
                    `${visibleCount} ${t(visibleCount === 1 ? "playlist" : "playlists")}` +
                    (hiddenCount > 0 ? ` · ${hiddenCount} ${t("hidden")}` : "")
                }
                actions={
                    (hiddenCount > 0 || showHiddenTab) && (
                        <Button
                            variant="secondary"
                            size="sm"
                            aria-pressed={showHiddenTab}
                            onClick={() => { setShowHiddenTab(!showHiddenTab); setPage(1); }}
                        >
                            {showHiddenTab ? t("Show all") : `${t("Hidden")} (${hiddenCount})`}
                        </Button>
                    )
                }
            >
                <div className="flex flex-wrap items-center gap-2 mt-5">
                    <ActionButton
                        icon={Plus}
                        label={t("Create")}
                        active={activeAction === "create"}
                        onClick={() => toggleAction("create")}
                        primary
                    />
                    <ActionButton
                        icon={Sparkles}
                        label={t("New smart playlist")}
                        active={activeAction === "smart"}
                        onClick={() => toggleAction("smart")}
                    />
                    <ActionButton
                        icon={Link2}
                        label={t("Import URL")}
                        active={activeAction === "importUrl"}
                        onClick={() => toggleAction("importUrl")}
                    />
                    <ActionButton
                        icon={FileMusic}
                        label={t("Import File")}
                        active={activeAction === "importFile"}
                        onClick={() => toggleAction("importFile")}
                    />
                    <Link
                        href="/browse/playlists"
                        aria-label={t("Browse playlists")}
                        className="flex min-h-11 items-center gap-2 px-3.5 py-2 rounded-control border border-hairline bg-white/[0.05] text-xs font-semibold text-[var(--text-primary)] hover:bg-white/[0.09] hover:border-hairline-strong transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                    >
                        <Compass className="w-4 h-4" />
                        <span className="hidden sm:inline">{t("Browse")}</span>
                    </Link>
                </div>

                {/* Inline action panel; with no playlists the empty state below shows the same forms */}
                {activeAction && !emptyStateHasForms && (
                    <div className="mt-4 p-4 sm:p-5 rounded-card bg-surface-1 border border-hairline">
                        {activeAction === "create" && (
                            <CreatePanel onClose={() => setActiveAction(null)} />
                        )}
                        {activeAction === "smart" && (
                            <SmartCreatePanel onClose={() => setActiveAction(null)} />
                        )}
                        {activeAction === "importUrl" && (
                            <ImportUrlPanel onClose={() => setActiveAction(null)} />
                        )}
                        {activeAction === "importFile" && (
                            <ImportM3UPanel onClose={() => setActiveAction(null)} />
                        )}
                    </div>
                )}
            </PageHeader>

            <div className="relative page-shell pb-24 animate-rise">
                <div className="mb-6 flex flex-wrap items-center gap-3" role="search">
                    <div className="relative min-w-[200px] flex-1 max-w-lg">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--text-muted)] pointer-events-none" />
                        <input
                            type="search"
                            value={searchInput}
                            onChange={(event) => setSearchInput(event.target.value)}
                            maxLength={120}
                            autoComplete="off"
                            aria-label={t("Search playlists by name")}
                            placeholder={t("Search playlists by name")}
                            className={cn(settingsFieldClass, "pl-10 pr-3")}
                        />
                    </div>
                    <label className="sr-only" htmlFor="playlist-owner-filter">{t("Playlist ownership")}</label>
                    <select
                        id="playlist-owner-filter"
                        aria-label={t("Playlist ownership")}
                        value={ownerFilter}
                        onChange={(event) => {
                            setOwnerFilter(event.target.value as typeof ownerFilter);
                            setPage(1);
                        }}
                        className={cn(settingsFieldClass, "w-auto [color-scheme:dark]")}
                    >
                        <option value="all">{t("All owners")}</option>
                        <option value="mine">{t("My playlists")}</option>
                        <option value="shared">{t("Public playlists by others")}</option>
                    </select>
                    <label className="sr-only" htmlFor="playlist-sort-order">{t("Sort playlists")}</label>
                    <select
                        id="playlist-sort-order"
                        aria-label={t("Sort playlists")}
                        value={sortOrder}
                        onChange={(event) => {
                            setSortOrder(event.target.value as typeof sortOrder);
                            setPage(1);
                        }}
                        className={cn(settingsFieldClass, "w-auto [color-scheme:dark]")}
                    >
                        <option value="recent">{t("Newest first")}</option>
                        <option value="oldest">{t("Oldest first")}</option>
                        <option value="name-asc">{t("Name A to Z")}</option>
                        <option value="name-desc">{t("Name Z to A")}</option>
                    </select>
                </div>
                <p role="status" aria-live="polite" className="mb-4 text-xs text-[var(--text-muted)]">
                    {isFetching ? t("Searching playlists") : `${resultCount} ${t(resultCount === 1 ? "playlist" : "playlists")}`}
                </p>
                {showHiddenTab && (
                    <div className="mb-6 px-4 py-3 bg-surface-1 rounded-card border border-hairline">
                        <p className="text-xs text-[var(--text-muted)]">
                            {t("Unhide with the eye button.")}
                        </p>
                    </div>
                )}

                {isPlaceholderData ? (
                    <div aria-live="polite" className="rounded-card border border-hairline bg-surface-1 p-8 text-center text-sm text-[var(--text-muted)]">
                        {t("Searching playlists")}
                    </div>
                ) : displayedPlaylists.length > 0 ? (
                    <div>
                        <SectionHeader type="track" title={t(showHiddenTab ? "Hidden" : "All Playlists")} count={resultCount} />

                        <div
                            data-tv-section="playlists"
                            className="grid-media"
                        >
                            {displayedPlaylists.map(
                                (playlist: Playlist, index: number) => (
                                    <PlaylistCard
                                        key={playlist.id}
                                        playlist={playlist}
                                        index={index}
                                        onPlay={handlePlayPlaylist}
                                        onToggleHide={handleToggleHide}
                                        isHiddenView={showHiddenTab}
                                    />
                                )
                            )}
                        </div>
                        {studio && studio.pages > 1 && (
                            <nav aria-label={t("Playlist pages")} className="mt-8 flex items-center justify-center gap-4">
                                <Button
                                    variant="secondary"
                                    size="sm"
                                    disabled={page <= 1 || isPlaceholderData}
                                    onClick={() => setPage((current) => Math.max(1, current - 1))}
                                >
                                    <ArrowLeft className="h-4 w-4" />
                                    {t("Previous page")}
                                </Button>
                                <span className="text-xs tabular-nums text-[var(--text-secondary)]">
                                    {t("Page")} {page} {t("of")} {studio.pages}
                                </span>
                                <Button
                                    variant="secondary"
                                    size="sm"
                                    disabled={page >= studio.pages || isPlaceholderData}
                                    onClick={() => setPage((current) => current + 1)}
                                >
                                    {t("Next page")}
                                    <ArrowRight className="h-4 w-4" />
                                </Button>
                            </nav>
                        )}
                    </div>
                ) : (
                    (searchQuery || searchInput.trim() || ownerFilter !== "all" || isError) ? (
                        <EmptyState
                            icon={<Search className="w-12 h-12" />}
                            title={t(isError ? "Could not search playlists" : "No matching playlists")}
                            description={t(isError ? "Check the connection and try again" : "Try a different search or filter")}
                        />
                    ) : showHiddenTab ? (
                        <EmptyState
                            icon={<ListMusic className="w-12 h-12" />}
                            title={t("No hidden playlists")}
                            description={t("You haven't hidden any playlists")}
                        />
                    ) : (
                        <GettingStarted
                            activeAction={activeAction}
                            toggle={toggleAction}
                            close={() => setActiveAction(null)}
                        />
                    )
                )}
            </div>
        </div>
    );
}
