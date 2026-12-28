"use client";

import {
    createContext,
    useContext,
    useCallback,
    useRef,
    useEffect,
    useLayoutEffect,
    useState,
    ReactNode,
    useMemo,
} from "react";
import {
    useAudioState,
    Track,
    Audiobook,
    Podcast,
    PlayerMode,
    VibeOperation,
} from "./audio-state-context";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { useAudioPlayback } from "./audio-playback-context";
import { api, getApiBaseUrl } from "@/lib/api";
import { useAudioController } from "./audio-controller-context";
import { readAudiobookSpeed, useAudiobookSpeed } from "./audiobook-speed";
import { dispatchQueryEvent } from "@/lib/query-events";
import { resumeTime } from "./audio-engine-policy";
import { notify } from "@/lib/notify";
import { controlSpeaker, playOnSpeaker, syncSpeakerQueue, useServerCast } from "@/lib/server-cast";
import { playOrder } from "@/features/queue/queuePresentation";
import { BookSession, BookSessionUnavailableError } from "@/lib/book-session";
import { insertTrack, removeTrack } from "@/lib/queue-edit";
import { shuffleArray } from "@/lib/shuffle";
import { planFlowAppend, sameFlowQueue, type FlowSnapshot } from "@/lib/flow-queue-policy";

/** The track ids the active vibe operation holds, under whichever field its kind uses. */
function operationTrackIds(operation: VibeOperation): string[] {
    return 'trackIds' in operation ? operation.trackIds
        : 'pathTrackIds' in operation ? operation.pathTrackIds
        : 'resultTrackIds' in operation ? operation.resultTrackIds
        : [];
}

interface AudioControlsContextType {
    // Track methods
    playTrack: (track: Track) => void;
    playTracks: (tracks: Track[], startIndex?: number, options?: { seekTo?: number }) => void;

    // Audiobook methods
    playAudiobook: (audiobook: Audiobook) => void;
    playAudiobookAt: (audiobook: Audiobook, bookTime: number) => void;

    // Podcast methods
    playPodcast: (podcast: Podcast) => void;
    nextPodcastEpisode: () => void;

    // Playback controls
    pause: () => void;
    resume: () => void;
    resumeWithGesture: () => void;
    next: () => void;
    previous: () => void;

    // Queue controls
    addToQueue: (track: Track) => void;
    removeFromQueue: (index: number) => void;
    clearQueue: () => void;
    setUpcoming: (tracks: Track[], preserveOrder?: boolean) => void;
    appendFlowTracks: (
        expected: { sessionId: string; ownerId: string; queueIds: string[] },
        tracks: Track[],
    ) => boolean;

    // Playback modes
    toggleShuffle: () => void;
    toggleRepeat: () => void;

    // Time controls
    updateCurrentTime: (time: number) => void;
    seek: (time: number) => void;
    skipForward: (seconds?: number) => void;
    skipBackward: (seconds?: number) => void;

    // Player mode controls
    setPlayerMode: (mode: PlayerMode) => void;
    returnToPreviousMode: () => void;

    // Volume controls
    setVolume: (volume: number) => void;
    toggleMute: () => void;

    // Vibe mode controls
    startVibeMode: () => Promise<{ success: boolean; trackCount: number }>;
    stopVibeMode: () => void;
    replaceOperation: (
        newOp: VibeOperation,
        queue: Track[],
        startIndex?: number,
    ) => Promise<boolean>;
}

const AudioControlsContext = createContext<
    AudioControlsContextType | undefined
>(undefined);

/** The track that plays after the current one (shuffle and repeat aware), or null. */
export function getNextTrackInfo(
    queue: Track[],
    currentIndex: number,
    isShuffle: boolean,
    shuffleIndices: number[],
    repeatMode: "off" | "one" | "all"
): (Track & { index: number }) | null {
    if (queue.length === 0) return null;

    let nextIndex: number;
    // A shuffle order that does not hold the current item (not built yet after
    // a reload or a sync) plays in queue order until the controls rebuild it.
    const currentShufflePos = isShuffle ? shuffleIndices.indexOf(currentIndex) : -1;
    if (currentShufflePos >= 0) {
        if (currentShufflePos < shuffleIndices.length - 1) {
            nextIndex = shuffleIndices[currentShufflePos + 1];
        } else if (repeatMode === "all") {
            nextIndex = shuffleIndices[0];
        } else {
            return null;
        }
    } else {
        if (currentIndex < queue.length - 1) {
            nextIndex = currentIndex + 1;
        } else if (repeatMode === "all") {
            nextIndex = 0;
        } else {
            return null;
        }
    }

    return queue[nextIndex] ? { ...queue[nextIndex], index: nextIndex } : null;
}

/** Whether `order` is a full shuffle order for a queue of `length` items. */
export function isShuffleOrder(order: readonly number[], length: number): boolean {
    if (order.length !== length) return false;
    const seen = new Uint8Array(length);
    for (const i of order) {
        if (!Number.isInteger(i) || i < 0 || i >= length || seen[i]) return false;
        seen[i] = 1;
    }
    return true;
}

const OPERATION_NAMES: Record<string, string> = {
    flow: "Flow",
    vibe: "Vibe",
    drift: "Drift",
    blend: "Blend",
    similar: "Similar",
};

function operationName(type: string | undefined): string {
    return (type && OPERATION_NAMES[type]) || "the current mix";
}

export function AudioControlsProvider({ children }: { children: ReactNode }) {
    const state = useAudioState();
    // Only the stable setters and readers of the playback context are used, so
    // the controls value does not change when isPlaying, duration or the time do.
    const {
        getCurrentTime,
        setCurrentTime: setPlaybackTime,
        setDuration: setPlaybackDuration,
        duration: playbackDuration,
    } = useAudioPlayback();
    const playbackDurationRef = useRef(playbackDuration);
    useEffect(() => { playbackDurationRef.current = playbackDuration; }, [playbackDuration]);

    const controller = useAudioController();
    const { speed: audiobookSpeed } = useAudiobookSpeed();
    const controllerRef = useRef(controller);
    useEffect(() => { controllerRef.current = controller; }, [controller]);

    const currentIndexRef = useRef(state.currentIndex);
    const upNextInsertRef = useRef<number>(0);
    const shuffleInsertPosRef = useRef<number>(0);
    const lastCursorTrackIndexRef = useRef<number | null>(null);
    const lastCursorIsShuffleRef = useRef<boolean | null>(null);

    // Skip button debouncing: accumulate rapid clicks into a single seek
    const skipAccumulatorRef = useRef<number>(0);
    const skipBaseTimeRef = useRef<number>(0);
    const skipDebounceRef = useRef<NodeJS.Timeout | null>(null);
    // Stable ref for setCurrentTime used by next/previous and the skip debounce
    const setCurrentTimeRef = useRef(setPlaybackTime);

    // Refs for ended/canplay/error handlers
    const playbackTypeRef = useRef(state.playbackType);
    const currentTrackRef = useRef(state.currentTrack);
    const currentAudiobookRef = useRef(state.currentAudiobook);
    const currentPodcastRef = useRef(state.currentPodcast);
    const repeatModeRef = useRef(state.repeatMode);
    const queueRef = useRef(state.queue);
    const isShuffleRef = useRef(state.isShuffle);
    const shuffleIndicesRef = useRef(state.shuffleIndices);
    const consecutiveErrorCountRef = useRef(0);
    const justFinishedRef = useRef(false);
    const lastManualAdvanceAtRef = useRef(0);
    const lastSaveTimeRef = useRef(0);
    const errorClassifyingRef = useRef(false);
    const prewarmFiredForRef = useRef<string | null>(null);
    const pendingGaplessNextRef = useRef<(Track & { index: number }) | null>(null);

    // Session ref: always consulted by seek, handleEnded, and progress saves.
    const bookSessionRef = useRef<BookSession | null>(null);
    // Bumped by every play action, so an async start (opening a book session)
    // that resolves after a newer choice does not replace it.
    const playRequestRef = useRef(0);
    // Saves the audiobook/podcast position before other media replaces it; set below.
    const saveOutgoingRef = useRef<() => void>(() => undefined);

    // Clear the session when the active book changes or playback leaves audiobook mode.
    const prevBookIdRef = useRef<string | null>(null);
    useEffect(() => {
        const currentId = state.playbackType === "audiobook" ? state.currentAudiobook?.id ?? null : null;
        if (currentId !== prevBookIdRef.current) {
            // A session for another book (one synced from another device, say)
            // must never map this book's times to that book's files.
            if (currentId === null || bookSessionRef.current?.bookId !== currentId) {
                bookSessionRef.current = null;
            }
            prevBookIdRef.current = currentId;
        }
    }, [state.playbackType, state.currentAudiobook?.id]);

    // Keep a stable "Up Next" insertion cursor like Spotify:
    // - When the current track changes, reset to "right after current"
    // - Each addToQueue inserts at the cursor and advances it
    useEffect(() => {
        if (state.playbackType !== "track") {
            upNextInsertRef.current = 0;
            shuffleInsertPosRef.current = 0;
            lastCursorTrackIndexRef.current = null;
            lastCursorIsShuffleRef.current = null;
            return;
        }
        const prevIdx = lastCursorTrackIndexRef.current;
        const prevShuffle = lastCursorIsShuffleRef.current;
        const trackChanged = prevIdx !== state.currentIndex;
        const shuffleToggled = prevShuffle !== state.isShuffle;

        // Up-next cursor should never move backwards unless track changes / shuffle toggles
        const baseUpNext = state.currentIndex + 1;
        upNextInsertRef.current =
            trackChanged || shuffleToggled
                ? baseUpNext
                : Math.max(upNextInsertRef.current, baseUpNext);

        if (state.isShuffle) {
            const currentShufflePos = state.shuffleIndices.indexOf(
                state.currentIndex
            );
            const baseShufflePos =
                currentShufflePos >= 0 ? currentShufflePos + 1 : 0;
            // Do NOT reset to base on every shuffleIndices update; only move forward.
            shuffleInsertPosRef.current =
                trackChanged || shuffleToggled
                    ? baseShufflePos
                    : Math.max(shuffleInsertPosRef.current, baseShufflePos);
        } else {
            shuffleInsertPosRef.current = 0;
        }

        lastCursorTrackIndexRef.current = state.currentIndex;
        lastCursorIsShuffleRef.current = state.isShuffle;
    }, [
        state.currentIndex,
        state.playbackType,
        state.isShuffle,
        state.shuffleIndices,
        state.queue.length,
    ]);

    const generateShuffleIndices = useCallback(
        (length: number, currentIdx: number) => {
            const others = Array.from({ length }, (_, i) => i).filter(
                (i) => i !== currentIdx
            );
            return [currentIdx, ...shuffleArray(others)];
        },
        []
    );

    // Shuffle is restored (localStorage, the server, another device) without
    // its order, and a synced queue invalidates the old one. Rebuild the order
    // from the current item whenever it does not cover the queue.
    useEffect(() => {
        if (!state.isShuffle || state.activeOperation.type !== "idle") return;
        const length = state.queue.length;
        if (length === 0 || isShuffleOrder(state.shuffleIndices, length)) return;
        const current = Math.min(Math.max(0, state.currentIndex), length - 1);
        const order = generateShuffleIndices(length, current);
        shuffleIndicesRef.current = order;
        state.setShuffleIndices(order);
    }, [state, generateShuffleIndices]);

    const playTrack = useCallback(
        (track: Track) => {
            if (state.activeOperation.type !== 'idle') {
                const opTrackIds = operationTrackIds(state.activeOperation);
                if (!opTrackIds.includes(track.id)) {
                    state.setActiveOperation({ type: 'idle' });
                }
            }

            saveOutgoingRef.current();
            playRequestRef.current += 1;
            state.setPlaybackType("track");
            state.setCurrentTrack(track);
            state.setCurrentAudiobook(null);
            state.setCurrentPodcast(null);
            state.setPodcastEpisodeQueue(null);
            state.setQueue([track]);
            state.setCurrentIndex(0);
            setCurrentTimeRef.current(0);
            state.setShuffleIndices([0]);
            state.setRepeatOneCount(0);

            if (playOnSpeaker([track.id], 0, (message) => notify.error(message), state.repeatMode)) {
                controllerRef.current?.pause();
                return;
            }

            const streamUrl = api.getStreamUrl(track.id);
            controllerRef.current?.load(streamUrl, { autoplay: true, expectedDurationS: track.duration });
        },
        [state]
    );

    const playTracks = useCallback(
        (tracks: Track[], startIndex = 0, { skipOperationCheck = false, seekTo }: { skipOperationCheck?: boolean; seekTo?: number } = {}) => {
            if (tracks.length === 0) return;

            if (!skipOperationCheck && state.activeOperation.type !== 'idle') {
                const opTrackIds = operationTrackIds(state.activeOperation);
                if (!opTrackIds.includes(tracks[startIndex]?.id)) {
                    state.setActiveOperation({ type: 'idle' });
                }
            }

            saveOutgoingRef.current();
            playRequestRef.current += 1;
            state.setPlaybackType("track");
            state.setCurrentAudiobook(null);
            state.setCurrentPodcast(null);
            state.setPodcastEpisodeQueue(null);
            state.setQueue(tracks);
            state.setCurrentIndex(startIndex);
            state.setCurrentTrack(tracks[startIndex]);
            setCurrentTimeRef.current(seekTo ?? 0);
            state.setRepeatOneCount(0);
            const shuffled = generateShuffleIndices(tracks.length, startIndex);
            state.setShuffleIndices(shuffled);

            // The speaker gets the songs in the order they play here: the shuffle order while shuffle is on.
            const speakerOrder = playOrder(tracks.length, state.isShuffle, shuffled);
            if (playOnSpeaker(speakerOrder.map((i) => tracks[i].id), Math.max(0, speakerOrder.indexOf(startIndex)), (message) => notify.error(message), state.repeatMode)) {
                controllerRef.current?.pause();
                return;
            }

            const streamUrl = api.getStreamUrl(tracks[startIndex].id);
            controllerRef.current?.setPlaybackRate(1);
            controllerRef.current?.load(streamUrl, { autoplay: true, seekTo, expectedDurationS: tracks[startIndex].duration });
        },
        [state, generateShuffleIndices]
    );

    const startAudiobookSession = useCallback(
        async (audiobook: Audiobook, bookTime: number) => {
            const request = ++playRequestRef.current;
            let session: BookSession;
            try {
                session = await BookSession.open(audiobook);
            } catch (err) {
                if (request !== playRequestRef.current) return;
                if (err instanceof BookSessionUnavailableError || err instanceof Error) {
                    notify.error("Couldn't load audiobook -- Audiobookshelf is unreachable");
                }
                return;
            }
            // The listener chose something else while the book was opening.
            if (request !== playRequestRef.current) return;

            saveOutgoingRef.current();
            bookSessionRef.current = session;
            const { file, fileTime } = session.locate(bookTime);

            state.setPlaybackType("audiobook");
            state.setCurrentTrack(null);
            state.setCurrentPodcast(null);
            state.setPodcastEpisodeQueue(null);
            state.setQueue([]);
            state.setCurrentIndex(0);
            state.setShuffleIndices([]);
            state.setCurrentAudiobook({
                ...audiobook,
                tracks: [...session.files],
                trackIndex: file.index,
                trackOffset: file.startOffset,
            });
            setCurrentTimeRef.current(bookTime);

            controllerRef.current?.setPlaybackRate(readAudiobookSpeed());
            controllerRef.current?.load(
                api.getAudiobookStreamUrl(session.bookId, file.index),
                { autoplay: true, seekTo: fileTime }
            );
        },
        [state]
    );

    const playAudiobook = useCallback(
        (audiobook: Audiobook) => {
            const resumeAt = audiobook.progress?.currentTime ?? 0;
            startAudiobookSession(audiobook, resumeAt).catch(() => notify.error("Couldn't start the audiobook"));
        },
        [startAudiobookSession]
    );

    const playAudiobookAt = useCallback(
        (audiobook: Audiobook, bookTime: number) => {
            startAudiobookSession(audiobook, bookTime).catch(() => notify.error("Couldn't start the audiobook"));
        },
        [startAudiobookSession]
    );

    const playPodcast = useCallback(
        (podcast: Podcast) => {
            saveOutgoingRef.current();
            playRequestRef.current += 1;
            state.setPlaybackType("podcast");
            state.setCurrentPodcast(podcast);
            state.setCurrentTrack(null);
            state.setCurrentAudiobook(null);
            state.setQueue([]);
            state.setCurrentIndex(0);
            state.setShuffleIndices([]);

            const startTime = podcast.progress?.currentTime || 0;
            setCurrentTimeRef.current(startTime);

            const [podcastId, episodeId] = podcast.id.split(":");
            const streamUrl = api.getPodcastEpisodeStreamUrl(podcastId, episodeId);
            controllerRef.current?.setPlaybackRate(1);
            controllerRef.current?.load(streamUrl, { autoplay: true, seekTo: startTime });
        },
        [state]
    );

    const pause = useCallback(() => {
        if (controlSpeaker("pause")) return;
        controllerRef.current?.pause();
    }, []);

    const nextPodcastEpisode = useCallback(() => {
        if (!state.podcastEpisodeQueue || state.podcastEpisodeQueue.length === 0) {
            pause();
            return;
        }

        if (!state.currentPodcast) {
            pause();
            return;
        }

        const [podcastId, currentEpisodeId] = state.currentPodcast.id.split(":");

        const currentIndex = state.podcastEpisodeQueue.findIndex(
            (ep) => ep.id === currentEpisodeId
        );

        if (currentIndex >= 0 && currentIndex < state.podcastEpisodeQueue.length - 1) {
            const nextEpisode = state.podcastEpisodeQueue[currentIndex + 1];
            playPodcast({
                id: `${podcastId}:${nextEpisode.id}`,
                title: nextEpisode.title,
                podcastTitle: state.currentPodcast.podcastTitle,
                coverUrl: state.currentPodcast.coverUrl,
                duration: nextEpisode.duration,
                progress: nextEpisode.progress || null,
            });
        } else {
            pause();
            state.setPodcastEpisodeQueue(null);
        }
    }, [state, playPodcast, pause]);

    const loadRestoredState = useCallback(async (): Promise<boolean> => {
        const ctrl = controllerRef.current;
        if (!ctrl || ctrl.getState().currentSrc) return false;

        if (state.playbackType === "track" && state.currentTrack) {
            // A seek made before the first Play after a reload starts there.
            const at = getCurrentTime();
            ctrl.load(api.getStreamUrl(state.currentTrack.id), {
                expectedDurationS: state.currentTrack.duration,
                ...(at > 0 ? { seekTo: at } : {}),
            });
            return true;
        }
        if (state.playbackType === "audiobook" && state.currentAudiobook) {
            const persisted = state.currentAudiobook;
            const request = playRequestRef.current;
            let session: BookSession;
            try {
                session = await BookSession.open(persisted);
            } catch {
                notify.error("Couldn't load audiobook -- Audiobookshelf is unreachable");
                return false;
            }
            if (request !== playRequestRef.current) return false;
            bookSessionRef.current = session;
            const resumeAt = persisted.progress?.currentTime ?? 0;
            const { file, fileTime } = session.locate(resumeAt);
            // Persisted trackIndex/trackOffset may be stale relative to the
            // saved position (progress synced from elsewhere); re-anchor state
            // to the located file so saves and ended-advance use real offsets.
            state.setCurrentAudiobook((prev) =>
                prev ? {
                    ...prev,
                    tracks: [...session.files],
                    trackIndex: file.index,
                    trackOffset: file.startOffset,
                } : prev
            );
            setPlaybackTime(resumeAt);
            ctrl.load(
                api.getAudiobookStreamUrl(session.bookId, file.index),
                { seekTo: fileTime }
            );
            return true;
        }
        if (state.playbackType === "podcast" && state.currentPodcast) {
            const startTime = state.currentPodcast.progress?.currentTime || 0;
            setPlaybackTime(startTime);
            const [podcastId, episodeId] = state.currentPodcast.id.split(":");
            ctrl.load(
                api.getPodcastEpisodeStreamUrl(podcastId, episodeId),
                { seekTo: startTime }
            );
            return true;
        }
        return false;
    }, [state, setPlaybackTime, getCurrentTime]);

    const resume = useCallback(async () => {
        if (controlSpeaker("play")) return;
        await loadRestoredState();
        controllerRef.current?.play();
    }, [loadRestoredState]);

    const resumeWithGesture = useCallback(async () => {
        if (controlSpeaker("play")) return;
        await loadRestoredState();
        controllerRef.current?.play();
    }, [loadRestoredState]);

    const seek = useCallback(
        (time: number) => {
            const mediaDuration =
                state.playbackType === "podcast"
                    ? state.currentPodcast?.duration || 0
                    : state.playbackType === "audiobook"
                    ? state.currentAudiobook?.duration || 0
                    : state.currentTrack?.duration || 0;
            const isMultiTrack = state.playbackType === "audiobook" && (state.currentAudiobook?.tracks?.length ?? 0) > 1;
            // The loaded element's own duration wins over metadata (RSS durations
            // are often wrong); it reads 0 while a new item is still loading.
            const engineDuration = controllerRef.current?.getDuration() ?? 0;
            const maxDuration = isMultiTrack
                ? mediaDuration
                : engineDuration > 0
                    ? engineDuration
                    : mediaDuration || playbackDurationRef.current || 0;
            const clampedTime =
                maxDuration > 0
                    ? Math.min(Math.max(time, 0), maxDuration)
                    : Math.max(time, 0);

            setCurrentTimeRef.current(clampedTime);

            if (state.playbackType === "audiobook" && state.currentAudiobook) {
                const session = bookSessionRef.current;
                if (session) {
                    const { file, fileTime } = session.locate(clampedTime);
                    const currentTrackIdx = state.currentAudiobook.trackIndex ?? 0;

                    state.setCurrentAudiobook((prev) => prev ? {
                        ...prev,
                        trackIndex: file.index,
                        trackOffset: file.startOffset,
                        progress: {
                            currentTime: clampedTime,
                            progress: prev.duration > 0 ? (clampedTime / prev.duration) * 100 : 0,
                            isFinished: false,
                            lastPlayedAt: new Date(),
                        },
                    } : prev);

                    if (file.index !== currentTrackIdx) {
                        const wasPlaying = controllerRef.current?.isPlaying() ?? false;
                        controllerRef.current?.load(
                            api.getAudiobookStreamUrl(state.currentAudiobook.id, file.index),
                            { autoplay: wasPlaying, seekTo: fileTime }
                        );
                    } else {
                        controllerRef.current?.seek(fileTime);
                    }
                } else {
                    // Degraded: no session (open failed or not yet restored).
                    // Plain element seek within the current file; never touch trackIndex.
                    // The saved position moves too, so a first Play after a reload
                    // starts where the listener seeked to.
                    state.setCurrentAudiobook((prev) => prev ? {
                        ...prev,
                        progress: {
                            currentTime: clampedTime,
                            progress: prev.duration > 0 ? (clampedTime / prev.duration) * 100 : 0,
                            isFinished: false,
                            lastPlayedAt: new Date(),
                        },
                    } : prev);
                    const trackOffset = state.currentAudiobook.trackOffset ?? 0;
                    controllerRef.current?.seek(clampedTime - trackOffset);
                }
            } else if (
                state.playbackType === "podcast" &&
                state.currentPodcast
            ) {
                state.setCurrentPodcast((prev) => {
                    if (!prev) return prev;
                    const duration = prev.duration || 0;
                    const progressPercent =
                        duration > 0 ? (clampedTime / duration) * 100 : 0;
                    return {
                        ...prev,
                        progress: {
                            currentTime: clampedTime,
                            progress: progressPercent,
                            isFinished: false,
                            lastPlayedAt: new Date(),
                        },
                    };
                });
                controllerRef.current?.seek(clampedTime);
            } else {
                controllerRef.current?.seek(clampedTime);
            }
        },
        [state]
    );

    const next = useCallback(() => {
        if (state.playbackType === "track" && controlSpeaker("next")) return;
        if (state.queue.length === 0) return;

        state.setRepeatOneCount(0);

        // Next always advances, repeat-one included: repeat-one loops a track
        // at its natural end (handleEnded), it does not swallow a skip.
        const upcoming = getNextTrackInfo(
            state.queue,
            state.currentIndex,
            state.isShuffle,
            state.shuffleIndices,
            state.repeatMode === "all" ? "all" : "off",
        );
        if (!upcoming) {
            controllerRef.current?.pause();
            return;
        }
        const nextIndex = upcoming.index;

        state.setCurrentIndex(nextIndex);
        state.setCurrentTrack(state.queue[nextIndex]);
        setCurrentTimeRef.current(0);
        lastManualAdvanceAtRef.current = Date.now();

        const streamUrl = api.getStreamUrl(state.queue[nextIndex].id);
        controllerRef.current?.load(streamUrl, { autoplay: true, expectedDurationS: state.queue[nextIndex].duration });
    }, [state]);

    const previous = useCallback(() => {
        if (state.playbackType === "track" && controlSpeaker("previous")) return;
        if (state.queue.length === 0) return;

        if (getCurrentTime() > 3) {
            setCurrentTimeRef.current(0);
            seek(0);
            return;
        }

        state.setRepeatOneCount(0);

        let prevIndex: number;
        const currentShufflePos = state.isShuffle
            ? state.shuffleIndices.indexOf(state.currentIndex)
            : -1;
        if (currentShufflePos >= 0) {
            if (currentShufflePos > 0) {
                prevIndex = state.shuffleIndices[currentShufflePos - 1];
            } else {
                setCurrentTimeRef.current(0);
                seek(0);
                return;
            }
        } else {
            if (state.currentIndex > 0) {
                prevIndex = state.currentIndex - 1;
            } else {
                setCurrentTimeRef.current(0);
                seek(0);
                return;
            }
        }

        if (!state.queue[prevIndex]) return;
        state.setCurrentIndex(prevIndex);
        state.setCurrentTrack(state.queue[prevIndex]);
        setCurrentTimeRef.current(0);
        lastManualAdvanceAtRef.current = Date.now();

        const streamUrl = api.getStreamUrl(state.queue[prevIndex].id);
        controllerRef.current?.load(streamUrl, { autoplay: true, expectedDurationS: state.queue[prevIndex].duration });
    }, [state, seek, getCurrentTime]);

    const queueSnapshot = useCallback(
        () => ({
            queue: queueRef.current,
            shuffleIndices: shuffleIndicesRef.current,
            isShuffle: isShuffleRef.current,
            currentIndex: currentIndexRef.current,
        }),
        []
    );

    const addToQueue = useCallback(
        (track: Track) => {
            // This branch replaces the whole queue, so it runs only when the queue
            // is really empty, read from the ref rather than a stale closure.
            // playbackType is not part of the test: adding a track during a
            // podcast starts a track queue below.
            if (queueRef.current.length === 0) {
                saveOutgoingRef.current();
                playRequestRef.current += 1;
                state.setPlaybackType("track");
                state.setQueue([track]);
                state.setCurrentIndex(0);
                state.setCurrentTrack(track);
                state.setCurrentAudiobook(null);
                state.setCurrentPodcast(null);
                setCurrentTimeRef.current(0);
                state.setShuffleIndices([0]);
                queueRef.current = [track];
                currentIndexRef.current = 0;
                shuffleIndicesRef.current = [0];

                // While casting, the first song goes to the speaker, as playTrack does.
                if (playOnSpeaker([track.id], 0, (message) => notify.error(message), state.repeatMode)) {
                    controllerRef.current?.pause();
                    return;
                }

                const streamUrl = api.getStreamUrl(track.id);
                controllerRef.current?.load(streamUrl, { autoplay: true, expectedDurationS: track.duration });
                return;
            }

            const next = insertTrack(
                queueSnapshot(),
                { upNextAt: upNextInsertRef.current, shufflePos: shuffleInsertPosRef.current },
                track,
            );
            queueRef.current = next.queue;
            shuffleIndicesRef.current = next.shuffleIndices;
            upNextInsertRef.current = next.upNextAt;
            shuffleInsertPosRef.current = next.shufflePos;

            state.setQueue(next.queue);
            if (isShuffleRef.current) state.setShuffleIndices(next.shuffleIndices);
        },
        [state, queueSnapshot]
    );

    const removeFromQueue = useCallback(
        (index: number) => {
            const next = removeTrack(
                queueSnapshot(),
                { upNextAt: upNextInsertRef.current, shufflePos: shuffleInsertPosRef.current },
                index,
            );
            queueRef.current = next.queue;
            shuffleIndicesRef.current = next.shuffleIndices;
            currentIndexRef.current = next.currentIndex;
            upNextInsertRef.current = next.upNextAt;
            shuffleInsertPosRef.current = next.shufflePos;

            state.setQueue(next.queue);
            if (isShuffleRef.current) state.setShuffleIndices(next.shuffleIndices);
            state.setCurrentIndex(next.currentIndex);
            if (next.currentTrack !== undefined) state.setCurrentTrack(next.currentTrack);
            if (next.currentTrack === null) controllerRef.current?.pause();
        },
        [state, queueSnapshot]
    );

    const clearQueue = useCallback(() => {
        state.setQueue([]);
        state.setCurrentIndex(0);
        state.setCurrentTrack(null);
        // Unload the song, not only pause it: with the song still loaded, Space or a headset's play
        // key started the cleared song again, with nothing on screen to stop it.
        controllerRef.current?.cleanup();
        state.setShuffleIndices([]);
    }, [state]);

    // Set upcoming tracks without interrupting current playback
    // preserveOrder=true will skip shuffle index generation (used for vibe mode)
    const setUpcoming = useCallback(
        (tracks: Track[], preserveOrder = false) => {
            if (!state.currentTrack || state.playbackType !== "track") {
                if (tracks.length > 0) {
                    saveOutgoingRef.current();
                    playRequestRef.current += 1;
                    state.setQueue(tracks);
                    state.setCurrentIndex(0);
                    state.setCurrentTrack(tracks[0]);
                    state.setPlaybackType("track");
                    setPlaybackTime(0);
                    if (!preserveOrder && state.activeOperation.type === 'idle') {
                        state.setShuffleIndices(
                            generateShuffleIndices(tracks.length, 0)
                        );
                    } else {
                        state.setShuffleIndices([]);
                    }

                    const streamUrl = api.getStreamUrl(tracks[0].id);
                    controllerRef.current?.load(streamUrl, { autoplay: true, expectedDurationS: tracks[0].duration });
                }
                return;
            }

            state.setQueue((prev) => {
                const currentTrack = prev[state.currentIndex];
                if (!currentTrack) return tracks;
                return [currentTrack, ...tracks];
            });

            state.setCurrentIndex(0);

            if (state.isShuffle && !preserveOrder && state.activeOperation.type === 'idle') {
                state.setShuffleIndices(
                    generateShuffleIndices(tracks.length + 1, 0)
                );
            } else {
                state.setShuffleIndices([]);
            }
        },
        [state, setPlaybackTime, generateShuffleIndices]
    );

    /**
     * Append without touching the audio engine. Every network response carries
     * the exact original queue and session identity. A manual queue edit,
     * account change, pause or other operation invalidates the append.
     */
    const appendFlowTracks = useCallback((
        expected: { sessionId: string; ownerId: string; queueIds: string[] },
        tracks: Track[],
    ): boolean => {
        const operation = state.activeOperation;
        if (operation.type !== "flow" || operation.sessionId !== expected.sessionId ||
            operation.ownerId !== expected.ownerId ||
            !sameFlowQueue(queueRef.current, expected.queueIds) ||
            !sameFlowQueue(state.queue, expected.queueIds)) {
            return false;
        }
        const snapshot: FlowSnapshot = {
            operation,
            ownerId: expected.ownerId,
            queue: queueRef.current,
            currentIndex: currentIndexRef.current,
            currentTrackId: currentTrackRef.current?.id ?? null,
            playbackType: playbackTypeRef.current,
            isPlaying: controllerRef.current?.isPlaying() ?? false,
            isShuffle: isShuffleRef.current,
            repeatMode: repeatModeRef.current,
        };
        const next = planFlowAppend(snapshot, tracks);
        if (!next) return false;

        queueRef.current = next.queue;
        currentIndexRef.current = next.currentIndex;
        state.setQueue(next.queue);
        state.setCurrentIndex(next.currentIndex);
        state.setActiveOperation(next.operation);
        return true;
    }, [state]);

    // While casting, the speaker follows this queue: shuffle switched, a song added or removed, repeat
    // changed. The song on the speaker plays on.
    const castingNow = useServerCast()?.active === true;
    useEffect(() => {
        if (state.playbackType !== "track") return;
        const order = playOrder(state.queue.length, state.isShuffle, state.shuffleIndices);
        syncSpeakerQueue(order.map((i) => state.queue[i].id), state.repeatMode);
    }, [castingNow, state.playbackType, state.queue, state.isShuffle, state.shuffleIndices, state.repeatMode]);

    const toggleShuffle = useCallback(() => {
        if (state.activeOperation.type !== 'idle') {
            return;
        }

        state.setIsShuffle((prev) => {
            const newShuffle = !prev;
            if (newShuffle && state.queue.length > 0) {
                state.setShuffleIndices(
                    generateShuffleIndices(
                        state.queue.length,
                        state.currentIndex
                    )
                );
            }
            return newShuffle;
        });
    }, [state, generateShuffleIndices]);

    const toggleRepeat = useCallback(() => {
        state.setRepeatMode((prev) => {
            if (prev === "off") return "all";
            if (prev === "all") return "one";
            return "off";
        });
        state.setRepeatOneCount(0);
    }, [state]);

    const updateCurrentTime = useCallback(
        (time: number) => {
            setPlaybackTime(time);
        },
        [setPlaybackTime]
    );

    /** Skip by `delta` seconds; skips in quick succession add up into one seek. */
    const skipBy = useCallback(
        (delta: number) => {
            if (skipAccumulatorRef.current === 0) {
                skipBaseTimeRef.current = getCurrentTime();
            }
            skipAccumulatorRef.current += delta;
            setCurrentTimeRef.current(Math.max(0, skipBaseTimeRef.current + skipAccumulatorRef.current));
            if (skipDebounceRef.current) {
                clearTimeout(skipDebounceRef.current);
            }
            skipDebounceRef.current = setTimeout(() => {
                skipDebounceRef.current = null;
                const targetTime = skipBaseTimeRef.current + skipAccumulatorRef.current;
                skipAccumulatorRef.current = 0;
                seek(targetTime);
            }, 200);
        },
        [seek, getCurrentTime]
    );
    const skipForward = useCallback((seconds: number = 30) => skipBy(seconds), [skipBy]);
    const skipBackward = useCallback((seconds: number = 30) => skipBy(-seconds), [skipBy]);

    const setPlayerModeWithHistory = useCallback(
        (mode: PlayerMode) => {
            state.setPreviousPlayerMode(state.playerMode);
            state.setPlayerMode(mode);
        },
        [state]
    );

    const returnToPreviousMode = useCallback(() => {
        const targetMode =
            state.playerMode === "overlay" ? "mini" : state.previousPlayerMode;
        const temp = state.playerMode;
        state.setPlayerMode(targetMode);
        state.setPreviousPlayerMode(temp);
    }, [state]);

    const setVolumeControl = useCallback(
        (newVolume: number) => {
            const clampedVolume = Math.max(0, Math.min(1, newVolume));
            state.setVolume(clampedVolume);
            if (clampedVolume > 0) {
                state.setIsMuted(false);
            }
        },
        [state]
    );

    const toggleMute = useCallback(() => {
        state.setIsMuted((prev) => !prev);
    }, [state]);

    type PendingReplacement = {
        currentOpName: string;
        newOpName: string;
        resolve: (confirmed: boolean) => void;
    };
    const [pendingReplacement, setPendingReplacement] = useState<PendingReplacement | null>(null);
    const pendingReplacementRef = useRef<PendingReplacement | null>(null);

    const replaceOperation = useCallback(async (
        newOp: VibeOperation,
        newQueue: Track[],
        startIndex = 0,
    ): Promise<boolean> => {
        const op = state.activeOperation;
        // A vibe queue is an ordered journey: it always plays in order.
        const start = () => {
            state.setActiveOperation(newOp);
            playTracks(newQueue, startIndex, { skipOperationCheck: true });
            state.setIsShuffle(false);
            state.setShuffleIndices([]);
        };

        if (op.type === 'idle') {
            start();
            return true;
        }

        const currentTrackId = state.currentTrack?.id;
        const opTrackIds = operationTrackIds(op);

        if (!currentTrackId || !opTrackIds.includes(currentTrackId)) {
            start();
            return true;
        }

        pendingReplacementRef.current?.resolve(false);
        return new Promise((resolve) => {
            let settled = false;
            const pending = {
                currentOpName: op.type,
                newOpName: newOp.type,
                resolve: (confirmed: boolean) => {
                    if (settled) return;
                    settled = true;
                    if (confirmed) start();
                    if (pendingReplacementRef.current === pending) {
                        pendingReplacementRef.current = null;
                        setPendingReplacement(null);
                    }
                    resolve(confirmed);
                },
            };
            pendingReplacementRef.current = pending;
            setPendingReplacement(pending);
        });
    }, [state, playTracks]);

    // Vibe mode controls - uses CLAP similarity API
    const startVibeMode = useCallback(async (): Promise<{
        success: boolean;
        trackCount: number;
    }> => {
        const currentTrack = state.currentTrack;
        if (!currentTrack?.id) {
            return { success: false, trackCount: 0 };
        }

        try {
            const response = await api.getVibeSimilarTracks(currentTrack.id, 50);

            if (!response.tracks || response.tracks.length === 0) {
                return { success: false, trackCount: 0 };
            }

            const queueIds = [
                currentTrack.id,
                ...response.tracks.map((t) => t.id),
            ];

            const vibeTracks: Track[] = response.tracks.map((t) => ({
                id: t.id,
                title: t.title,
                duration: t.duration,
                artist: { name: t.artist.name, id: t.artist.id },
                album: {
                    title: t.album.title,
                    coverArt: t.album.coverUrl || undefined,
                    id: t.album.id,
                },
            }));

            const newOp: VibeOperation = {
                type: 'vibe',
                sourceTrackId: currentTrack.id,
                matches: Object.fromEntries(response.tracks.map((t) => [t.id, t.similarity])),
                trackIds: queueIds,
            };

            const confirmed = await replaceOperation(
                newOp,
                [currentTrack, ...vibeTracks],
                0,
            );

            if (!confirmed) {
                return { success: false, trackCount: 0 };
            }

            return { success: true, trackCount: response.tracks.length };
        } catch (error) {
            console.error("[Vibe] Failed to get similar tracks:", error);
            return { success: false, trackCount: 0 };
        }
    }, [state, replaceOperation]);

    const stopVibeMode = useCallback(() => {
        state.setActiveOperation({ type: 'idle' });
    }, [state]);

    // -- Refs kept in sync for event handlers --
    const nextRef = useRef(next);
    const nextPodcastEpisodeRef = useRef(nextPodcastEpisode);

    useLayoutEffect(() => {
        // Queue order, selection and repeat/shuffle changes can invalidate
        // an already-buffered or overlapping next track. Check before the
        // browser gets another media event, not after an async effect.
        const pending = pendingGaplessNextRef.current;
        if (pending) {
            const next = state.playbackType === "track" && state.repeatMode !== "one"
                ? getNextTrackInfo(state.queue, state.currentIndex, state.isShuffle, state.shuffleIndices, state.repeatMode)
                : null;
            if (!next || next.id !== pending.id || next.index !== pending.index ||
                currentTrackRef.current?.id !== state.currentTrack?.id ||
                currentIndexRef.current !== state.currentIndex) {
                controllerRef.current?.clearExpectedNext();
                pendingGaplessNextRef.current = null;
                prewarmFiredForRef.current = null;
            }
        }
        playbackTypeRef.current = state.playbackType;
        currentTrackRef.current = state.currentTrack;
        currentAudiobookRef.current = state.currentAudiobook;
        currentPodcastRef.current = state.currentPodcast;
        repeatModeRef.current = state.repeatMode;
        nextRef.current = next;
        nextPodcastEpisodeRef.current = nextPodcastEpisode;
        queueRef.current = state.queue;
        currentIndexRef.current = state.currentIndex;
        isShuffleRef.current = state.isShuffle;
        shuffleIndicesRef.current = state.shuffleIndices;
        setCurrentTimeRef.current = setPlaybackTime;
    });

    // -- Progress saving callbacks --
    const saveAudiobookProgress = useCallback(
        async (isFinished: boolean = false, skipAtZero: boolean = false) => {
            const audiobook = currentAudiobookRef.current;
            if (!audiobook) return;
            if (controllerRef.current?.isTransitioning) return;
            // Nothing loaded yet (restored after a reload, never played): the
            // element's 0 is not a position, and saving it would rewind the book.
            if (!controllerRef.current?.getState().currentSrc) return;

            const trackOffset = audiobook.trackOffset ?? 0;
            const withinTrackTime = controllerRef.current?.getCurrentTime() || 0;
            // After a failed stream the element reports zero, which is not the listener's place:
            // saving it would erase the place the retry resumes at.
            if (skipAtZero && !isFinished && withinTrackTime <= 0) return;
            const totalBookTime = trackOffset + withinTrackTime;
            const bookDuration = audiobook.duration || 0;

            if (totalBookTime === lastSaveTimeRef.current && !isFinished) return;
            lastSaveTimeRef.current = totalBookTime;

            try {
                await api.updateAudiobookProgress(
                    audiobook.id,
                    isFinished ? bookDuration : totalBookTime,
                    bookDuration,
                    isFinished
                );
                state.setCurrentAudiobook((prev) => {
                    if (!prev || prev.id !== audiobook.id) return prev;
                    const dur = prev.duration || 0;
                    const pos = isFinished ? dur : totalBookTime;
                    return {
                        ...prev,
                        progress: {
                            currentTime: pos,
                            progress: dur > 0 ? (pos / dur) * 100 : 0,
                            isFinished,
                            lastPlayedAt: new Date(),
                        },
                    };
                });
                dispatchQueryEvent("audiobook-progress-updated");
            } catch (err) {
                // Same as podcasts: gone means gone, so stop trying to save against it.
                if ((err as { status?: number } | null)?.status === 404) {
                    state.setCurrentAudiobook((prev) => (prev?.id === audiobook.id ? null : prev));
                    return;
                }
                console.error("[AudioControls] Failed to save audiobook progress:", err);
            }
        },
        [state]
    );

    const savePodcastProgress = useCallback(
        async (isFinished: boolean = false) => {
            const podcast = currentPodcastRef.current;
            if (!podcast) return;
            if (controllerRef.current?.isTransitioning) return;

            const currentTime = controllerRef.current?.getCurrentTime() || 0;
            const duration = controllerRef.current?.getDuration() || podcast.duration;
            if (currentTime <= 0 && !isFinished) return;

            try {
                const [podcastId, episodeId] = podcast.id.split(":");
                await api.updatePodcastEpisodeProgress(
                    podcastId,
                    episodeId,
                    isFinished ? duration : currentTime,
                    duration,
                    isFinished
                );
                const saved = {
                    currentTime: isFinished ? duration : currentTime,
                    progress: duration > 0 ? Math.min(100, ((isFinished ? duration : currentTime) / duration) * 100) : 0,
                    isFinished,
                    lastPlayedAt: new Date(),
                };
                state.setCurrentPodcast((prev) => {
                    if (!prev || prev.id !== podcast.id) return prev;
                    const dur = prev.duration || 0;
                    const pos = isFinished ? dur : currentTime;
                    return {
                        ...prev,
                        progress: {
                            currentTime: pos,
                            progress: dur > 0 ? (pos / dur) * 100 : 0,
                            isFinished,
                            lastPlayedAt: new Date(),
                        },
                    };
                });
                // The episode and what was saved, so a page showing it updates that row alone.
                dispatchQueryEvent("podcast-progress-updated", { podcastId, episodeId, progress: saved });
            } catch (err) {
                // A 404 means the podcast is no longer subscribed or no longer exists.
                // Progress for it can never be saved again, so stop the player rather
                // than repeating the request every few seconds for the rest of the
                // session -- which is what happens if you unsubscribe while listening.
                if ((err as { status?: number } | null)?.status === 404) {
                    state.setCurrentPodcast((prev) => (prev?.id === podcast.id ? null : prev));
                    return;
                }
                console.error("[AudioControls] Failed to save podcast progress:", err);
            }
        },
        [state]
    );

    const saveAudiobookProgressRef = useRef(saveAudiobookProgress);
    const savePodcastProgressRef = useRef(savePodcastProgress);
    useLayoutEffect(() => {
        saveAudiobookProgressRef.current = saveAudiobookProgress;
        savePodcastProgressRef.current = savePodcastProgress;
    }, [saveAudiobookProgress, savePodcastProgress]);

    // Other media is about to replace the current audiobook or podcast: save
    // its position first, since the switch never passes through "paused".
    useLayoutEffect(() => {
        saveOutgoingRef.current = () => {
            if (justFinishedRef.current) return;
            if (playbackTypeRef.current === "audiobook") void saveAudiobookProgressRef.current();
            else if (playbackTypeRef.current === "podcast") void savePodcastProgressRef.current();
        };
    }, []);

    // -- Ended handler --
    useEffect(() => {
        const ctrl = controllerRef.current;
        if (!ctrl) return;

        const handleEnded = () => {
            // Just after an advance, an 'ended' from the outgoing track would
            // double-advance. Judge by position: a stale 'ended' leaves the new
            // media near its start, a real end leaves it at its duration, so a
            // sub-second track that really finished still advances.
            if (Date.now() - lastManualAdvanceAtRef.current <= 1000) {
                const pos = ctrl.getCurrentTime();
                const dur = ctrl.getDuration();
                const reachedEnd = dur > 0 && pos >= dur - 1.5;
                if (!reachedEnd) return;
            }
            if (playbackTypeRef.current === "audiobook") {
                const audiobook = currentAudiobookRef.current;
                const session = bookSessionRef.current;

                if (session && audiobook) {
                    const currentTrackIdx = audiobook.trackIndex ?? 0;
                    const file = session.fileByIndex(currentTrackIdx);

                    if (file && !session.isLastFile(file)) {
                        const nextFileIdx = session.files.indexOf(file) + 1;
                        const nextFile = session.files[nextFileIdx];
                        if (nextFile) {
                            state.setCurrentAudiobook((prev) =>
                                prev ? { ...prev, trackIndex: nextFile.index, trackOffset: nextFile.startOffset } : prev
                            );
                            ctrl.load(
                                api.getAudiobookStreamUrl(audiobook.id, nextFile.index),
                                { autoplay: true, seekTo: 0 }
                            );
                            return;
                        }
                    }

                    if (file && session.isLastFile(file)) {
                        justFinishedRef.current = true;
                        saveAudiobookProgressRef.current(true);
                        ctrl.pause();
                        return;
                    }
                }

                // Session or file unavailable: save progress but never mark finished.
                saveAudiobookProgressRef.current(false);
                ctrl.pause();
                return;
            } else if (playbackTypeRef.current === "podcast") {
                justFinishedRef.current = true;
                savePodcastProgressRef.current(true);
                nextPodcastEpisodeRef.current();
                return;
            }

            // Track ended
            if (repeatModeRef.current === "one") {
                ctrl.seek(0);
                ctrl.play();
                return;
            }

            const nextTrack = getNextTrackInfo(
                queueRef.current,
                currentIndexRef.current,
                isShuffleRef.current,
                shuffleIndicesRef.current,
                repeatModeRef.current
            );

            if (!nextTrack) {
                ctrl.pause();
                return;
            }

            state.setCurrentIndex(nextTrack.index);
            state.setCurrentTrack(nextTrack);
            setPlaybackTime(0);

            ctrl.load(api.getStreamUrl(nextTrack.id), { autoplay: true, expectedDurationS: nextTrack.duration });
        };

        ctrl.on("ended", handleEnded);
        return () => ctrl.off("ended", handleEnded);
    }, [controller, state, setPlaybackTime, setPlaybackDuration]);

    // Once per upcoming track, with 30s or less left, prewarms it and starts the
    // controller's gapless preload. Skipped on repeat-one, which has no next.
    useEffect(() => {
        const ctrl = controllerRef.current;
        if (!ctrl) return;

        const handleTimeUpdate = (data?: unknown) => {
            if (playbackTypeRef.current !== "track") return;
            const { time } = data as { time: number };
            const duration = currentTrackRef.current?.duration;
            if (!duration || duration - time > 30) return;

            const nextTrack = getNextTrackInfo(
                queueRef.current,
                currentIndexRef.current,
                isShuffleRef.current,
                shuffleIndicesRef.current,
                repeatModeRef.current
            );
            if (!nextTrack) return;
            const prewarmKey = JSON.stringify([ctrl.getSnapshot().generation, nextTrack.index, nextTrack.id]);
            if (prewarmFiredForRef.current !== prewarmKey) {
                prewarmFiredForRef.current = prewarmKey;
                api.prewarmTrack(nextTrack.id);
                if (repeatModeRef.current === "one") return;
                pendingGaplessNextRef.current = nextTrack;
                ctrl.setExpectedNext(api.getStreamUrl(nextTrack.id), nextTrack.id, nextTrack.duration);
                ctrl.preloadNext();
            }
            if (repeatModeRef.current === "one" || !currentTrackRef.current) return;
            // Recheck the mode even when prewarm already ran: the user may
            // opt in after buffering. The controller deduplicates per pair.
            ctrl.prepareDjTiming(currentTrackRef.current.id, nextTrack.id, (pair, signal) =>
                api.request<unknown>("/vibe/dj/timing", {
                    method: "POST", body: JSON.stringify(pair), signal,
                })
            );
            ctrl.prepareAutoTransition(currentTrackRef.current.id, nextTrack.id, (pair, signal) =>
                api.request<unknown>("/vibe/dj/auto-transition", {
                    method: "POST", body: JSON.stringify(pair), signal,
                })
            );
        };

        ctrl.on("timeupdate", handleTimeUpdate);
        return () => ctrl.off("timeupdate", handleTimeUpdate);
    }, [controller]);

    // Volume leveling looks up estimated loudness lazily; the controller
    // batches, caches and aborts these requests itself.
    useEffect(() => {
        const ctrl = controllerRef.current;
        if (!ctrl) return;
        ctrl.setLoudnessLoader((ids, signal) =>
            api.request<unknown>("/library/tracks/loudness?ids=" + ids.map(encodeURIComponent).join(","), { signal })
        );
        return () => ctrl.setLoudnessLoader(null);
    }, [controller]);

    // -- Gapless-advance handler --
    // The controller already swapped elements synchronously on `ended`; this
    // only advances the queue's index/currentTrack (and duration/time) to
    // match -- no ctrl.load(), the audio is already playing.
    useEffect(() => {
        const ctrl = controllerRef.current;
        if (!ctrl) return;

        const handleGaplessAdvance = (data?: unknown) => {
            const { durationS, trackId, currentTimeS } = (data ?? {}) as { durationS?: number; trackId?: string; currentTimeS?: number };

            let resolved: (Track & { index: number }) | null = null;
            if (pendingGaplessNextRef.current?.id === trackId) {
                resolved = pendingGaplessNextRef.current;
            } else {
                const queueIdx = queueRef.current.findIndex((t) => t.id === trackId);
                if (queueIdx >= 0) {
                    resolved = { ...queueRef.current[queueIdx], index: queueIdx };
                } else {
                    resolved = getNextTrackInfo(
                        queueRef.current,
                        currentIndexRef.current,
                        isShuffleRef.current,
                        shuffleIndicesRef.current,
                        repeatModeRef.current
                    );
                }
            }
            if (!resolved) return;

            state.setCurrentIndex(resolved.index);
            state.setCurrentTrack(resolved);
            setPlaybackDuration(durationS || resolved.duration || 0);
            setPlaybackTime(Number.isFinite(currentTimeS) ? Math.max(0, currentTimeS ?? 0) : 0);
            lastManualAdvanceAtRef.current = Date.now();
            pendingGaplessNextRef.current = null;
            prewarmFiredForRef.current = null;
        };

        ctrl.on("gapless-advance", handleGaplessAdvance);
        return () => ctrl.off("gapless-advance", handleGaplessAdvance);
    }, [controller, state, setPlaybackTime, setPlaybackDuration]);

    // -- Clear a stale gapless preload expectation --
    // Once playback leaves "track" mode or repeat flips to "one", any
    // preloaded next-track buffer can no longer be swapped in validly.
    useEffect(() => {
        if (state.playbackType !== "track" || state.repeatMode === "one") {
            controllerRef.current?.clearExpectedNext();
        }
    }, [state.playbackType, state.repeatMode]);

    // -- Canplay handler: duration update only --
    useEffect(() => {
        const ctrl = controllerRef.current;
        if (!ctrl) return;

        const handleCanPlay = (data: unknown) => {
            const { duration: dur } = data as { duration: number };

            const audiobookDuration = playbackTypeRef.current === "audiobook"
                ? (currentAudiobookRef.current?.duration ?? 0) : 0;
            const fallback =
                currentTrackRef.current?.duration ||
                currentAudiobookRef.current?.duration ||
                currentPodcastRef.current?.duration || 0;
            setPlaybackDuration(audiobookDuration || dur || fallback);
        };

        ctrl.on("canplay", handleCanPlay);
        return () => ctrl.off("canplay", handleCanPlay);
    }, [controller, setPlaybackDuration]);

    // -- Error handler --
    useEffect(() => {
        const ctrl = controllerRef.current;
        if (!ctrl) return;

        // Reset consecutive error count on any transition INTO "playing".
         
        const unsubscribePlayReset = ctrl.subscribe((snap) => {
            if (snap.status === "playing") {
                consecutiveErrorCountRef.current = 0;
            }
        });

        // "error" is terminal: the engine gave up on this src. A code-4 error may
        // be a 401 JSON body, so probe /api/auth/me (5s bound) first; on 401,
        // refresh and reload at the saved position. Anything else tears down. A
        // rejected refresh surfaces "Session expired" and playback ends.
        const doTeardown = () => {
            if (playbackTypeRef.current === "track") {
                consecutiveErrorCountRef.current++;
                if (queueRef.current.length <= 1) {
                    // Single track: retain + allow indefinite retry.
                    return;
                } else if (consecutiveErrorCountRef.current >= 3) {
                    state.setCurrentTrack(null);
                    state.setPlaybackType(null);
                } else {
                    // Multi-track: skip the bad track.
                    nextRef.current();
                }
            } else {
                // Single item (audiobook/podcast queues are always empty): retain
                // the item and playbackType so the shared player keeps rendering
                // (hasMedia + audioError), just persist progress before retry.
                if (playbackTypeRef.current === "audiobook") {
                    // A retry that never got past loading has no time of its own: a zero save would erase the place.
                    saveAudiobookProgressRef.current(false, true);
                }
                if (playbackTypeRef.current === "podcast") {
                    savePodcastProgressRef.current();
                }
            }
        };

        const handleError = (data: unknown) => {
            // Guard: if a classification is already in-flight, ignore duplicate events.
            if (errorClassifyingRef.current) return;

            const errCode = (data as { code?: number } | null)?.code;
            if (errCode !== 4) {
                doTeardown();
                return;
            }

            errorClassifyingRef.current = true;
            void (async () => {
                try {
                    const authHeader = api.getAuthHeader();
                    const probeUrl = `${getApiBaseUrl()}/api/auth/me`;
                    const ac = new AbortController();
                    const timer = setTimeout(() => ac.abort(), 5000);
                    let probeStatus = 0;
                    try {
                        const res = await fetch(probeUrl, {
                            headers: authHeader ? { Authorization: authHeader } : {},
                            signal: ac.signal,
                        });
                        probeStatus = res.status;
                    } catch {
                        // Probe failed (network/timeout): treat as non-401.
                    } finally {
                        clearTimeout(timer);
                    }

                    if (probeStatus !== 401) {
                        doTeardown();
                        return;
                    }

                    const result = await api.ensureFreshToken();

                    if (result === "refreshed") {
                        const ctrl2 = controllerRef.current;
                        if (!ctrl2) { doTeardown(); return; }

                        const position = resumeTime(ctrl2.getSnapshot());
                        const type = playbackTypeRef.current;

                        if (type === "track") {
                            const track = currentTrackRef.current;
                            if (!track) { doTeardown(); return; }
                            ctrl2.load(api.getStreamUrl(track.id), { autoplay: true, seekTo: position, expectedDurationS: track.duration });
                        } else if (type === "audiobook") {
                            const book = currentAudiobookRef.current;
                            if (!book) { doTeardown(); return; }
                            ctrl2.load(
                                api.getAudiobookStreamUrl(book.id, book.trackIndex ?? 0),
                                { autoplay: true, seekTo: position }
                            );
                        } else if (type === "podcast") {
                            const pod = currentPodcastRef.current;
                            if (!pod) { doTeardown(); return; }
                            const [podcastId, episodeId] = pod.id.split(":");
                            ctrl2.load(
                                api.getPodcastEpisodeStreamUrl(podcastId, episodeId),
                                { autoplay: true, seekTo: position }
                            );
                        } else {
                            doTeardown();
                        }
                        return;
                    }

                    if (result === "rejected") {
                        notify.error("Session expired -- sign in again");
                    }
                    doTeardown();
                } finally {
                    errorClassifyingRef.current = false;
                }
            })();
        };

        ctrl.on("error", handleError);
        return () => {
            if (typeof unsubscribePlayReset === "function") unsubscribePlayReset();
            ctrl.off("error", handleError);
        };
    }, [controller, state]);

    // Save every 15s on a wall-clock timer while playing: iOS suspends
    // timeupdate with the screen off. Unchanged positions are de-duped.
    useEffect(() => {
        const ctrl = controllerRef.current;
        if (!ctrl) return;

        let interval: ReturnType<typeof setInterval> | null = null;
        const tick = () => {
            const type = playbackTypeRef.current;
            if (type !== "audiobook" && type !== "podcast") return;
            if (!controllerRef.current?.isPlaying()) return;
            if (controllerRef.current?.isTransitioning) return;
            if (type === "audiobook") saveAudiobookProgressRef.current();
            else savePodcastProgressRef.current();
        };
        const start = () => {
            if (interval) return;
            interval = setInterval(tick, 15000);
        };
        const stop = () => {
            if (interval) {
                clearInterval(interval);
                interval = null;
            }
        };

        const unsubscribe = ctrl.subscribe((snap) => {
            const { status } = snap;
            // A new item started loading: a natural end of the previous one no
            // longer needs guarding, and its first pause must save again.
            if (status === "loading") justFinishedRef.current = false;
            if (status === "playing") {
                start();
            } else {
                // Any non-playing status stops the interval.
                stop();
                // For pause-like exits (paused/error/blocked), save progress.
                // justFinishedRef guards against double-save after natural end.
                if (status === "paused" || status === "error" || status === "blocked") {
                    if (!justFinishedRef.current) {
                        // A terminal exit (error/blocked) can leave the element reporting zero, and a zero
                        // save would erase the saved place. A paused book may still save zero.
                        if (playbackTypeRef.current === "audiobook") saveAudiobookProgressRef.current(false, status !== "paused");
                        else if (playbackTypeRef.current === "podcast") savePodcastProgressRef.current();
                    } else {
                        justFinishedRef.current = false;
                    }
                }
            }
        });

        // Also stop on ended (ended event still exists).
        ctrl.on("ended", stop);
        if (ctrl.isPlaying()) start();

        return () => {
            stop();
            if (typeof unsubscribe === "function") unsubscribe();
            ctrl.off("ended", stop);
        };
    }, [controller]);

    // -- Audio speed: audiobook preference only; music and podcasts remain 1x. --
    useEffect(() => {
        controller?.setPlaybackRate(state.playbackType === "audiobook" ? audiobookSpeed : 1);
    }, [controller, state.playbackType, audiobookSpeed]);

    // -- Volume/mute sync --
    useEffect(() => { controllerRef.current?.setVolume(state.volume); }, [state.volume]);
    useEffect(() => { controllerRef.current?.setMuted(state.isMuted); }, [state.isMuted]);

    // -- Foreground recovery --
    // Uses both visibilitychange and pageshow/pagehide for iOS PWA reliability.
    // iOS Safari PWA fires pageshow/pagehide more reliably than visibilitychange
    // when the app is suspended/resumed from the app switcher.
    useEffect(() => {
        const handleBackground = () => {
            if (playbackTypeRef.current === "audiobook") {
                saveAudiobookProgressRef.current();
            } else if (playbackTypeRef.current === "podcast") {
                savePodcastProgressRef.current();
            }
        };

        const handleForeground = () => {
            const ctrl = controllerRef.current;
            if (!ctrl) return;

            ctrl.notifyForeground();
        };

        const handleVisibility = () => {
            if (document.hidden) {
                handleBackground();
            } else {
                handleForeground();
            }
        };

        const handlePageShow = (e: PageTransitionEvent) => {
            if (e.persisted) handleForeground();
        };

        const handlePageHide = () => {
            handleBackground();
        };

        let deviceChangeAbort: (() => void) | undefined;
        try {
            const handler = () => {
                controllerRef.current?.notifyForeground();
            };
            navigator.mediaDevices?.addEventListener("devicechange", handler);
            deviceChangeAbort = () => navigator.mediaDevices?.removeEventListener("devicechange", handler);
        } catch {
            // API not available on this device/browser
        }

        document.addEventListener("visibilitychange", handleVisibility);
        window.addEventListener("pageshow", handlePageShow);
        window.addEventListener("pagehide", handlePageHide);
        return () => {
            document.removeEventListener("visibilitychange", handleVisibility);
            window.removeEventListener("pageshow", handlePageShow);
            window.removeEventListener("pagehide", handlePageHide);
            deviceChangeAbort?.();
        };
    }, []);

    // -- Cleanup on unmount --
    useEffect(() => {
        return () => {
            if (playbackTypeRef.current === "audiobook") {
                saveAudiobookProgressRef.current();
            } else if (playbackTypeRef.current === "podcast") {
                savePodcastProgressRef.current();
            }
        };
    }, []);

    const value = useMemo(
        () => ({
            playTrack,
            playTracks,
            playAudiobook,
            playAudiobookAt,
            playPodcast,
            nextPodcastEpisode,
            pause,
            resume,
            resumeWithGesture,
            next,
            previous,
            addToQueue,
            removeFromQueue,
            clearQueue,
            setUpcoming,
            appendFlowTracks,
            toggleShuffle,
            toggleRepeat,
            updateCurrentTime,
            seek,
            skipForward,
            skipBackward,
            setPlayerMode: setPlayerModeWithHistory,
            returnToPreviousMode,
            setVolume: setVolumeControl,
            toggleMute,
            startVibeMode,
            stopVibeMode,
            replaceOperation,
        }),
        [
            playTrack,
            playTracks,
            playAudiobook,
            playAudiobookAt,
            playPodcast,
            nextPodcastEpisode,
            pause,
            resume,
            resumeWithGesture,
            next,
            previous,
            addToQueue,
            removeFromQueue,
            clearQueue,
            setUpcoming,
            appendFlowTracks,
            toggleShuffle,
            toggleRepeat,
            updateCurrentTime,
            seek,
            skipForward,
            skipBackward,
            setPlayerModeWithHistory,
            returnToPreviousMode,
            setVolumeControl,
            toggleMute,
            startVibeMode,
            stopVibeMode,
            replaceOperation,
        ]
    );

    return (
        <AudioControlsContext.Provider value={value}>
            {children}
            <ConfirmDialog
                isOpen={pendingReplacement !== null}
                title={`Replace ${operationName(pendingReplacement?.currentOpName)}?`}
                message={`Start ${operationName(pendingReplacement?.newOpName)} instead. The current queue will be replaced.`}
                confirmText="Replace"
                variant="info"
                onConfirm={() => pendingReplacement?.resolve(true)}
                onClose={() => pendingReplacement?.resolve(false)}
            />
        </AudioControlsContext.Provider>
    );
}

export function useAudioControls() {
    const context = useContext(AudioControlsContext);
    if (!context) {
        throw new Error(
            "useAudioControls must be used within AudioControlsProvider"
        );
    }
    return context;
}
