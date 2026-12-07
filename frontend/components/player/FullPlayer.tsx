"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import {
    Play, Pause, SkipBack, SkipForward, Volume2, VolumeX, Maximize2,
    Shuffle, Repeat, Repeat1, RotateCcw, RotateCw, Loader2, AudioWaveform,
    RefreshCw, MicVocal, ListMusic, SlidersVertical, Blend, PartyPopper, Square,
} from "lucide-react";
import { useActivePreview } from "@/lib/preview-store";
import { useMediaInfo } from "@/hooks/useMediaInfo";
import { usePlayerControls } from "@/hooks/usePlayerControls";
import { useLyricsToggle } from "@/hooks/useLyricsToggle";
import { PlayCountLine } from "@/features/stats/PlayCountLine";
import { shuffleState } from "@/lib/shuffle";
import { cn } from "@/lib/cn";
import { formatTime, formatMediaDuration } from "@/lib/format";
import { useLanguage } from "@/lib/i18n/language-context";
import { translate } from "@/lib/i18n/translations";
import { KeyboardShortcutsTooltip } from "./KeyboardShortcutsTooltip";
import { SeekSlider } from "./SeekSlider";
import { SleepTimer } from "./SleepTimer";
import { VibeToggleButton } from "./VibeToggleButton";
import { LikeButton } from "@/components/ui/LikeButton";
import { CastButton } from "./CastButton";
import { PlayerCover } from "./PlayerCover";
import { AudiobookSpeedSelect } from "./AudiobookSpeedSelect";
import { SoundQuickControls } from "./PlayerStudioPanels";
import { usePlayerStudio } from "./usePlayerStudio";
import styles from "./PlayerDock.module.css";

/** A presentation-only control. It never owns audio state or handles shortcuts. */
function DockButton({ label, title = label, onClick, disabled, pressed, children, className }: {
    label: string;
    title?: string;
    onClick: () => void;
    disabled?: boolean;
    pressed?: boolean;
    children: ReactNode;
    className?: string;
}) {
    return (
        <button type="button" className={cn(styles.button, className)} onClick={onClick}
            disabled={disabled} aria-label={label} title={title} aria-pressed={pressed}>
            {children}
        </button>
    );
}

/**
 * Sound Lab quick access: a small non-modal popover with the device's sound
 * profile. Shows the active profile (or night mode) on the button itself.
 */
function SoundLabButton({ activeLabel }: { activeLabel: string | null }) {
    const { t } = useLanguage();
    const [open, setOpen] = useState(false);
    const popoverId = useId();
    const anchor = useRef<HTMLDivElement>(null);
    const trigger = useRef<HTMLButtonElement>(null);
    useEffect(() => {
        if (!open) return;
        const onPointerDown = (event: PointerEvent) => {
            if (!anchor.current?.contains(event.target as Node)) setOpen(false);
        };
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key !== "Escape" || event.defaultPrevented) return;
            event.preventDefault();
            setOpen(false);
            trigger.current?.focus();
        };
        document.addEventListener("pointerdown", onPointerDown);
        document.addEventListener("keydown", onKeyDown);
        return () => {
            document.removeEventListener("pointerdown", onPointerDown);
            document.removeEventListener("keydown", onKeyDown);
        };
    }, [open]);
    const label = activeLabel ? `${t("Sound Lab")}: ${activeLabel}` : t("Sound Lab");
    return (
        <div className={styles.anchor} ref={anchor}>
            <button ref={trigger} type="button" className={cn(styles.button, activeLabel && styles.labelled)}
                onClick={() => setOpen(!open)} aria-expanded={open} aria-controls={open ? popoverId : undefined}
                aria-haspopup="dialog" aria-label={label} title={label} data-active={!!activeLabel || undefined}
                data-dock-studio="sound">
                <SlidersVertical size={17} aria-hidden="true" />
                {activeLabel && <span aria-hidden="true">{activeLabel}</span>}
            </button>
            {open && <div id={popoverId} role="dialog" aria-label={t("Sound Lab")} className={styles.popover}>
                <SoundQuickControls onNavigate={() => setOpen(false)} />
            </div>}
        </div>
    );
}

/** The dock's Studio row: Sound Lab, Auto DJ, Party mode, Queue and the cast menu. */
function StudioQuickButtons() {
    const { t } = useLanguage();
    const { soundLabel, autoDjActive, transitionsReady, toggleAutoDj, partyActive } = usePlayerStudio();
    const partyLabel = t(partyActive ? "Party mode is on" : "Party mode");
    return (
        <div className={styles.studioRow} role="group" aria-label="Studio" data-dock-studio-row>
            <SoundLabButton activeLabel={soundLabel ? t(soundLabel) : null} />
            <DockButton onClick={toggleAutoDj} pressed={autoDjActive} disabled={!transitionsReady}
                label={t("Auto DJ")} title={transitionsReady ? t("Auto DJ") : t("Turn on Sound Lab first. Transitions keep working when you switch it to bypass.")}>
                <Blend size={17} aria-hidden="true" />
            </DockButton>
            <Link href="/studio#party" prefetch={false} className={styles.button} aria-label={partyLabel} title={partyLabel}
                data-active={partyActive || undefined} data-dock-studio="party">
                <PartyPopper size={17} aria-hidden="true" />
                {partyActive && <span className={styles.liveDot} aria-hidden="true" />}
            </Link>
            <Link href="/queue" prefetch={false} className={styles.button} aria-label={t("Queue")} title={t("Queue")}>
                <ListMusic size={18} aria-hidden="true" />
            </Link>
            <CastButton className={styles.button} />
        </div>
    );
}

export function FullPlayer() {
    const { t, locale } = useLanguage();
    const {
        currentTrack, playbackType, volume, isMuted, isShuffle, repeatMode, activeOperation,
        queue, currentIndex, isPlaying, isBuffering, canSeek, downloadProgress, audioError,
        duration, displayTime, progress, pause, resumeWithGesture, next, previous,
        setPlayerMode, seek, skipForward, skipBackward, setVolume, toggleMute,
        toggleShuffle, toggleRepeat,
    } = usePlayerControls();
    const { handleLyricsToggle, isLyricsActive } = useLyricsToggle({ inline: false });
    const media = useMediaInfo(100);
    // A song preview plays outside the main player, which it pauses; show the preview, not the paused track.
    const preview = useActivePreview();
    const { hasMedia } = media;
    const title = preview ? (preview.title ?? t("Preview")) : media.title;
    const subtitle = preview ? (preview.artist ?? "") : media.subtitle;
    const coverUrl = preview ? null : media.coverUrl;
    const artistLink = preview ? null : media.artistLink;
    const mediaLink = preview ? null : media.mediaLink;
    const shuffle = shuffleState(hasMedia, playbackType, activeOperation.type);
    const currentId = queue[currentIndex]?.id;
    const match = activeOperation.type === "vibe" && currentId ? activeOperation.matches[currentId] : undefined;
    const vibeMatchScore = match === undefined ? null : Math.round(match * 100);
    const repeatLabel = t(repeatMode === "off" ? "Repeat off" : repeatMode === "all" ? "Repeat all" : "Repeat one");
    const repeatHint = t(repeatMode === "off" ? "repeat: off" : repeatMode === "all" ? "repeat: all (loop queue)" : "repeat: one (loop this track)");
    const playLabel = t(audioError ? "Retry playback" : isBuffering ? "Buffering..." : isPlaying ? "Pause" : "Play");
    const playHint = t(audioError ? "retry playback" : isBuffering ? "buffering..." : isPlaying ? "pause" : "play");
    const status = preview ? t(preview.playing ? "Preview playing" : "Loading preview")
        : !hasMedia ? t("Choose something to listen to")
        : audioError ? t("Retry playback") : isBuffering ? t("Buffering...")
        : isPlaying ? t("Now Playing") : t("Paused");
    const volumePercent = Math.round(volume * 100);

    return (
        <section className={styles.shell} aria-label={t("Now Playing")} data-player-dock>
            <div className={styles.dock}>
                <div className={styles.media}>
                    <PlayerCover href={mediaLink} coverUrl={coverUrl} title={title}
                        isPlaying={isPlaying} className={styles.cover} />
                    <div className={styles.metadata}>
                        <p className={styles.status} data-preview={preview ? "true" : undefined}
                            data-playing={preview ? preview.playing : hasMedia && isPlaying && !audioError && !isBuffering}>
                            <span aria-hidden="true" />{status}
                        </p>
                        {mediaLink ? (
                            <Link href={mediaLink} className={styles.title} title={title}>{title}</Link>
                        ) : <p className={styles.title} title={title}>{title}</p>}
                        {artistLink || mediaLink ? (
                            <Link href={(artistLink || mediaLink)!} className={styles.subtitle} title={subtitle}>{subtitle}</Link>
                        ) : <p className={styles.subtitle} title={subtitle}>{subtitle}</p>}
                        {!preview && <PlayCountLine trackId={playbackType === "track" ? currentTrack?.id : null} className={styles.playCount} />}
                        {vibeMatchScore !== null && <span className={styles.match}>
                            <AudioWaveform size={12} aria-hidden="true" />{vibeMatchScore}% {t("match")}
                        </span>}
                    </div>
                    {!preview && playbackType === "track" && <LikeButton trackId={hasMedia ? currentTrack?.id : null}
                        className={styles.button} iconClassName="w-4 h-4"
                        idleClassName="text-[var(--text-secondary)]" activeClassName="text-brand" />}
                    <SleepTimer />
                </div>

                <div className={styles.transport}>
                    <div className={styles.controls} role="group" aria-label={t("Playback controls")}>
                        <DockButton onClick={toggleShuffle} label={t("Shuffle")} title={translate(locale, shuffle.title)}
                            pressed={isShuffle} disabled={!shuffle.enabled}>
                            <Shuffle size={17} aria-hidden="true" />
                        </DockButton>
                        <DockButton onClick={() => skipBackward(30)} label={t("Rewind 30 seconds")}
                            title={t("rewind 30 seconds")} disabled={!hasMedia}>
                            <RotateCcw size={18} aria-hidden="true" /><span className={styles.skipCount} aria-hidden="true">30</span>
                        </DockButton>
                        <DockButton onClick={previous} label={t("Previous track")} title={t("previous track")}
                            disabled={!hasMedia || playbackType !== "track"}>
                            <SkipBack size={21} aria-hidden="true" />
                        </DockButton>
                        {preview ? (
                            <DockButton onClick={preview.stop} label={t("Stop preview")} title={t("stop preview")}
                                className={styles.play}>
                                <Square size={17} fill="currentColor" aria-hidden="true" />
                            </DockButton>
                        ) : <DockButton onClick={audioError ? resumeWithGesture : isPlaying ? pause : resumeWithGesture} label={playLabel} title={playHint}
                            disabled={!hasMedia} className={cn(styles.play, audioError && styles.error)}>
                            {audioError ? <RefreshCw size={21} aria-hidden="true" />
                                : isBuffering ? <Loader2 size={21} className={styles.spinner} aria-hidden="true" />
                                : isPlaying ? <Pause size={21} fill="currentColor" aria-hidden="true" />
                                : <Play size={21} fill="currentColor" aria-hidden="true" />}
                        </DockButton>}
                        <DockButton onClick={next} label={t("Next track")} title={t("next track")}
                            disabled={!hasMedia || playbackType !== "track"}>
                            <SkipForward size={21} aria-hidden="true" />
                        </DockButton>
                        <DockButton onClick={() => skipForward(30)} label={t("Forward 30 seconds")}
                            title={t("forward 30 seconds")} disabled={!hasMedia}>
                            <RotateCw size={18} aria-hidden="true" /><span className={styles.skipCount} aria-hidden="true">30</span>
                        </DockButton>
                        <DockButton onClick={toggleRepeat} label={repeatLabel} title={repeatHint}
                            disabled={!hasMedia || playbackType !== "track"} pressed={repeatMode !== "off"}>
                            {repeatMode === "one" ? <Repeat1 size={17} aria-hidden="true" /> : <Repeat size={17} aria-hidden="true" />}
                        </DockButton>
                    </div>
                    <div className={styles.timeline}>
                        <span>{formatTime(displayTime)}</span>
                        <SeekSlider progress={progress} duration={duration} onSeek={seek} canSeek={canSeek}
                            hasMedia={hasMedia} downloadProgress={downloadProgress} variant="default" className={styles.seek} />
                        <span>{formatMediaDuration(playbackType, duration, displayTime)}</span>
                    </div>
                </div>

                <div className={styles.tools}>
                    <StudioQuickButtons />
                    <div className={styles.toolRow}>
                        {playbackType === "audiobook" && <AudiobookSpeedSelect compact />}
                        <VibeToggleButton unavailable={!hasMedia || playbackType !== "track"}
                            className={styles.button} iconClassName="w-4 h-4"
                            idleClassName="text-[var(--text-secondary)]" activeClassName="text-brand" />
                        {playbackType === "track" && <DockButton onClick={handleLyricsToggle}
                            disabled={!hasMedia} pressed={isLyricsActive} label={t("Toggle lyrics")} title={t("show lyrics")}>
                            <MicVocal size={17} aria-hidden="true" />
                        </DockButton>}
                        <DockButton onClick={() => setPlayerMode("overlay")} disabled={!hasMedia}
                            label={t("Expand player")} title={t("expand to full screen")}>
                            <Maximize2 size={16} aria-hidden="true" />
                        </DockButton>
                        <span className={styles.divider} aria-hidden="true" />
                        <DockButton onClick={toggleMute} label={t(isMuted || volume === 0 ? "Unmute" : "Mute")}>
                            {isMuted || volume === 0 ? <VolumeX size={17} aria-hidden="true" /> : <Volume2 size={17} aria-hidden="true" />}
                        </DockButton>
                        <input type="range" min="0" max="100" value={volume * 100}
                            onChange={(event) => setVolume(Number(event.target.value) / 100)}
                            aria-label={t("Volume")} aria-valuemin={0} aria-valuemax={100} aria-valuenow={volumePercent}
                            aria-valuetext={`${volumePercent} ${t("percent")}`} className={styles.volume}
                            style={{ background: isMuted ? "var(--border-interactive)" : `linear-gradient(to right, var(--color-brand) ${volume * 100}%, var(--border-interactive) ${volume * 100}%)` }} />
                        <KeyboardShortcutsTooltip />
                    </div>
                </div>
            </div>
        </section>
    );
}
