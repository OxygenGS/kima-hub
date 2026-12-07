"use client";

import { useEffect, useId, useRef, useState, type ReactNode, type RefObject } from "react";
import Link from "next/link";
import { Play, Pause, SkipBack, SkipForward, ChevronDown, Music2, Shuffle,
    Repeat, Repeat1, Loader2, RotateCcw, RotateCw, RefreshCw, MicVocal, ListMusic,
    SlidersVertical, Blend, X } from "lucide-react";
import { useMediaInfo } from "@/hooks/useMediaInfo";
import { usePlayerControls } from "@/hooks/usePlayerControls";
import { useIsMobile, useIsTablet } from "@/hooks/useMediaQuery";
import { useLyricsToggle } from "@/hooks/useLyricsToggle";
import { PlayCountLine } from "@/features/stats/PlayCountLine";
import { CachedImage } from "@/components/ui/CachedImage";
import { LyricsView } from "@/components/lyrics/LyricsView";
import { NowPlayingGlow } from "@/components/layout/NowPlayingGlow";
import { useLanguage } from "@/lib/i18n/language-context";
import { translate } from "@/lib/i18n/translations";
import { formatTime, formatMediaDuration } from "@/lib/format";
import { shuffleState } from "@/lib/shuffle";
import { cn } from "@/lib/cn";
import { SeekSlider } from "./SeekSlider";
import { SleepTimer } from "./SleepTimer";
import { AudiobookSpeedSelect } from "./AudiobookSpeedSelect";
import { VibeToggleButton } from "./VibeToggleButton";
import { LikeButton } from "@/components/ui/LikeButton";
import { CastButton } from "./CastButton";
import { PanelContent, PlayerTabs, PLAYER_PANEL_LABEL, type PlayerPanelTab } from "./PlayerStudioPanels";
import { usePlayerStudio } from "./usePlayerStudio";
import { usePlayerSwipe } from "./hooks/usePlayerSwipe";
import { useOverlayFocus } from "./hooks/useOverlayFocus";
import styles from "./OverlayPlayer.module.css";

function Control({ label, title = label, onClick, children, disabled, pressed, primary, error }: {
    label: string; title?: string; onClick: () => void; children: ReactNode;
    disabled?: boolean; pressed?: boolean; primary?: boolean; error?: boolean;
}) {
    return <button type="button" className={primary ? styles.play : styles.control}
        onClick={onClick} disabled={disabled} aria-label={label} title={title}
        aria-pressed={pressed} data-error={error || undefined}>{children}</button>;
}

type SheetTab = Exclude<PlayerPanelTab, "lyrics">;

/**
 * Phones and tablets: the Queue, Sound and DJ panels open in a sheet over the
 * lower half of Now Playing. The rest of the player is inert meanwhile;
 * Escape or the close button returns focus to the chip that opened it.
 */
function PanelSheet({ tab, onClose, returnFocus, children }: {
    tab: SheetTab; onClose: () => void; returnFocus: RefObject<HTMLButtonElement | null>; children: ReactNode;
}) {
    const { t } = useLanguage();
    const headingId = useId();
    const closeButton = useRef<HTMLButtonElement>(null);
    const close = useRef(onClose);
    useEffect(() => { close.current = onClose; }, [onClose]);
    useEffect(() => {
        closeButton.current?.focus();
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key !== "Escape" || event.defaultPrevented) return;
            event.preventDefault();
            close.current();
        };
        document.addEventListener("keydown", onKeyDown);
        const chip = returnFocus.current;
        return () => {
            document.removeEventListener("keydown", onKeyDown);
            // Runs after the commit that removed the sheet, so the chip is no longer inert.
            if (chip?.isConnected) chip.focus();
        };
    }, [returnFocus]);
    return (
        <section role="dialog" aria-modal="false" aria-labelledby={headingId} className={styles.sheet} data-player-sheet={tab}>
            <div className={styles.sheetHeader}>
                <h2 id={headingId}>{t(PLAYER_PANEL_LABEL[tab])}</h2>
                <button ref={closeButton} type="button" className={styles.control} onClick={onClose}
                    aria-label={t("Close panel")} title={t("Close panel")}>
                    <X size={20} aria-hidden="true" />
                </button>
            </div>
            <div className={styles.sheetBody}>{children}</div>
        </section>
    );
}

/** Full-screen presentation, backed by the same audio controls as the desktop dock. */
export function OverlayPlayer() {
    const { t, locale } = useLanguage();
    const {
        currentTrack, currentAudiobook, currentPodcast, playbackType, isShuffle, repeatMode,
        activeOperation, isPlaying, isBuffering, canSeek, downloadProgress, audioError,
        duration, displayTime, progress, pause, resumeWithGesture, next, previous,
        returnToPreviousMode, seek, skipForward, skipBackward, toggleShuffle, toggleRepeat,
    } = usePlayerControls();
    const isMobile = useIsMobile();
    const isTablet = useIsTablet();
    /** Desktop chrome gets the side panel; phones and tablets get the chip row and sheet. */
    const wide = !isMobile && !isTablet;
    const { handleLyricsToggle, isLyricsActive } = useLyricsToggle({ inline: true });
    const { title, subtitle, coverUrl, artistLink, mediaLink, hasMedia } = useMediaInfo(500);
    const studio = usePlayerStudio();
    const [tab, setTab] = useState<PlayerPanelTab>("queue");
    const [sheet, setSheet] = useState<SheetTab | null>(null);
    const chipReturn = useRef<HTMLButtonElement | null>(null);
    const surface = useRef<HTMLDivElement>(null);
    const closeButton = useRef<HTMLButtonElement>(null);
    const open = hasMedia && !!(currentTrack || currentAudiobook || currentPodcast);
    useOverlayFocus(open, surface, closeButton, returnToPreviousMode);
    const isTrack = playbackType === "track";
    const canSkip = hasMedia && isTrack;
    const mediaId = isTrack ? currentTrack?.id
        : playbackType === "audiobook" ? currentAudiobook?.id : currentPodcast?.id;
    const showInlineLyrics = !wide && isLyricsActive && isTrack;
    const swipe = usePlayerSwipe({
        enabled: (isMobile || isTablet) && canSkip && !isLyricsActive,
        resetKey: `${playbackType}:${mediaId ?? ""}`, threshold: 60,
        onSwipe: (direction) => { if (direction === 1) previous(); else next(); },
    });
    if (!open) return null;
    const shuffle = shuffleState(hasMedia, playbackType, activeOperation.type);
    const label = t(audioError ? "Retry playback" : isBuffering ? "Buffering..." : isPlaying ? "Pause" : "Play");
    const hint = t(audioError ? "retry playback" : isBuffering ? "buffering..." : isPlaying ? "pause" : "play");
    const typeLabel = playbackType === "podcast" ? t("Podcast")
        : playbackType === "audiobook" ? t("Audiobook") : t("Your music");
    const status = audioError ? t("Playback Error") : isBuffering ? t("Buffering...")
        : isPlaying ? t("Now Playing") : t("Paused");
    // Spoken media has no queue, lyrics or transitions: only the sound panel applies.
    const tabs: PlayerPanelTab[] = isTrack ? ["queue", "lyrics", "sound", "dj"] : ["sound"];
    const activeTab = tabs.includes(tab) ? tab : tabs[0];
    const activeSheet = sheet && (isTrack || sheet === "sound") ? sheet : null;
    const openSheet = (next: SheetTab, chip: HTMLButtonElement) => { chipReturn.current = chip; setSheet(next); };
    const soundName = studio.soundLabel ? t(studio.soundLabel) : null;

    // Music keeps shuffle and repeat beside the transport; spoken media shows them (disabled) with the tools.
    const shuffleControl = <Control onClick={toggleShuffle} disabled={!shuffle.enabled} pressed={isShuffle}
        label={t("Shuffle")} title={translate(locale, shuffle.title)}><Shuffle size={20} aria-hidden="true" /></Control>;
    const repeatControl = <Control onClick={toggleRepeat} disabled={!canSkip} pressed={repeatMode !== "off"}
        label={t(repeatMode === "one" ? "Repeat one" : repeatMode === "all" ? "Repeat all" : "Repeat off")}
        title={t(repeatMode === "one" ? "repeat one" : repeatMode === "all" ? "repeat all" : "repeat off")}>
        {repeatMode === "one" ? <Repeat1 size={20} aria-hidden="true" /> : <Repeat size={20} aria-hidden="true" />}
    </Control>;
    const chip = (id: SheetTab, text: string, icon: ReactNode, active: boolean, name = text) => (
        <button type="button" className={styles.chip} data-active={active || undefined} data-chip={id}
            aria-expanded={activeSheet === id} aria-haspopup="dialog" aria-label={name}
            onClick={(event) => openSheet(id, event.currentTarget)}>
            {icon}<span>{text}</span>
        </button>
    );

    return (
        <div ref={surface} className={styles.overlay} role="dialog" aria-modal="true"
            aria-label={t("Now Playing")} tabIndex={-1} data-overlay-player data-layout={wide ? "wide" : "compact"}>
            <NowPlayingGlow at={wide ? "28% 42%" : "50% 28%"} />
            <div className={styles.topbar} inert={!!activeSheet}>
                <button ref={closeButton} type="button" className={styles.control}
                    onClick={returnToPreviousMode} aria-label={t("close")} title={t("close")}>
                    <ChevronDown size={24} aria-hidden="true" />
                </button>
                <div className={styles.context}><span>{typeLabel}</span><strong>{status}</strong></div>
                <div className={styles.topActions}>
                    {wide && <CastButton className={styles.control} placement="below" />}
                    <Link href="/queue" prefetch={false} onClick={returnToPreviousMode}
                        className={styles.control} aria-label={t("Queue")} title={t("Queue")}>
                        <ListMusic size={22} aria-hidden="true" />
                    </Link>
                </div>
            </div>
            <div className={styles.body}>
                <div className={styles.scroll} inert={!!activeSheet}>
                    <div className={styles.layout}>
                        {showInlineLyrics ? (
                            <div className={styles.lyrics} data-inline-lyrics><LyricsView variant="compact" /></div>
                        ) : (
                            <div className={styles.artwork} {...swipe} data-overlay-artwork>
                                <div className={styles.fallback} aria-hidden="true"><Music2 size={84} /></div>
                                {coverUrl && <CachedImage key={coverUrl} src={coverUrl} alt={title} fill
                                    sizes="(max-width: 759px) min(76vw, 340px), 440px" className={styles.image} priority />}
                            </div>
                        )}
                        <div className={styles.details}>
                            <div className={styles.metadata}>
                                <h1 className={styles.title}>{mediaLink ? (
                                    <Link href={mediaLink} onClick={returnToPreviousMode}>{title}</Link>
                                ) : title}</h1>
                                <p className={styles.subtitle}>{artistLink ? (
                                    <Link href={artistLink} onClick={returnToPreviousMode}>{subtitle}</Link>
                                ) : subtitle}</p>
                                <PlayCountLine trackId={isTrack ? currentTrack?.id : null} className={styles.count} />
                                {audioError && <p className={styles.errorMessage}>{t("Tap retry to reconnect")}</p>}
                            </div>
                            <div className={styles.timeline}>
                                <SeekSlider progress={progress} duration={duration} onSeek={seek} canSeek={canSeek}
                                    hasMedia={hasMedia} downloadProgress={downloadProgress} variant="overlay" showHandle />
                                <div className={styles.times}><span>{formatTime(displayTime)}</span>
                                    <span>{formatMediaDuration(playbackType, duration, displayTime)}</span></div>
                            </div>
                            <div className={styles.transport} role="group" aria-label={t("Playback controls")}>
                                {canSkip && shuffleControl}
                                {!canSkip && <Control label={t("Rewind 30 seconds")} title={t("rewind 30 seconds")}
                                    onClick={() => skipBackward(30)}>
                                    <RotateCcw size={26} aria-hidden="true" /><span className={styles.seconds} aria-hidden="true">30</span>
                                </Control>}
                                <Control onClick={previous} disabled={!canSkip}
                                    label={t(canSkip ? "Previous track" : "skip only for music")} title={t(canSkip ? "previous" : "skip only for music")}>
                                    <SkipBack size={28} aria-hidden="true" />
                                </Control>
                                <Control primary error={!!audioError} label={label} title={hint}
                                    onClick={audioError ? resumeWithGesture : isPlaying ? pause : resumeWithGesture}>
                                    {audioError ? <RefreshCw size={28} aria-hidden="true" />
                                        : isBuffering ? <Loader2 size={28} className={styles.spinner} aria-hidden="true" />
                                        : isPlaying ? <Pause size={28} fill="currentColor" aria-hidden="true" />
                                        : <Play size={28} fill="currentColor" aria-hidden="true" />}
                                </Control>
                                <Control onClick={next} disabled={!canSkip}
                                    label={t(canSkip ? "Next track" : "skip only for music")} title={t(canSkip ? "next" : "skip only for music")}>
                                    <SkipForward size={28} aria-hidden="true" />
                                </Control>
                                {!canSkip && <Control label={t("Forward 30 seconds")} title={t("forward 30 seconds")}
                                    onClick={() => skipForward(30)}>
                                    <RotateCw size={26} aria-hidden="true" /><span className={styles.seconds} aria-hidden="true">30</span>
                                </Control>}
                                {canSkip && repeatControl}
                            </div>
                            <div className={styles.tools}>
                                <div className={styles.timer}><SleepTimer /></div>
                                {playbackType === "audiobook" && <AudiobookSpeedSelect />}
                                {!canSkip && shuffleControl}
                                {!canSkip && repeatControl}
                                <VibeToggleButton unavailable={!canSkip} className={styles.control}
                                    iconClassName="w-5 h-5" idleClassName="text-[var(--text-secondary)]" activeClassName="text-brand" />
                                {isTrack && <LikeButton trackId={currentTrack?.id} className={styles.control}
                                    iconClassName="w-5 h-5" idleClassName="text-[var(--text-secondary)]" activeClassName="text-brand" />}
                                {!wide && <CastButton className={styles.control} />}
                            </div>
                            {!wide && (
                                <div className={cn(styles.chips, !isTrack && styles.chipsSingle)} role="group" aria-label={t("Player panels")}>
                                    {isTrack && chip("queue", t("Queue"), <ListMusic size={18} aria-hidden="true" />, false)}
                                    {isTrack && (
                                        <button type="button" className={styles.chip} data-chip="lyrics" aria-pressed={isLyricsActive}
                                            onClick={handleLyricsToggle} aria-label={t("Toggle lyrics")} title={t("show lyrics")}>
                                            <MicVocal size={18} aria-hidden="true" /><span>{t("Lyrics")}</span>
                                        </button>
                                    )}
                                    {chip("sound", soundName ?? t("Sound"), <SlidersVertical size={18} aria-hidden="true" />,
                                        studio.soundActive, soundName ? `${t("Sound")}: ${soundName}` : t("Sound"))}
                                    {isTrack && chip("dj", t("Auto DJ"), <Blend size={18} aria-hidden="true" />,
                                        studio.autoDjActive, studio.autoDjActive ? `${t("Auto DJ")}: ${t("On")}` : t("Auto DJ"))}
                                </div>
                            )}
                        </div>
                    </div>
                </div>
                {wide && (
                    <aside className={styles.panel} aria-label={t("Player panels")}>
                        <PlayerTabs tabs={tabs} selected={activeTab} onSelect={setTab} label={t("Player panels")}>
                            <PanelContent tab={activeTab} transition={studio.nextTransition} onNavigate={returnToPreviousMode} />
                        </PlayerTabs>
                    </aside>
                )}
                {!wide && activeSheet && (
                    <PanelSheet tab={activeSheet} onClose={() => setSheet(null)} returnFocus={chipReturn}>
                        <PanelContent tab={activeSheet} transition={studio.nextTransition} onNavigate={returnToPreviousMode} />
                    </PanelSheet>
                )}
            </div>
        </div>
    );
}
