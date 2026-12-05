import { useEffect, useCallback, useRef } from "react";
import { useAudioState } from "@/lib/audio-state-context";
import { useAudioPlayback } from "@/lib/audio-playback-context";
import { useAudioControls } from "@/lib/audio-controls-context";
import { useAudioController } from "@/lib/audio-controller-context";
import { api } from "@/lib/api";
import { useAudiobookSpeed } from "@/lib/audiobook-speed";
import { controlSpeaker } from "@/lib/server-cast";
import type { AudioController } from "@/lib/audio-controller";
import type { EngineSnapshot } from "@/lib/audio-engine-policy";

const ARTWORK_SIZES = [96, 128, 192, 256, 384, 512];

function artworkFrom(coverUrl: string | undefined, fallback: MediaImage[]): MediaImage[] {
    return coverUrl
        ? ARTWORK_SIZES.map((s) => ({ src: coverUrl, sizes: `${s}x${s}`, type: "image/jpeg" }))
        : fallback;
}

/** Pushes the controller's position to the lock screen; false when nothing was set. */
function pushControllerPosition(controller: AudioController): boolean {
    if (!("setPositionState" in navigator.mediaSession)) return false;
    const duration = controller.getDuration();
    if (duration <= 0) return false;
    try {
        navigator.mediaSession.setPositionState({
            duration,
            playbackRate: 1,
            position: Math.min(controller.getCurrentTime(), duration),
        });
        return true;
    } catch {
        // Position state not supported
        return false;
    }
}

export function useMediaSession() {
    const controller = useAudioController();
    const {
        currentTrack,
        currentAudiobook,
        currentPodcast,
        playbackType,
    } = useAudioState();
    // The playhead is read on demand: the lock screen extrapolates the position
    // itself from the last position state, so it is pushed only on play/pause,
    // seek, track, duration and rate changes, never per time tick.
    const { getCurrentTime, duration: engineDuration } = useAudioPlayback();
    const { speed: audiobookSpeed } = useAudiobookSpeed();
    const { next, previous, seek, pause } = useAudioControls();

    const metadataDuration = currentTrack?.duration || currentAudiobook?.duration || currentPodcast?.duration || 0;
    // Multi-file audiobooks report the file's duration from the engine; the
    // book's duration is the one the offset-adjusted playhead runs against.
    const positionDuration = playbackType === "audiobook"
        ? (currentAudiobook?.duration || engineDuration || 0)
        : (metadataDuration || engineDuration || 0);
    const playbackRate = playbackType === "audiobook" ? audiobookSpeed : 1;
    const positionRef = useRef({ duration: positionDuration, rate: playbackRate });
    useEffect(() => {
        positionRef.current = { duration: positionDuration, rate: playbackRate };
    }, [positionDuration, playbackRate]);

    /** Pushes the offset-adjusted playhead to the lock screen; false when nothing was set. */
    const pushPosition = useCallback((): boolean => {
        if (typeof navigator === "undefined" || !("mediaSession" in navigator)) return false;
        if (!("setPositionState" in navigator.mediaSession)) return false;
        const { duration, rate } = positionRef.current;
        if (!duration || duration <= 0) return false;
        try {
            navigator.mediaSession.setPositionState({
                duration,
                playbackRate: rate > 0 ? rate : 1,
                position: Math.max(0, Math.min(getCurrentTime(), duration)),
            });
            return true;
        } catch {
            // the lock screen keeps the last position it was given
            return false;
        }
    }, [getCurrentTime]);
    const pushPositionRef = useRef(pushPosition);
    useEffect(() => { pushPositionRef.current = pushPosition; }, [pushPosition]);

    const getCurrentTimeRef = useRef(getCurrentTime);
    useEffect(() => { getCurrentTimeRef.current = getCurrentTime; }, [getCurrentTime]);
    const playbackTypeRef = useRef(playbackType);
    const nextRef = useRef(next);
    const previousRef = useRef(previous);
    const seekRef = useRef(seek);
    const pauseRef = useRef(pause);

    useEffect(() => { playbackTypeRef.current = playbackType; }, [playbackType]);
    useEffect(() => { nextRef.current = next; }, [next]);
    useEffect(() => { previousRef.current = previous; }, [previous]);
    useEffect(() => { seekRef.current = seek; }, [seek]);
    useEffect(() => { pauseRef.current = pause; }, [pause]);

    // Sync playbackState from snapshot (single source of truth).
    useEffect(() => {
        if (!("mediaSession" in navigator)) return;
        if (!controller) return;

         
        let wasPlaying: boolean | null = null;
        const unsubscribe = controller.subscribe((snap: EngineSnapshot) => {
            const { status } = snap;
            // Play and pause both re-anchor the lock screen's extrapolation.
            const playingNow = status === "playing";
            if (playingNow || status === "paused") {
                if (wasPlaying !== playingNow) pushPositionRef.current();
                wasPlaying = playingNow;
            }
            if (status === "playing") {
                navigator.mediaSession.playbackState = "playing";
            } else if (status === "buffering" || status === "recovering") {
                // Brief self-healing transient -- keep the lock screen "playing" to
                // avoid flicker; it corrects to "paused" if the ladder resolves to
                // error/blocked/paused.
                navigator.mediaSession.playbackState = "playing";
            } else if (
                status === "paused" ||
                status === "blocked" ||
                status === "error" ||
                status === "idle" ||
                status === "loading"
            ) {
                navigator.mediaSession.playbackState = "paused";
            }
        });

        // ended still emitted as an event; map to paused for MediaSession.
        const onEnded = () => { navigator.mediaSession.playbackState = "paused"; };
        const onError = () => { navigator.mediaSession.playbackState = "paused"; };
        const onSeeked = () => {
            if (!pushPositionRef.current()) pushControllerPosition(controller);
        };
        controller.on("ended", onEnded);
        controller.on("error", onError);
        controller.on("seeked", onSeeked);

        return () => {
            if (typeof unsubscribe === "function") unsubscribe();
            controller.off("ended", onEnded);
            controller.off("error", onError);
            controller.off("seeked", onSeeked);
        };
    }, [controller]);

    useEffect(() => {
        if (!("mediaSession" in navigator)) return;
        if (!controller) return;

        navigator.mediaSession.setActionHandler("play", () => {
            // Eagerly push position state before iOS defers JS execution
            pushControllerPosition(controller);

            // While casting, Play goes to the speaker (as Pause does), never to this browser.
            if (controlSpeaker("play")) return;
            // play() handles retry-from-error/blocked internally; no catch needed.
            controller.play();
        });

        navigator.mediaSession.setActionHandler("pause", () => {
            // Route through context pause so lock-screen pauses count as user pauses.
            pauseRef.current();
        });

        navigator.mediaSession.setActionHandler("previoustrack", () => {
            if (playbackTypeRef.current === "track") {
                previousRef.current();
            } else {
                seekRef.current(Math.max(getCurrentTimeRef.current() - 30, 0));
            }
        });

        navigator.mediaSession.setActionHandler("nexttrack", () => {
            if (playbackTypeRef.current === "track") {
                nextRef.current();
            } else {
                seekRef.current(getCurrentTimeRef.current() + 30);
            }
        });

        try {
            navigator.mediaSession.setActionHandler("seekbackward", (details) => {
                const skip = details.seekOffset || 10;
                seekRef.current(Math.max(getCurrentTimeRef.current() - skip, 0));
            });

            navigator.mediaSession.setActionHandler("seekforward", (details) => {
                const skip = details.seekOffset || 10;
                seekRef.current(getCurrentTimeRef.current() + skip);
            });

            navigator.mediaSession.setActionHandler("seekto", (details) => {
                if (details.seekTime !== undefined) {
                    seekRef.current(details.seekTime);
                }
            });
        } catch {
            // Seek actions not supported
        }

        return () => {
            const actions: MediaSessionAction[] = [
                "play", "pause", "previoustrack", "nexttrack",
                "seekbackward", "seekforward", "seekto",
            ];
            actions.forEach((action) => {
                try { navigator.mediaSession.setActionHandler(action, null); } catch {}
            });
        };
    }, [controller]);

    const getAbsoluteUrl = useCallback((url: string): string => {
        if (!url) return "";
        if (url.startsWith("http://") || url.startsWith("https://")) return url;
        if (typeof window !== "undefined") return `${window.location.origin}${url}`;
        return url;
    }, []);

    useEffect(() => {
        if (!("mediaSession" in navigator)) return;

        if (!currentTrack && !currentAudiobook && !currentPodcast) {
            navigator.mediaSession.metadata = null;
            navigator.mediaSession.playbackState = "none";
            return;
        }

        const fallbackArtwork = [
            { src: getAbsoluteUrl("/assets/icons/icon-512.webp"), sizes: "512x512", type: "image/webp" },
        ];

        if (playbackType === "track" && currentTrack) {
            const coverUrl = currentTrack.album?.coverArt
                ? getAbsoluteUrl(api.getCoverArtUrl(currentTrack.album.coverArt, 512))
                : undefined;
            navigator.mediaSession.metadata = new MediaMetadata({
                title: currentTrack.title,
                artist: currentTrack.artist?.name || "Unknown Artist",
                album: currentTrack.album?.title || "Unknown Album",
                artwork: artworkFrom(coverUrl, fallbackArtwork),
            });
        } else if (playbackType === "audiobook" && currentAudiobook) {
            const coverUrl = currentAudiobook.coverUrl
                ? getAbsoluteUrl(api.getCoverArtUrl(currentAudiobook.coverUrl, 512))
                : undefined;
            navigator.mediaSession.metadata = new MediaMetadata({
                title: currentAudiobook.title,
                artist: currentAudiobook.author,
                album: currentAudiobook.narrator ? `Narrated by ${currentAudiobook.narrator}` : "Audiobook",
                artwork: artworkFrom(coverUrl, fallbackArtwork),
            });
        } else if (playbackType === "podcast" && currentPodcast) {
            const coverUrl = currentPodcast.coverUrl
                ? getAbsoluteUrl(api.getCoverArtUrl(currentPodcast.coverUrl, 512))
                : undefined;
            navigator.mediaSession.metadata = new MediaMetadata({
                title: currentPodcast.title,
                artist: currentPodcast.podcastTitle,
                album: "Podcast",
                artwork: artworkFrom(coverUrl, fallbackArtwork),
            });
        } else {
            navigator.mediaSession.metadata = null;
        }
    }, [currentTrack, currentAudiobook, currentPodcast, playbackType, getAbsoluteUrl]);

    // Position state for lock screen scrubbing: on track, duration and rate
    // changes. Play/pause and seeks push from the controller listeners above.
    const positionKey = `${playbackType}:${currentTrack?.id ?? currentAudiobook?.id ?? currentPodcast?.id ?? ""}`;
    useEffect(() => {
        pushPosition();
    }, [positionKey, positionDuration, playbackRate, pushPosition]);
}
