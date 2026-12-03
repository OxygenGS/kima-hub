"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, useEffect, useRef, useCallback } from "react";
import { cn } from "@/lib/cn";
import { useAudio } from "@/lib/audio-context";
import { usePlaybackTime } from "@/lib/audio-playback-context";
import { api } from "@/lib/api";
import { DPAD_KEYS } from "@/lib/tv-utils";
import { useTVNavigation } from "@/hooks/useTVNavigation";
import { formatTime, clampTime, formatMediaDuration } from "@/lib/format";
import { RefreshCw, SkipBack, SkipForward, Shuffle, Repeat } from "lucide-react";
import { CachedImage } from "@/components/ui/CachedImage";
import { KimaMark } from "@/components/ui/KimaMark";
import { useLanguage } from "@/lib/i18n/language-context";
import { translate } from "@/lib/i18n/translations";
import { useBranding } from "@/lib/branding-context";

const tvNavigation = [
    { name: "Home", href: "/" },
    { name: "Search", href: "/search" },
    { name: "Collection", href: "/collection" },
    { name: "Audiobooks", href: "/audiobooks" },
    { name: "Podcasts", href: "/podcasts" },
    { name: "Discovery", href: "/discover" },
    { name: "Playlists", href: "/playlists" },
];

/** Detail pages that belong to a tab without sharing its URL prefix. */
const TV_ALIASES: Record<string, string> = { "/playlist": "/playlists", "/album": "/collection", "/artist": "/collection" };

/** Which TV tab is active: exact match, a nested page of it, or an alias. Never a mere prefix ("/playlists2"). */
export function tvActiveIndex(pathname: string): number {
    const within = (href: string) => pathname === href || pathname.startsWith(href + "/");
    const direct = tvNavigation.findIndex(n => n.href !== "/" && within(n.href));
    if (direct >= 0) return direct;
    const alias = Object.entries(TV_ALIASES).find(([prefix]) => within(prefix));
    if (alias) return tvNavigation.findIndex(n => n.href === alias[1]);
    return pathname === "/" ? 0 : -1;
}

export function TVLayout({ children }: { children: React.ReactNode }) {
    const { locale } = useLanguage();
    const t = (label: string) => translate(locale, label);
    const { branding } = useBranding();
    const pathname = usePathname();
    const router = useRouter();
    // Start with nav focused and first tab selected for immediate D-pad usability
    const [focusedTabIndex, setFocusedTabIndex] = useState(0);
    const [isNavFocused, setIsNavFocused] = useState(true);
    const [isSyncing, setIsSyncing] = useState(false);
    const navRef = useRef<HTMLDivElement>(null);

    const {
        containerRef: contentRef,
        focusFirstCard,
        handleKeyDown: handleContentKeyDown,
    } = useTVNavigation({
        onBack: () => {
            setIsNavFocused(true);
            const currentIndex = tvActiveIndex(pathname);
            setFocusedTabIndex(currentIndex >= 0 ? currentIndex : 0);
        },
    });

    const {
        currentTrack,
        currentAudiobook,
        currentPodcast,
        playbackType,
        isPlaying,
        pause,
        resumeWithGesture,
        duration,
        next,
        previous,
        isShuffle,
        toggleShuffle,
        repeatMode,
        toggleRepeat,
        seek,
    } = useAudio();
    const currentTime = usePlaybackTime();

    useEffect(() => {
        document.documentElement.classList.add('tv-mode');
        document.body.classList.add('tv-mode');
        return () => {
            document.documentElement.classList.remove('tv-mode');
            document.body.classList.remove('tv-mode');
        };
    }, []);

    const currentTimeRef = useRef(currentTime);
    const durationRef = useRef(duration);

    useEffect(() => {
        currentTimeRef.current = currentTime;
    }, [currentTime]);

    useEffect(() => {
        durationRef.current = duration;
    }, [duration]);

    const hasMedia = !!(currentTrack || currentAudiobook || currentPodcast);

    let title = "";
    let artist = "";
    let coverUrl: string | null = null;

    if (playbackType === "track" && currentTrack) {
        title = currentTrack.title;
        artist = currentTrack.artist?.name || "";
        coverUrl = currentTrack.album?.coverArt
            ? api.getCoverArtUrl(currentTrack.album.coverArt, 96)
            : null;
    } else if (playbackType === "audiobook" && currentAudiobook) {
        title = currentAudiobook.title;
        artist = currentAudiobook.author || "";
        coverUrl = currentAudiobook.coverUrl
            ? api.getCoverArtUrl(currentAudiobook.coverUrl, 96)
            : null;
    } else if (playbackType === "podcast" && currentPodcast) {
        title = currentPodcast.title;
        artist = currentPodcast.podcastTitle || "";
        coverUrl = currentPodcast.coverUrl
            ? api.getCoverArtUrl(currentPodcast.coverUrl, 96)
            : null;
    }

    const clampedCurrentTime = clampTime(currentTime, duration);
    const repeatLabel = t(repeatMode === "one" ? "Repeat one" : repeatMode === "all" ? "Repeat all" : "Repeat off");

    const handleSync = async () => {
        setIsSyncing(true);
        try {
            await api.scanLibrary();
        } catch (error) {
            console.error("Sync failed:", error);
        } finally {
            setIsSyncing(false);
        }
    };

    const handleKeyDown = useCallback((e: KeyboardEvent) => {
        // Media keys work globally regardless of focus state
        if (hasMedia) {
            switch (e.key) {
                case DPAD_KEYS.PLAY_PAUSE:
                case "MediaPlayPause":
                case " ": // Space bar as play/pause
                    // Only use space when not in an input field
                    if (e.key === " ") {
                        const target = e.target as HTMLElement;
                        if (target.tagName === "INPUT" || target.tagName === "TEXTAREA") {
                            return;
                        }
                    }
                    e.preventDefault();
                    if (isPlaying) { pause(); } else { resumeWithGesture(); }
                    return;
                case "MediaTrackNext":
                    e.preventDefault();
                    next();
                    return;
                case "MediaTrackPrevious":
                    e.preventDefault();
                    previous();
                    return;
                case DPAD_KEYS.FAST_FORWARD:
                case "MediaFastForward":
                    e.preventDefault();
                    seek(Math.min(currentTimeRef.current + 10, durationRef.current));
                    return;
                case DPAD_KEYS.REWIND:
                case "MediaRewind":
                    e.preventDefault();
                    seek(Math.max(currentTimeRef.current - 10, 0));
                    return;
            }
        }

        if (isNavFocused) {
            if (e.key === DPAD_KEYS.LEFT) {
                e.preventDefault();
                setFocusedTabIndex(prev => Math.max(0, prev - 1));
            } else if (e.key === DPAD_KEYS.RIGHT) {
                e.preventDefault();
                setFocusedTabIndex(prev => Math.min(tvNavigation.length - 1, prev + 1));
            } else if (e.key === DPAD_KEYS.DOWN) {
                e.preventDefault();
                setIsNavFocused(false);
                // Use the navigation hook to focus first card
                focusFirstCard();
            } else if (e.key === DPAD_KEYS.CENTER) {
                e.preventDefault();
                router.push(tvNavigation[focusedTabIndex].href);
            }
        } else {
            handleContentKeyDown(e);
        }
    }, [isNavFocused, focusedTabIndex, router, hasMedia, isPlaying, pause, resumeWithGesture, next, previous, seek, focusFirstCard, handleContentKeyDown]);

    useEffect(() => {
        window.addEventListener("keydown", handleKeyDown);
        return () => window.removeEventListener("keydown", handleKeyDown);
    }, [handleKeyDown]);

    // Focus correct nav tab when isNavFocused changes or focusedTabIndex changes
    useEffect(() => {
        if (isNavFocused && navRef.current) {
            const tabs = navRef.current.querySelectorAll<HTMLAnchorElement>('[data-tv-tab]');
            tabs[focusedTabIndex]?.focus();
        }
    }, [focusedTabIndex, isNavFocused]);

    // On initial mount and pathname change, set the correct focused tab
    const [focusedForPathname, setFocusedForPathname] = useState<string | null>(null);
    if (pathname !== focusedForPathname) {
        setFocusedForPathname(pathname);
        const currentIndex = tvActiveIndex(pathname);
        if (currentIndex >= 0) {
            setFocusedTabIndex(currentIndex);
        }
    }

    const activeIndex = tvActiveIndex(pathname);

    return (
        <>
            <header className="tv-nav">
                <Link href="/" className="tv-logo">
                    {branding.hasCustomLogo ? (
                        <CachedImage src={branding.logoUrl} alt="" width={24} height={24} className="object-contain" />
                    ) : <KimaMark size={24} />}
                    <span>{branding.name}</span>
                </Link>

                <nav ref={navRef} className="tv-nav-links" aria-label={t("TV navigation")}>
                    {tvNavigation.map((item, index) => {
                        const isActive = index === activeIndex;
                        const isFocused = isNavFocused && focusedTabIndex === index;

                        return (
                            <Link
                                key={item.name}
                                href={item.href}
                                data-tv-tab
                                className={cn("tv-nav-link", isActive && "active", isFocused && "focused")}
                                onFocus={() => {
                                    setIsNavFocused(true);
                                    setFocusedTabIndex(index);
                                }}
                            >
                                {t(item.name)}
                            </Link>
                        );
                    })}
                </nav>

                <div className="flex-1" />

                <button
                    onClick={handleSync}
                    disabled={isSyncing}
                    className="tv-sync-btn"
                    title={t("Sync library")}
                    aria-label={t("Sync library")}
                >
                    <RefreshCw className={cn("w-4 h-4", isSyncing && "animate-spin")} />
                </button>
            </header>

            {/* Now Playing Bar - below nav */}
            {hasMedia && (
                <div className="tv-now-playing-bar">
                    {coverUrl && (
                        <CachedImage src={coverUrl} alt={title} width={48} height={48} className="tv-np-cover" />
                    )}
                    <div className="tv-np-info">
                        <div className="tv-np-title">{title}</div>
                        <div className="tv-np-artist">{artist}</div>
                    </div>

                    <div className="tv-np-time">
                        {formatTime(clampedCurrentTime)} / {formatMediaDuration(playbackType, duration, clampedCurrentTime)}
                    </div>

                    <button
                        onClick={toggleShuffle}
                        className={cn("tv-np-ctrl", isShuffle && "active")}
                        title={t("Shuffle")}
                        aria-label={t("Shuffle")}
                        aria-pressed={isShuffle}
                    >
                        <Shuffle className="w-4 h-4" />
                    </button>

                    <button onClick={previous} className="tv-np-ctrl" title={t("Previous track")} aria-label={t("Previous track")}>
                        <SkipBack className="w-4 h-4" />
                    </button>

                    <button onClick={() => isPlaying ? pause() : resumeWithGesture()} className="tv-np-btn" aria-label={t(isPlaying ? "Pause" : "Play")}>
                        {isPlaying ? (
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
                                <rect x="6" y="4" width="4" height="16" />
                                <rect x="14" y="4" width="4" height="16" />
                            </svg>
                        ) : (
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
                                <polygon points="5,3 19,12 5,21" />
                            </svg>
                        )}
                    </button>

                    <button onClick={next} className="tv-np-ctrl" title={t("Next track")} aria-label={t("Next track")}>
                        <SkipForward className="w-4 h-4" />
                    </button>

                    <button
                        onClick={toggleRepeat}
                        className={cn("tv-np-ctrl", repeatMode !== "off" && "active")}
                        title={repeatLabel}
                        aria-label={repeatLabel}
                        aria-pressed={repeatMode !== "off"}
                    >
                        <Repeat className="w-4 h-4" />
                        {repeatMode === "one" && <span className="tv-np-repeat-one">1</span>}
                    </button>
                </div>
            )}

            <main id="main-content" tabIndex={-1} ref={contentRef} className="tv-content">
                {children}
            </main>
        </>
    );
}
