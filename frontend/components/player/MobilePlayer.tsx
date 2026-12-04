"use client";

import { useState } from "react";
import { ChevronLeft, ChevronUp, Music2, Play, Pause, Loader2, RefreshCw, Square, X } from "lucide-react";
import { useActivePreview } from "@/lib/preview-store";
import { usePlayerControls } from "@/hooks/usePlayerControls";
import { useMediaInfo } from "@/hooks/useMediaInfo";
import { useLanguage } from "@/lib/i18n/language-context";
import { PlayCountLine } from "@/features/stats/PlayCountLine";
import { CachedImage } from "@/components/ui/CachedImage";
import { VibeToggleButton } from "./VibeToggleButton";
import { AudiobookSpeedSelect } from "./AudiobookSpeedSelect";
import { usePlayerSwipe } from "./hooks/usePlayerSwipe";
import { boundedProgress } from "./playerPresentation";
import styles from "./MobilePlayer.module.css";

/** Mobile-only surface; the existing provider still owns the audio and media session. */
export function MobilePlayer() {
    const { t } = useLanguage();
    const {
        currentTrack, currentAudiobook, currentPodcast, playbackType,
        isPlaying, isBuffering, audioError, progress, pause, resumeWithGesture, setPlayerMode,
    } = usePlayerControls();
    const media = useMediaInfo(100);
    // A song preview pauses the main player; show the preview, not the paused track.
    const preview = useActivePreview();
    const { hasMedia } = media;
    const title = preview ? (preview.title ?? t("Preview")) : media.title;
    const previewStatus = preview ? t(preview.playing ? "Preview playing" : "Loading preview") : "";
    const subtitle = preview ? (preview.artist ? `${previewStatus} · ${preview.artist}` : previewStatus) : media.subtitle;
    const coverUrl = preview ? null : media.coverUrl;
    const id = playbackType === "track" ? currentTrack?.id
        : playbackType === "audiobook" ? currentAudiobook?.id : currentPodcast?.id;
    const mediaKey = `${playbackType}:${id ?? ""}`;
    const [presentation, setPresentation] = useState({ key: mediaKey, mode: "open" });
    const [showTools, setShowTools] = useState(false);
    if (presentation.key !== mediaKey || (presentation.mode === "dismissed" && isPlaying)) {
        setPresentation({ key: mediaKey, mode: "open" });
        if (showTools) setShowTools(false);
    }
    const changeMode = (mode: string) => { setPresentation({ key: mediaKey, mode }); setShowTools(false); };
    const swipe = usePlayerSwipe({
        enabled: hasMedia && presentation.mode === "open", threshold: 80, resetKey: mediaKey,
        onSwipe: (direction) => {
            if (direction === 1) changeMode("minimized");
            else if (isPlaying) setPlayerMode("overlay");
            else changeMode("dismissed");
        },
    });
    if (!hasMedia || presentation.mode === "dismissed") return null;
    const label = audioError ? t("Retry playback") : isBuffering ? t("Buffering...") : t(isPlaying ? "Pause" : "Play");
    const artwork = <>
        <Music2 size={22} aria-hidden="true" className={styles.fallback} />
        {coverUrl && <CachedImage src={coverUrl} alt="" fill sizes="48px" className={styles.image} />}
    </>;

    if (presentation.mode === "minimized") return (
        <button type="button" className={styles.tab} onClick={() => changeMode("open")}
            aria-label={t("Show player")} title={t("show player")}>
            <ChevronLeft size={18} aria-hidden="true" />
            <span className={styles.cover}>{artwork}</span>
        </button>
    );

    return (
        <section className={styles.shell} aria-label={t("Now Playing")} data-mobile-player>
            <div className={styles.card} {...swipe}>
                {showTools && <div className={styles.menu} data-player-command>
                    {playbackType === "audiobook" && <AudiobookSpeedSelect compact />}
                    <button type="button" onClick={() => changeMode("minimized")}>
                        <ChevronLeft size={16} aria-hidden="true" />{t("Minimize player")}
                    </button>
                    {!isPlaying && <button type="button" onClick={() => changeMode("dismissed")}>
                        <X size={16} aria-hidden="true" />{t("Dismiss player")}
                    </button>}
                </div>}
                <div className={styles.row}>
                    <button type="button" className={styles.cover} onClick={() => setPlayerMode("overlay")}
                        aria-label={t("Expand player")} title={t("expand to full screen")}>{artwork}</button>
                    <div className={styles.metadata}>
                        <button type="button" className={styles.details} onClick={() => setPlayerMode("overlay")}
                            aria-label={`${t("Expand player")}: ${title}`}>
                            <span className={styles.title} title={title}>{title}</span>
                            <span className={styles.subtitle} title={subtitle} data-error={!!audioError || undefined}>
                                {audioError ? t("Tap retry to reconnect") : subtitle}
                            </span>
                        </button>
                        {!preview && <PlayCountLine trackId={playbackType === "track" ? currentTrack?.id : null} className={styles.count} />}
                    </div>
                    <div className={styles.controls} data-player-command role="group" aria-label={t("Playback controls")}>
                        <VibeToggleButton unavailable={playbackType !== "track"} hideWhenUnavailable
                            className={`${styles.button} ${styles.vibe}`} iconClassName="w-5 h-5"
                            idleClassName="text-[var(--text-secondary)]" activeClassName="text-brand" />
                        {preview ? (
                            <button type="button" className={`${styles.button} ${styles.play}`} onClick={preview.stop}
                                aria-label={t("Stop preview")} title={t("stop preview")}>
                                <Square size={16} fill="currentColor" aria-hidden="true" />
                            </button>
                        ) : <button type="button" className={`${styles.button} ${styles.play}`} data-error={!!audioError}
                            onClick={audioError ? resumeWithGesture : isPlaying ? pause : resumeWithGesture}
                            aria-label={label} title={t(audioError ? "retry playback" : isBuffering ? "buffering..." : isPlaying ? "pause" : "play")}>
                            {audioError ? <RefreshCw size={20} aria-hidden="true" />
                                : isBuffering ? <Loader2 size={20} className={styles.spinner} aria-hidden="true" />
                                : isPlaying ? <Pause size={20} fill="currentColor" aria-hidden="true" />
                                : <Play size={20} fill="currentColor" aria-hidden="true" />}
                        </button>}
                        <button type="button" className={`${styles.button} ${styles.options}`} onClick={() => setShowTools(!showTools)}
                            aria-expanded={showTools} aria-label={t("Player options")} title={t("Player options")}>
                            <ChevronUp size={18} aria-hidden="true" />
                        </button>
                    </div>
                </div>
                <div className={styles.progress} aria-hidden="true">
                    <span style={{ width: `${boundedProgress(progress)}%` }} />
                </div>
            </div>
        </section>
    );
}
