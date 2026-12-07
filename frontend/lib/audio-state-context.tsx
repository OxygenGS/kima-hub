"use client";

import {
    createContext,
    useContext,
    useState,
    useEffect,
    useRef,
    ReactNode,
    useMemo,
    useCallback,
} from "react";
import { api } from "@/lib/api";
import type { Episode } from "@/features/podcast/types";
import { STORAGE_KEYS } from "./storage-keys";
import { useAudioController } from "./audio-controller-context";

export type PlayerMode = "full" | "mini" | "overlay";

// Audio features for vibe mode visualization
export interface Track {
    id: string;
    title: string;
    artist: { name: string; id?: string; mbid?: string };
    album: { title: string; coverArt?: string; id?: string };
    duration: number;
    filePath?: string;
    // Metadata override fields
    displayTitle?: string | null;
    displayTrackNo?: number | null;
    hasUserOverrides?: boolean;
    // Audio features for vibe mode visualization
    audioFeatures?: {
        bpm?: number | null;
        energy?: number | null;
        valence?: number | null;
        arousal?: number | null;
        danceability?: number | null;
        keyScale?: string | null;
        instrumentalness?: number | null;
        analysisMode?: string | null;
        // ML mood predictions
        moodHappy?: number | null;
        moodSad?: number | null;
        moodRelaxed?: number | null;
        moodAggressive?: number | null;
        moodParty?: number | null;
        moodAcoustic?: number | null;
        moodElectronic?: number | null;
    } | null;
}

export interface AudiobookTrack {
    index: number;
    startOffset: number;
    duration: number;
}

export interface Audiobook {
    id: string;
    title: string;
    author: string;
    narrator?: string;
    coverUrl: string | null;
    duration: number;
    tracks?: AudiobookTrack[];
    trackCount?: number;
    trackIndex?: number;
    trackOffset?: number;
    progress?: {
        currentTime: number;
        progress: number;
        isFinished: boolean;
        lastPlayedAt: Date;
    } | null;
}

export interface Podcast {
    id: string; // Format: "podcastId:episodeId"
    title: string;
    podcastTitle: string;
    coverUrl: string | null;
    duration: number;
    progress?: {
        currentTime: number;
        progress: number;
        isFinished: boolean;
        lastPlayedAt: Date;
    } | null;
}

type SetStateAction<T> = T | ((prev: T) => T);

export type VibeOperation =
    | { type: 'idle' }
    | { type: 'vibe'; sourceTrackId: string; matches: Record<string, number>; trackIds: string[] }
    | { type: 'drift'; startTrackId: string; endTrackId: string; pathTrackIds: string[] }
    | { type: 'blend'; addTrackIds: string[]; subtractTrackIds: string[]; resultTrackIds: string[] }
    | { type: 'similar'; sourceTrackId: string; trackIds: string[] }
    | {
        type: 'flow';
        sessionId: string;
        ownerId: string;
        sourceTrackId: string;
        style: 'familiar' | 'balanced' | 'adventurous';
        energy: number;
        discovery: number;
        trackIds: string[];
        recentTrackIds: string[];
    };

/**
 * A place inside a track that came from the account's saved state: where this
 * or another device got to. `seq` tells two arrivals of the same place apart.
 */
export interface TakenOverPosition {
    trackId: string;
    seconds: number;
    seq: number;
}

interface AudioStateContextType {
    // Media state
    currentTrack: Track | null;
    currentAudiobook: Audiobook | null;
    currentPodcast: Podcast | null;
    playbackType: "track" | "audiobook" | "podcast" | null;

    // Queue state
    queue: Track[];
    currentIndex: number;
    isShuffle: boolean;
    repeatMode: "off" | "one" | "all";
    shuffleIndices: number[];
    podcastEpisodeQueue: Episode[] | null;

    // UI state
    playerMode: PlayerMode;
    previousPlayerMode: PlayerMode;
    volume: number;
    isMuted: boolean;

    // Vibe operation state
    activeOperation: VibeOperation;

    // Internal state
    repeatOneCount: number;

    /** The place in the current track to continue from, as last received from the server. */
    takenOverPosition: TakenOverPosition | null;
    /** Saves how far into `trackId` this device is, when the server holds that track. */
    savePosition: (trackId: string, seconds: number) => Promise<void>;

    // State setters (for controls context)
    setCurrentTrack: (track: SetStateAction<Track | null>) => void;
    setCurrentAudiobook: (audiobook: SetStateAction<Audiobook | null>) => void;
    setCurrentPodcast: (podcast: SetStateAction<Podcast | null>) => void;
    setPlaybackType: (
        type: SetStateAction<"track" | "audiobook" | "podcast" | null>
    ) => void;
    setQueue: (queue: SetStateAction<Track[]>) => void;
    setCurrentIndex: (index: SetStateAction<number>) => void;
    setIsShuffle: (shuffle: SetStateAction<boolean>) => void;
    setRepeatMode: (mode: SetStateAction<"off" | "one" | "all">) => void;
    setShuffleIndices: (indices: SetStateAction<number[]>) => void;
    setPodcastEpisodeQueue: (queue: SetStateAction<Episode[] | null>) => void;
    setPlayerMode: (mode: SetStateAction<PlayerMode>) => void;
    setPreviousPlayerMode: (mode: SetStateAction<PlayerMode>) => void;
    setVolume: (volume: SetStateAction<number>) => void;
    setIsMuted: (muted: SetStateAction<boolean>) => void;
    setRepeatOneCount: (count: SetStateAction<number>) => void;
    setActiveOperation: (op: SetStateAction<VibeOperation>) => void;
}

const AudioStateContext = createContext<AudioStateContextType | undefined>(
    undefined
);

function readStorage(key: string): string | null {
    if (typeof window === "undefined") return null;
    try { return localStorage.getItem(key); } catch { return null; }
}

function parseStorageJson<T>(key: string, fallback: T): T {
    const raw = readStorage(key);
    if (!raw) return fallback;
    try { return JSON.parse(raw) as T; } catch { return fallback; }
}

/**
 * Only a 404 means the item is gone. Any other failure, such as a timeout or a
 * 500, is retried later rather than discarding what the user was listening to.
 */
function isGone(err: unknown): boolean {
    return (err as { status?: number } | null)?.status === 404;
}

/** Compare the entire saved playback state; restores are not new listener actions. */
function playbackKey(state: {
    playbackType?: string | null;
    trackId?: string | null;
    audiobookId?: string | null;
    podcastId?: string | null;
    queue?: Array<{ id: string }> | null;
    currentIndex?: number | null;
    isShuffle?: boolean | null;
}, limit: number): string {
    const queue = (state.queue ?? []).slice(0, limit);
    return JSON.stringify([
        state.playbackType ?? null,
        state.trackId ?? null,
        state.audiobookId ?? null,
        state.podcastId ?? null,
        queue,
        Math.min(state.currentIndex ?? 0, (queue.length || 1) - 1),
        !!state.isShuffle,
    ]);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type ApiState = any;

/** The fields both devices sync, normalized from a local or a server state. */
interface SyncState {
    playbackType: string | null;
    trackId: string | null;
    audiobookId: string | null;
    podcastId: string | null;
    queue: Track[];
    currentIndex: number;
    isShuffle: boolean;
}

function toSyncState(state: {
    playbackType?: string | null;
    trackId?: string | null;
    audiobookId?: string | null;
    podcastId?: string | null;
    queue?: Track[] | null;
    currentIndex?: number | null;
    isShuffle?: boolean | null;
}): SyncState {
    return {
        playbackType: state.playbackType ?? null,
        trackId: state.trackId ?? null,
        audiobookId: state.audiobookId ?? null,
        podcastId: state.podcastId ?? null,
        queue: state.queue ?? [],
        currentIndex: state.currentIndex ?? 0,
        isShuffle: !!state.isShuffle,
    };
}

/** What is playing and what comes next, without the shuffle flag. */
function mainKey(state: SyncState, limit: number): string {
    return playbackKey({ ...state, isShuffle: false }, limit);
}

/**
 * The body of a save. The queue is sent only when it differs from the state the
 * server already has (a missing queue is a partial update there), and
 * `baseUpdatedAt` lets the server refuse a write based on a state another
 * device has since replaced.
 */
function saveBody(state: SyncState, known: SyncState | null, base: string | null) {
    const queueChanged = !known || JSON.stringify(state.queue) !== JSON.stringify(known.queue);
    return {
        playbackType: state.playbackType ?? "track",
        trackId: state.trackId,
        audiobookId: state.audiobookId,
        podcastId: state.podcastId,
        currentIndex: state.currentIndex,
        isShuffle: state.isShuffle,
        ...(queueChanged ? { queue: state.queue } : {}),
        ...(base ? { baseUpdatedAt: base } : {}),
    };
}

function isConflict(err: unknown): boolean {
    return (err as { status?: number } | null)?.status === 409;
}

/** How far into its item a server state is, in milliseconds; 0 when it does not say. */
function positionOf(state: ApiState): number {
    const position = state?.position;
    return typeof position === "number" && Number.isFinite(position) && position > 0 ? position : 0;
}

/** Forget a stored item that the server no longer has. */
function forgetStorage(key: string): void {
    if (typeof window === "undefined") return;
    try { localStorage.removeItem(key); } catch { /* storage may be unavailable */ }
}

export function AudioStateProvider({ children }: { children: ReactNode }) {
    const controller = useAudioController();
    // Don't restore currentTrack from localStorage. The server state API is the
    // source of truth for what was playing. This prevents ghost tracks appearing
    // in the player when the track is no longer available or queued.
    const [currentTrack, setCurrentTrack] = useState<Track | null>(null);
    const [currentAudiobook, setCurrentAudiobook] = useState<Audiobook | null>(
        () => parseStorageJson(STORAGE_KEYS.CURRENT_AUDIOBOOK, null)
    );
    const [currentPodcast, setCurrentPodcast] = useState<Podcast | null>(
        () => parseStorageJson(STORAGE_KEYS.CURRENT_PODCAST, null)
    );
    const [playbackType, setPlaybackType] = useState<
        "track" | "audiobook" | "podcast" | null
    >(() => {
        const stored = readStorage(STORAGE_KEYS.PLAYBACK_TYPE) as "track" | "audiobook" | "podcast" | null;
        // "track" type is not restored from localStorage.
        // Server state will re-set this if there was an active track.
        return stored === "track" ? null : stored;
    });
    const [queue, setQueue] = useState<Track[]>([]);

    /**
     * The server's queue ceiling, fetched once. A ref so its arrival does not
     * re-run the save effect; starts at the server's own default.
     */
    const queueLimitRef = useRef(10000);

    useEffect(() => {
        let cancelled = false;
        api.getQueueLimit()
            .then((r) => {
                if (!cancelled && Number.isFinite(r?.maxQueueLength)) {
                    queueLimitRef.current = r.maxQueueLength;
                }
            })
            .catch(() => {
                // The default stands. A queue that saves slightly short is a
                // far smaller problem than one that does not save.
            });
        return () => { cancelled = true; };
    }, []);
    const [currentIndex, setCurrentIndex] = useState(
        () => { const v = readStorage(STORAGE_KEYS.CURRENT_INDEX); return v ? parseInt(v) : 0; }
    );
    const [isShuffle, setIsShuffle] = useState(
        () => readStorage(STORAGE_KEYS.IS_SHUFFLE) === "true"
    );
    const [shuffleIndices, setShuffleIndices] = useState<number[]>([]);
    const [repeatMode, setRepeatMode] = useState<"off" | "one" | "all">(
        () => (readStorage(STORAGE_KEYS.REPEAT_MODE) as "off" | "one" | "all") ?? "off"
    );
    const [repeatOneCount, setRepeatOneCount] = useState(0);
    const [podcastEpisodeQueue, setPodcastEpisodeQueue] = useState<Episode[] | null>(
        () => parseStorageJson(STORAGE_KEYS.PODCAST_EPISODE_QUEUE, null)
    );
    const [playerMode, setPlayerMode] = useState<PlayerMode>(
        () => (readStorage(STORAGE_KEYS.PLAYER_MODE) as PlayerMode) ?? "full"
    );
    const [previousPlayerMode, setPreviousPlayerMode] =
        useState<PlayerMode>("full");
    const [volume, setVolume] = useState(
        () => { const v = readStorage(STORAGE_KEYS.VOLUME); return v ? parseFloat(v) : 0.5; }
    );
    const [isMuted, setIsMuted] = useState(
        () => readStorage(STORAGE_KEYS.IS_MUTED) === "true"
    );
    const [isHydrated] = useState(
        () => typeof window !== "undefined"
    );
    const serverKnownRef = useRef<string | null>(null);
    // The state the server holds as far as this device knows, and the server's
    // own timestamp for it. Only server timestamps are ever compared: this
    // device's clock may be minutes off from the server's.
    const serverKnownStateRef = useRef<SyncState | null>(null);
    const lastServerUpdatedAtRef = useRef<string | null>(null);
    // The latest local state to sync, set by the save effect.
    const localSyncRef = useRef<SyncState | null>(null);
    const saveChainRef = useRef<Promise<void>>(Promise.resolve());
    // How far into the current item the server's state is (milliseconds), as far
    // as this device knows: what it read or wrote last.
    const serverPositionRef = useRef<number | null>(null);
    const [takenOverPosition, setTakenOverPosition] = useState<TakenOverPosition | null>(null);
    const takeOverSeqRef = useRef(0);
    const takeOverPosition = useCallback((trackId: string, positionMs: number) => {
        takeOverSeqRef.current += 1;
        setTakenOverPosition({ trackId, seconds: positionMs / 1000, seq: takeOverSeqRef.current });
    }, []);
    // Applies another device's state here; set by the poll effect.
    const applyRemoteRef = useRef<((serverState: ApiState) => Promise<void>) | null>(null);
    const restoreFailedRef = useRef(false);
    // Counts what the listener chose to play (every setPlaybackType from the
    // controls). A restore that resolves after a listener action must not
    // replace what they started.
    const listenerActionRef = useRef(0);
    const setPlaybackTypeFromListener = useCallback(
        (type: SetStateAction<"track" | "audiobook" | "podcast" | null>) => {
            listenerActionRef.current += 1;
            setPlaybackType(type);
        },
        [],
    );
    const storedMediaRef = useRef<string | null>(currentAudiobook?.id ?? currentPodcast?.id ?? null);
    const [restoreSettled, setRestoreSettled] = useState(false);

    const queueRef = useRef(queue);
    // When the queue last changed on THIS device. The cross-device poller needs it to tell
    // "another device changed the queue" from "my own change has not been uploaded yet".
    const localChangedAtRef = useRef<Date>(new Date(0));
    useEffect(() => {
        queueRef.current = queue;
        localChangedAtRef.current = new Date();
    }, [queue]);
    useEffect(() => { localChangedAtRef.current = new Date(); }, [currentTrack?.id, currentAudiobook?.id, currentPodcast?.id]);
    const currentIndexRef = useRef(currentIndex);
    useEffect(() => { currentIndexRef.current = currentIndex; }, [currentIndex]);
    const isShuffleRef = useRef(isShuffle);
    useEffect(() => { isShuffleRef.current = isShuffle; }, [isShuffle]);

    /** Records what the server now holds (null: nothing). */
    const rememberServer = useCallback((state: ApiState | SyncState | null) => {
        serverKnownRef.current = state ? playbackKey(state, queueLimitRef.current) : null;
        serverKnownStateRef.current = state ? toSyncState(state) : null;
    }, []);

    /**
     * Another device wrote since this device's last sync (409). Each part this
     * device changed since then wins, the rest is taken from the server: what is
     * playing with its queue, and the shuffle flag. The merge is saved on top of
     * the server's current state.
     */
    const resolveConflict = useCallback(async (local: SyncState) => {
        let remote: ApiState;
        try {
            remote = await api.getPlaybackState();
        } catch {
            return; // The next change or poll tries again.
        }
        const limit = queueLimitRef.current;
        if (!remote) {
            // Cleared elsewhere in the meantime: this device's newer choice starts it again.
            rememberServer(null);
            lastServerUpdatedAtRef.current = null;
            try {
                const result = await api.savePlaybackState(saveBody(local, null, null));
                rememberServer(local);
                lastServerUpdatedAtRef.current = result?.updatedAt ?? null;
                if (typeof result?.position === "number") serverPositionRef.current = result.position;
            } catch { /* retried on the next change */ }
            return;
        }
        const known = serverKnownStateRef.current;
        const remoteState = toSyncState(remote);
        const changedMain = !known || mainKey(local, limit) !== mainKey(known, limit);
        const changedShuffle = !known || local.isShuffle !== known.isShuffle;
        rememberServer(remoteState);
        lastServerUpdatedAtRef.current = remote.updatedAt ?? null;
        const merged: SyncState = {
            ...(changedMain ? local : remoteState),
            isShuffle: changedShuffle ? local.isShuffle : remoteState.isShuffle,
        };
        if (!changedMain) await applyRemoteRef.current?.(remote);
        setIsShuffle(merged.isShuffle);
        if (playbackKey(merged, limit) === serverKnownRef.current) return;
        try {
            const result = await api.savePlaybackState(saveBody(merged, remoteState, remote.updatedAt ?? null));
            rememberServer(merged);
            lastServerUpdatedAtRef.current = result?.updatedAt ?? null;
            if (typeof result?.position === "number") serverPositionRef.current = result.position;
        } catch { /* Another write raced again: the next poll or change resolves it. */ }
    }, [rememberServer]);

    /** Saves the latest local state unless the server already has it. Runs inside the save chain. */
    const saveLatest = useCallback(async () => {
        const local = localSyncRef.current;
        if (!local || !local.playbackType) return;
        if (playbackKey(local, queueLimitRef.current) === serverKnownRef.current) return;
        try {
            const result = await api.savePlaybackState(
                saveBody(local, serverKnownStateRef.current, lastServerUpdatedAtRef.current),
            );
            rememberServer(local);
            lastServerUpdatedAtRef.current = result?.updatedAt ?? null;
            if (typeof result?.position === "number") serverPositionRef.current = result.position;
        } catch (err: unknown) {
            if (isConflict(err)) {
                await resolveConflict(local);
            } else if (err instanceof Error && err.message !== "Not authenticated") {
                console.error("[AudioState] Failed to save to server:", err);
            }
        }
    }, [rememberServer, resolveConflict]);

    /** Saves the latest local state, one save at a time, unless the server already has it. */
    const saveNow = useCallback((): Promise<void> => {
        const next = saveChainRef.current.then(saveLatest, saveLatest);
        saveChainRef.current = next.catch(() => undefined);
        return next;
    }, [saveLatest]);

    /**
     * Saves how far into a track this device is, so another device (or this one
     * after a reload) continues there. It is a small save of its own: no queue,
     * and only on top of the state this device last saw. A change of track or
     * queue that is not saved yet goes first: the place belongs to that track,
     * and the server starts a new track at its beginning.
     * A save another device was ahead of is dropped: its state arrives with the
     * next poll, and the place of a device that plays is saved again later.
     */
    const savePosition = useCallback((trackId: string, seconds: number): Promise<void> => {
        const run = async () => {
            if (!Number.isFinite(seconds) || seconds < 0) return;
            const holdsTrack = () => {
                const local = localSyncRef.current;
                return !!local && local.playbackType === "track" && local.trackId === trackId &&
                    playbackKey(local, queueLimitRef.current) === serverKnownRef.current;
            };
            if (localSyncRef.current?.trackId !== trackId) return;
            if (!holdsTrack()) await saveLatest();
            const base = lastServerUpdatedAtRef.current;
            if (!holdsTrack() || !base) return;
            const position = Math.round(seconds * 1000);
            if (position === serverPositionRef.current) return;
            try {
                const result = await api.savePlaybackState({
                    playbackType: "track",
                    trackId,
                    position,
                    // The stored name is that of the device that wrote before; this writer has none.
                    changedBy: "",
                    baseUpdatedAt: base,
                });
                if (result?.updatedAt) lastServerUpdatedAtRef.current = result.updatedAt;
                serverPositionRef.current = position;
            } catch { /* Refused (409) or failed: nothing here depends on it. */ }
        };
        const next = saveChainRef.current.then(run, run);
        saveChainRef.current = next.catch(() => undefined);
        return next;
    }, [saveLatest]);

    // Vibe operation state
    const [activeOperation, setActiveOperation] = useState<VibeOperation>({ type: 'idle' });

    // Refresh audiobook/podcast progress from API on mount, then sync with server
    useEffect(() => {
        if (typeof window === "undefined") return;
        const startAction = listenerActionRef.current;
        const listenerActed = () => listenerActionRef.current !== startAction;

        // Fetch fresh audiobook progress
        const savedAudiobook = readStorage(STORAGE_KEYS.CURRENT_AUDIOBOOK);
        if (savedAudiobook) {
            try {
                const audiobookData = JSON.parse(savedAudiobook);
                api.getAudiobook(audiobookData.id)
                    .then((audiobook: { progress?: { currentTime: number; progress: number; isFinished: boolean } }) => {
                        if (audiobook && audiobook.progress) {
                            const progress = audiobook.progress as Audiobook["progress"];
                            // Only refresh the stored book itself: by now the listener
                            // or the server restore may have chosen something else.
                            setCurrentAudiobook((prev) =>
                                prev && prev.id === audiobookData.id ? { ...prev, progress } : prev);
                        }
                    })
                    .catch((err: unknown) => {
                        // The audiobook is gone -- removed from the library, or the
                        // Audiobookshelf connection no longer serves it. Drop it, or the
                        // stored id outlives it and every future page load repeats this
                        // request and this error, forever.
                        if (isGone(err)) {
                            forgetStorage(STORAGE_KEYS.CURRENT_AUDIOBOOK);
                            setCurrentAudiobook((prev) => (prev?.id === audiobookData.id ? null : prev));
                            setPlaybackType((type) => (type === "audiobook" ? null : type));
                            return;
                        }
                        console.error(
                            "[AudioState] Failed to refresh audiobook progress:",
                            err
                        );
                    });
            } catch { /* ignore parse errors */ }
        }

        // Fetch fresh podcast progress
        const savedPodcast = readStorage(STORAGE_KEYS.CURRENT_PODCAST);
        if (savedPodcast) {
            try {
                const podcastData = JSON.parse(savedPodcast);
                const [podcastId, episodeId] = podcastData.id.split(":");
                if (podcastId && episodeId) {
                    api.getPodcast(podcastId)
                        .then((podcast: { title: string; coverUrl: string; episodes?: Episode[] }) => {
                            const episode = podcast.episodes?.find(
                                (ep: Episode) => ep.id === episodeId
                            );
                            if (episode && episode.progress) {
                                const progress = episode.progress;
                                setCurrentPodcast((prev) =>
                                    prev && prev.id === podcastData.id ? { ...prev, progress } : prev);
                            }
                        })
                        .catch((err: unknown) => {
                            // Unsubscribed, or the podcast was removed. Keeping the id
                            // means refetching a 404 on every single page load and
                            // showing a player for something that is not there any more.
                            if (isGone(err)) {
                                forgetStorage(STORAGE_KEYS.CURRENT_PODCAST);
                                setCurrentPodcast((prev) => (prev?.id === podcastData.id ? null : prev));
                                setPlaybackType((type) => (type === "podcast" ? null : type));
                                return;
                            }
                            console.error(
                                "[AudioState] Failed to refresh podcast progress:",
                                err
                            );
                        });
                }
            } catch { /* ignore parse errors */ }
        }

        // Clear a server-restored item that turns out not to exist, unless
        // something has been queued since: live playback beats a stale restore.
        const clearRestoredPlayback = () => {
            if (queueRef.current.length > 0 || listenerActed()) return;
            setCurrentTrack(null);
            setCurrentAudiobook(null);
            setCurrentPodcast(null);
            setPlaybackType(null);
            setQueue([]);
            setCurrentIndex(0);
        };

        const dropIfGone = (err: unknown) => {
            if (!isGone(err)) {
                restoreFailedRef.current = true;
                return;
            }
            rememberServer(null);
            lastServerUpdatedAtRef.current = null;
            api.clearPlaybackState().catch(() => {});
            clearRestoredPlayback();
        };

        api.getPlaybackState()
            .then(async (serverState) => {
                if (!serverState) return;
                rememberServer(serverState);
                lastServerUpdatedAtRef.current = serverState.updatedAt ?? null;
                serverPositionRef.current = positionOf(serverState);
                let restoringMedia: Promise<unknown> = Promise.resolve();

                if (serverState.playbackType === "track" && serverState.trackId) {
                    restoringMedia = api.getTrack(serverState.trackId)
                        .then((track) => {
                            if (listenerActed()) return;
                            setCurrentTrack(track);
                            setPlaybackType("track");
                            setCurrentAudiobook(null);
                            setCurrentPodcast(null);
                            // Continue where this or another device got to.
                            const position = positionOf(serverState);
                            if (position > 0) takeOverPosition(serverState.trackId, position);
                        })
                        .catch(dropIfGone);
                } else if (serverState.playbackType === "audiobook" && serverState.audiobookId) {
                    restoringMedia = api.getAudiobook(serverState.audiobookId)
                        .then((audiobook) => {
                            if (listenerActed()) return;
                            setCurrentAudiobook(audiobook);
                            setPlaybackType("audiobook");
                            setCurrentTrack(null);
                            setCurrentPodcast(null);
                        })
                        .catch(dropIfGone);
                } else if (serverState.playbackType === "podcast" && serverState.podcastId) {
                    const [podcastId, episodeId] = serverState.podcastId.split(":");
                    restoringMedia = api.getPodcast(podcastId)
                        .then((podcast: { title: string; coverUrl: string; episodes?: Episode[] }) => {
                            const episode = podcast.episodes?.find((ep: Episode) => ep.id === episodeId);
                            if (episode && !listenerActed()) {
                                setCurrentPodcast({
                                    id: serverState.podcastId,
                                    title: episode.title,
                                    podcastTitle: podcast.title,
                                    coverUrl: podcast.coverUrl,
                                    duration: episode.duration,
                                    progress: episode.progress,
                                });
                                setPlaybackType("podcast");
                                setCurrentTrack(null);
                                setCurrentAudiobook(null);
                            }
                        })
                        .catch(dropIfGone);
                }

                if (serverState.queue) {
                    setQueue((prev) => (prev.length > 0 ? prev : serverState.queue));
                }
                if (serverState.currentIndex !== undefined) {
                    setCurrentIndex((prev) =>
                        queueRef.current.length === 0 ? serverState.currentIndex! : prev,
                    );
                }
                if (serverState.isShuffle !== undefined && !listenerActed()) setIsShuffle(serverState.isShuffle);
                await restoringMedia;
            })
            .catch(() => {
                restoreFailedRef.current = true;
            })
            .finally(() => setRestoreSettled(true));
    }, [rememberServer, takeOverPosition]);

    // Save state to localStorage whenever it changes (debounced)
    useEffect(() => {
        if (!isHydrated || typeof window === "undefined") return;

        const timeoutId = setTimeout(() => {
            try {
                if (currentAudiobook) {
                    localStorage.setItem(
                        STORAGE_KEYS.CURRENT_AUDIOBOOK,
                        JSON.stringify(currentAudiobook)
                    );
                } else {
                    localStorage.removeItem(STORAGE_KEYS.CURRENT_AUDIOBOOK);
                }
                if (currentPodcast) {
                    localStorage.setItem(
                        STORAGE_KEYS.CURRENT_PODCAST,
                        JSON.stringify(currentPodcast)
                    );
                } else {
                    localStorage.removeItem(STORAGE_KEYS.CURRENT_PODCAST);
                }
                if (playbackType) {
                    localStorage.setItem(STORAGE_KEYS.PLAYBACK_TYPE, playbackType);
                } else {
                    localStorage.removeItem(STORAGE_KEYS.PLAYBACK_TYPE);
                }
                // The queue is not written here: it lives on the server
                // (`PlaybackState.queue`), and a large queue in this try/catch would
                // exceed the storage quota and take the other keys down with it.
                localStorage.setItem(
                    STORAGE_KEYS.CURRENT_INDEX,
                    currentIndex.toString()
                );
                localStorage.setItem(STORAGE_KEYS.IS_SHUFFLE, isShuffle.toString());
                localStorage.setItem(STORAGE_KEYS.REPEAT_MODE, repeatMode);
                if (podcastEpisodeQueue) {
                    localStorage.setItem(
                        STORAGE_KEYS.PODCAST_EPISODE_QUEUE,
                        JSON.stringify(podcastEpisodeQueue)
                    );
                } else {
                    localStorage.removeItem(STORAGE_KEYS.PODCAST_EPISODE_QUEUE);
                }
                localStorage.setItem(STORAGE_KEYS.PLAYER_MODE, playerMode);
                localStorage.setItem(STORAGE_KEYS.VOLUME, volume.toString());
                localStorage.setItem(STORAGE_KEYS.IS_MUTED, isMuted.toString());
            } catch (error) {
                console.error("[AudioState] Failed to save state:", error);
            }
        }, 500);

        return () => clearTimeout(timeoutId);
    }, [
        currentAudiobook,
        currentPodcast,
        playbackType,
        queue,
        currentIndex,
        isShuffle,
        repeatMode,
        podcastEpisodeQueue,
        playerMode,
        volume,
        isMuted,
        isHydrated,
    ]);

    useEffect(() => {
        if (!isHydrated || !restoreSettled) return;
        if (!playbackType) {
            localSyncRef.current = null;
            return;
        }
        const failedRestore = restoreFailedRef.current;
        restoreFailedRef.current = false;
        const listenerChose =
            (currentTrack?.id ?? currentAudiobook?.id ?? currentPodcast?.id ?? null) !== storedMediaRef.current;

        const limitedQueue = queue.slice(0, queueLimitRef.current);
        const adjustedIndex = Math.min(currentIndex, (limitedQueue.length || 1) - 1);
        const state = {
            playbackType,
            trackId: currentTrack?.id ?? null,
            audiobookId: currentAudiobook?.id ?? null,
            podcastId: currentPodcast?.id ?? null,
            queue: limitedQueue,
            currentIndex: adjustedIndex,
            isShuffle,
        };
        localSyncRef.current = toSyncState(state);
        if (failedRestore && !listenerChose) rememberServer(state);

        const timeoutId = setTimeout(() => { void saveNow(); }, 1000);
        return () => clearTimeout(timeoutId);
    }, [
        isHydrated, restoreSettled, playbackType,
        currentTrack?.id, currentAudiobook?.id, currentPodcast?.id,
        queue, currentIndex, isShuffle, rememberServer, saveNow,
    ]);
    // Poll server for changes from other devices (pauses when tab is hidden)
    useEffect(() => {
        if (!isHydrated) return;
        if (typeof document === "undefined") return;

        let isAuthenticated = true;
        let mounted = true;
        let isVisible = !document.hidden;

        // Handle visibility changes to save battery/resources
        const handleVisibilityChange = () => {
            isVisible = !document.hidden;
        };
        document.addEventListener("visibilitychange", handleVisibilityChange);

        // Applies another device's saved state here.
        const applyRemote = async (serverState: ApiState) => {
            const serverMediaId = serverState.trackId || serverState.audiobookId || serverState.podcastId;
            const currentMediaId = currentTrack?.id || currentAudiobook?.id || currentPodcast?.id;

            if (!serverMediaId && !serverState.queue?.length) {
                setCurrentTrack(null);
                setCurrentAudiobook(null);
                setCurrentPodcast(null);
                setPlaybackType(null);
                setQueue([]);
                setCurrentIndex(0);
                controller?.pause();
                rememberServer(serverState);
                lastServerUpdatedAtRef.current = serverState.updatedAt ?? null;
                serverPositionRef.current = null;
                return;
            }

            const mediaChanged = serverMediaId !== currentMediaId || serverState.playbackType !== playbackType;
            if (mediaChanged) {
                if (serverState.playbackType === "track" && serverState.trackId) {
                    try {
                        const track = await api.getTrack(serverState.trackId);
                        if (!mounted) return;
                        setCurrentTrack(track);
                        setPlaybackType("track");
                        setCurrentAudiobook(null);
                        setCurrentPodcast(null);
                    } catch (err) {
                        if (mounted && isGone(err)) {
                            rememberServer(null);
                            lastServerUpdatedAtRef.current = null;
                            await api.clearPlaybackState().catch(() => {});
                        }
                        return;
                    }
                } else if (serverState.playbackType === "audiobook" && serverState.audiobookId) {
                    const audiobook = await api.getAudiobook(serverState.audiobookId);
                    if (!mounted) return;
                    setCurrentAudiobook(audiobook);
                    setPlaybackType("audiobook");
                    setCurrentTrack(null);
                    setCurrentPodcast(null);
                } else if (serverState.playbackType === "podcast" && serverState.podcastId) {
                    const [podcastId, episodeId] = serverState.podcastId.split(":");
                    const podcast: { title: string; coverUrl: string; episodes?: Episode[] } = await api.getPodcast(podcastId);
                    if (!mounted) return;
                    const episode = podcast.episodes?.find((ep: Episode) => ep.id === episodeId);
                    if (episode) {
                        setCurrentPodcast({
                            id: serverState.podcastId,
                            title: episode.title,
                            podcastTitle: podcast.title,
                            coverUrl: podcast.coverUrl,
                            duration: episode.duration,
                            progress: episode.progress,
                        });
                        setPlaybackType("podcast");
                        setCurrentTrack(null);
                        setCurrentAudiobook(null);
                    }
                }
            }

            if (!mounted) return;
            // The element still holds this device's old media. Unload it, so the
            // next Play here loads what the other device chose instead of
            // playing the old item under the new title.
            if (mediaChanged && controller?.getState().currentSrc) controller.cleanup();
            // Queue-only changes also sync: the media ID may not have changed.
            const queueChanged = JSON.stringify(serverState.queue || []) !== JSON.stringify(queueRef.current);
            if (queueChanged) {
                setQueue(serverState.queue || []);
                // The old shuffle order belongs to the old queue; the controls rebuild it.
                setShuffleIndices([]);
                setIsShuffle(serverState.isShuffle || false);
            }
            // A skip on the other device changes the track; follow its index then.
            // The index alone is never applied while the same track keeps playing
            // here, so a stale echo cannot move this device's queue position.
            const index = serverState.currentIndex;
            if (
                (mediaChanged || queueChanged) &&
                typeof index === "number" &&
                (serverState.playbackType !== "track" || serverState.queue?.[index]?.id === serverState.trackId)
            ) {
                setCurrentIndex(index);
            }
            // The place inside the track. With another track it always applies
            // (also the start: the playhead still shows the old track's time).
            // With the same track only when another device moved it, so a state
            // this device wrote itself never pulls its own playhead back.
            const position = positionOf(serverState);
            if (
                serverState.playbackType === "track" && serverState.trackId &&
                (mediaChanged || position !== serverPositionRef.current)
            ) {
                takeOverPosition(serverState.trackId, position);
            }
            serverPositionRef.current = position;
            rememberServer(serverState);
            lastServerUpdatedAtRef.current = serverState.updatedAt ?? null;
        };
        applyRemoteRef.current = applyRemote;

        const pollInterval = setInterval(async () => {
            // Skip polling when tab is hidden, unmounted, or not authenticated
            if (!isAuthenticated || !mounted || !isVisible) return;

            try {
                // With the server's timestamp of the last sync, an unchanged state
                // answers with that timestamp only instead of the whole queue.
                const since = lastServerUpdatedAtRef.current;
                const serverState = await api.getPlaybackState(since);
                if (!mounted) return;

                if (!serverState) {
                    // The other device explicitly deleted the playback row. Do not resurrect it
                    // unless this device has a more recent, not-yet-saved change.
                    const settledLocalChange = Date.now() - localChangedAtRef.current.getTime() > 2500;
                    if (serverKnownRef.current !== null && settledLocalChange) {
                        setCurrentTrack(null);
                        setCurrentAudiobook(null);
                        setCurrentPodcast(null);
                        setPlaybackType(null);
                        setQueue([]);
                        setCurrentIndex(0);
                        controller?.pause();
                        rememberServer(null);
                        lastServerUpdatedAtRef.current = null;
                        serverPositionRef.current = null;
                    }
                    return;
                }

                // Unchanged since this device's last sync: compared on server time only.
                if (serverState.unchanged || (since !== null && serverState.updatedAt === since)) return;

                // Another device wrote. A local change the server does not have yet is
                // never undone: it is saved now, and the server's 409 makes the save
                // merge it with the other device's state.
                const local = localSyncRef.current;
                if (local && playbackKey(local, queueLimitRef.current) !== serverKnownRef.current) {
                    void saveNow();
                    return;
                }

                await applyRemote(serverState);
            } catch (err: unknown) {
                if (err instanceof Error && err.message === "Not authenticated") {
                    isAuthenticated = false;
                    clearInterval(pollInterval);
                }
            }
        }, 30000);

        return () => {
            mounted = false;
            if (applyRemoteRef.current === applyRemote) applyRemoteRef.current = null;
            document.removeEventListener(
                "visibilitychange",
                handleVisibilityChange
            );
            clearInterval(pollInterval);
        };
    }, [
        isHydrated,
        controller,
        playbackType,
        currentTrack?.id,
        currentAudiobook?.id,
        currentPodcast?.id,
        rememberServer,
        saveNow,
        takeOverPosition,
    ]);

    // Memoize the context value to prevent unnecessary re-renders
    const value = useMemo(
        () => ({
            currentTrack,
            currentAudiobook,
            currentPodcast,
            playbackType,
            queue,
            currentIndex,
            isShuffle,
            repeatMode,
            shuffleIndices,
            podcastEpisodeQueue,
            playerMode,
            previousPlayerMode,
            volume,
            isMuted,
            activeOperation,
            repeatOneCount,
            takenOverPosition,
            savePosition,
            setCurrentTrack,
            setCurrentAudiobook,
            setCurrentPodcast,
            setPlaybackType: setPlaybackTypeFromListener,
            setQueue,
            setCurrentIndex,
            setIsShuffle,
            setRepeatMode,
            setShuffleIndices,
            setPodcastEpisodeQueue,
            setPlayerMode,
            setPreviousPlayerMode,
            setVolume,
            setIsMuted,
            setRepeatOneCount,
            setActiveOperation,
        }),
        [
            currentTrack,
            currentAudiobook,
            currentPodcast,
            playbackType,
            queue,
            currentIndex,
            isShuffle,
            repeatMode,
            shuffleIndices,
            podcastEpisodeQueue,
            playerMode,
            previousPlayerMode,
            volume,
            isMuted,
            activeOperation,
            repeatOneCount,
            takenOverPosition,
            savePosition,
            setPlaybackTypeFromListener,
        ]
    );

    return (
        <AudioStateContext.Provider value={value}>
            {children}
        </AudioStateContext.Provider>
    );
}

export function useAudioState() {
    const context = useContext(AudioStateContext);
    if (!context) {
        throw new Error("useAudioState must be used within AudioStateProvider");
    }
    return context;
}
