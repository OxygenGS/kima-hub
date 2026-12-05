/**
 * Queue, restore and progress behaviour of the audio providers that only shows
 * across several steps: shuffle after a reload, another device's skip, a restore
 * that resolves after the listener chose something, repeat-one skips, podcast
 * seeking past a wrong RSS duration and progress saves when switching media.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import React, { act, useEffect } from "react";

const server = vi.hoisted(() => ({
    state: null as (Record<string, unknown> & { updatedAt: string }) | null,
    tick: 0,
    saves: [] as Array<Record<string, unknown>>,
    trackDelayMs: 0,
    audiobook: null as unknown,
    audiobookDelayMs: 0,
    podcastProgress: vi.fn(async () => ({})),
    audiobookProgress: vi.fn(async () => ({})),
    startCast: vi.fn(async () => null),
}));

vi.mock("@/lib/api", () => {
    const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
    const named: Record<string, unknown> = {
        getQueueLimit: async () => ({ maxQueueLength: 1000 }),
        getPlaybackState: async (since?: string | null) => {
            if (!server.state) return null;
            if (since && since === server.state.updatedAt) return { unchanged: true, updatedAt: since };
            return JSON.parse(JSON.stringify(server.state));
        },
        getTrack: async (id: string) => {
            if (server.trackDelayMs) await sleep(server.trackDelayMs);
            return { id, title: id, duration: 200, artist: { name: "Artist" }, album: { title: "Album" } };
        },
        savePlaybackState: async (body: Record<string, unknown>) => {
            server.saves.push(body);
            const { baseUpdatedAt: _base, ...fields } = body;
            server.tick += 1;
            server.state = { ...(server.state ?? {}), ...fields, updatedAt: new Date(Date.now() + server.tick).toISOString() };
            return { updatedAt: server.state.updatedAt };
        },
        clearPlaybackState: async () => ({}),
        getAudiobook: async () => {
            if (server.audiobookDelayMs) await sleep(server.audiobookDelayMs);
            return server.audiobook;
        },
        getPodcast: async () => ({ episodes: [] }),
        getStreamUrl: (id: string) => `/api/library/tracks/${id}/stream`,
        getPodcastEpisodeStreamUrl: (p: string, e: string) => `/podcast/${p}/${e}`,
        getAudiobookStreamUrl: (id: string, index: number) => `/audiobook/${id}/${index}`,
        updatePodcastEpisodeProgress: server.podcastProgress,
        updateAudiobookProgress: server.audiobookProgress,
        startCast: server.startCast,
        castMediaBase: () => "http://kima.test",
        getAuthHeader: () => ({}),
        ensureFreshToken: async () => undefined,
        prewarmTrack: async () => undefined,
    };
    const api = new Proxy(named, { get: (target, key: string) => target[key] ?? (async () => null) });
    return { api, getApiBaseUrl: () => "" };
});
vi.mock("@/hooks/usePlayReporting", () => ({ usePlayReporting: () => undefined }));
vi.mock("@/hooks/useLiveReporting", () => ({ upNext: () => [], useLiveReporting: () => undefined }));
vi.mock("@/lib/features-context", () => ({ useFeatures: () => ({ liveReporting: false }) }));

import { LanguageProvider } from "@/lib/i18n/language-context";
import { AudioControllerContext } from "@/lib/audio-controller-context";
import type { AudioController } from "@/lib/audio-controller";
import { AudioStateProvider, useAudioState, type Track } from "@/lib/audio-state-context";
import { AudioPlaybackProvider } from "@/lib/audio-playback-context";
import { AudioControlsProvider, useAudioControls } from "@/lib/audio-controls-context";
import { STORAGE_KEYS } from "@/lib/storage-keys";
import { resetServerCastForTests, setCastStatus } from "@/lib/server-cast";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Handler = (data?: unknown) => void;
function makeController() {
    const handlers = new Map<string, Set<Handler>>();
    const subs = new Set<(snap: unknown) => void>();
    const engine = {
        src: null as string | null,
        time: 0,
        duration: 0,
        on: (event: string, cb: Handler) => {
            if (!handlers.has(event)) handlers.set(event, new Set());
            handlers.get(event)!.add(cb);
        },
        off: (event: string, cb: Handler) => { handlers.get(event)?.delete(cb); },
        subscribe: (fn: (snap: unknown) => void) => { subs.add(fn); return () => { subs.delete(fn); }; },
        emit: (event: string, data?: unknown) => handlers.get(event)?.forEach((cb) => cb(data)),
        status: (status: string) => subs.forEach((fn) => fn({ status, generation: 0 })),
        load: vi.fn((src: string) => { engine.src = src; }),
        play: vi.fn(),
        pause: vi.fn(),
        seek: vi.fn(),
        cleanup: vi.fn(() => { engine.src = null; }),
        setVolume: vi.fn(),
        setPlaybackRate: vi.fn(),
        setMuted: vi.fn(),
        notifyForeground: vi.fn(),
        clearExpectedNext: vi.fn(),
        setExpectedNext: vi.fn(),
        preloadNext: vi.fn(),
        prepareDjTiming: vi.fn(),
        prepareAutoTransition: vi.fn(),
        setLoudnessLoader: vi.fn(),
        getState: () => ({ currentSrc: engine.src, volume: 1, isMuted: false }),
        getSnapshot: () => ({ generation: 0, currentTime: engine.time }),
        isPlaying: () => false,
        isTransitioning: false,
        getCurrentTime: () => engine.time,
        getDuration: () => engine.duration,
    };
    return engine;
}

const probe = {} as { controls: ReturnType<typeof useAudioControls>; state: ReturnType<typeof useAudioState> };
function Probe() {
    const controls = useAudioControls();
    const state = useAudioState();
    useEffect(() => {
        probe.controls = controls;
        probe.state = state;
    });
    return null;
}

const t = (id: string, duration = 200): Track => ({ id, title: id, duration, artist: { id: "ar", name: "Artist" }, album: { id: "al", title: "Album" } });
const wait = (ms: number) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });

let container: HTMLDivElement;
let root: Root;
let engine: ReturnType<typeof makeController>;
let pollTick: () => unknown = () => undefined;

async function open(settle = 1500) {
    const realSetInterval = globalThis.setInterval;
    vi.spyOn(globalThis, "setInterval").mockImplementation(((fn: () => unknown, ms: number) => {
        if (ms === 30000) pollTick = fn;
        return realSetInterval(() => undefined, 1_000_000);
    }) as typeof setInterval);
    engine = makeController();
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    await act(async () => {
        root.render(
            <LanguageProvider>
                <AudioControllerContext.Provider value={engine as unknown as AudioController}>
                    <AudioStateProvider>
                        <AudioPlaybackProvider>
                            <AudioControlsProvider>
                                <Probe />
                            </AudioControlsProvider>
                        </AudioPlaybackProvider>
                    </AudioStateProvider>
                </AudioControllerContext.Provider>
            </LanguageProvider>,
        );
    });
    if (settle) await wait(settle);
}

async function poll() {
    await act(async () => { await pollTick(); });
    await wait(50);
}

beforeEach(() => {
    localStorage.clear();
    resetServerCastForTests();
    server.saves = [];
    server.tick = 0;
    server.trackDelayMs = 0;
    server.audiobook = null;
    server.audiobookDelayMs = 0;
    server.podcastProgress.mockClear();
    server.audiobookProgress.mockClear();
    server.startCast.mockClear();
    server.state = {
        playbackType: "track", trackId: "a", audiobookId: null, podcastId: null,
        queue: [t("a"), t("b"), t("c")], currentIndex: 0, isShuffle: false,
        updatedAt: new Date(Date.now() - 60_000).toISOString(),
    };
});

afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.restoreAllMocks();
});

describe("shuffle restored without its order", () => {
    it("rebuilds the order, so Next advances instead of pausing", async () => {
        server.state = { ...server.state!, isShuffle: true };
        await open();
        expect(probe.state.isShuffle).toBe(true);
        expect([...probe.state.shuffleIndices].sort()).toEqual([0, 1, 2]);
        expect(probe.state.shuffleIndices[0]).toBe(0);
        await act(async () => probe.controls.next());
        expect(probe.state.currentIndex).not.toBe(0);
        expect(engine.load).toHaveBeenCalled();
        expect(engine.pause).not.toHaveBeenCalled();
    });
});

describe("another device's skip", () => {
    it("moves the index with the track, unloads the old audio and does not write the old index back", async () => {
        await open();
        engine.src = "/api/library/tracks/a/stream"; // this device had loaded track a
        server.tick += 1;
        server.state = { ...server.state!, trackId: "c", currentIndex: 2, updatedAt: new Date(Date.now() + 5000).toISOString() };
        await poll();
        expect(probe.state.currentTrack?.id).toBe("c");
        expect(probe.state.currentIndex).toBe(2);
        expect(engine.cleanup).toHaveBeenCalled();
        await wait(1500);
        expect(server.state?.currentIndex).toBe(2);
    });
});

describe("a server state with the same track", () => {
    it("does not move this device's queue position", async () => {
        await open();
        server.tick += 1;
        server.state = { ...server.state!, currentIndex: 1, updatedAt: new Date(Date.now() + 5000).toISOString() };
        await poll();
        expect(probe.state.currentTrack?.id).toBe("a");
        expect(probe.state.currentIndex).toBe(0);
    });
});

describe("restore resolving after the listener chose", () => {
    it("keeps what the listener started", async () => {
        server.trackDelayMs = 300;
        await open(0);
        await act(async () => probe.controls.playTracks([t("x"), t("y")], 0));
        await wait(600);
        expect(probe.state.currentTrack?.id).toBe("x");
        expect(probe.state.playbackType).toBe("track");
    });
});

describe("repeat one", () => {
    it("Next skips on the first press", async () => {
        await open();
        await act(async () => { probe.controls.toggleRepeat(); });
        await act(async () => { probe.controls.toggleRepeat(); });
        expect(probe.state.repeatMode).toBe("one");
        await act(async () => probe.controls.next());
        expect(probe.state.currentIndex).toBe(1);
        expect(probe.state.currentTrack?.id).toBe("b");
    });
});

describe("podcasts", () => {
    const episode = (id: string, duration: number) => ({
        id: `p1:${id}`, title: id, podcastTitle: "Show", coverUrl: null, duration, progress: null,
    });

    it("seeks past a too-short RSS duration up to the loaded episode's real length", async () => {
        server.state = null;
        await open();
        await act(async () => probe.controls.playPodcast(episode("e1", 1800)));
        engine.duration = 3600;
        await act(async () => probe.controls.seek(2700));
        expect(engine.seek).toHaveBeenLastCalledWith(2700);
    });

    it("saves the outgoing episode's position when another one starts", async () => {
        server.state = null;
        await open();
        await act(async () => probe.controls.playPodcast(episode("e1", 1800)));
        engine.time = 100;
        await act(async () => probe.controls.playPodcast(episode("e2", 1800)));
        expect(server.podcastProgress).toHaveBeenCalledWith("p1", "e1", 100, 1800, false);
    });

    it("saves the first pause of the next episode after an automatic advance", async () => {
        server.state = null;
        await open();
        const next = { id: "e2", title: "e2", duration: 1800, progress: null };
        await act(async () => probe.state.setPodcastEpisodeQueue([{ id: "e1" }, next] as never));
        await act(async () => probe.controls.playPodcast(episode("e1", 1800)));
        engine.time = 1800;
        engine.duration = 1800;
        await act(async () => { engine.emit("ended"); });
        expect(server.podcastProgress).toHaveBeenCalledWith("p1", "e1", 1800, 1800, true);
        expect(probe.state.currentPodcast?.id).toBe("p1:e2");
        await act(async () => { engine.status("loading"); });
        server.podcastProgress.mockClear();
        engine.time = 50;
        await act(async () => { engine.status("paused"); });
        expect(server.podcastProgress).toHaveBeenCalledWith("p1", "e2", 50, 1800, false);
    });
});

describe("audiobooks", () => {
    const book = {
        id: "b1", title: "Book", author: "Author", coverUrl: null, duration: 1000, trackCount: 2,
        tracks: [{ index: 1, startOffset: 0, duration: 400 }, { index: 2, startOffset: 400, duration: 600 }],
        progress: { currentTime: 100, progress: 10, isFinished: false, lastPlayedAt: new Date() },
    };

    it("a seek before the first Play after a reload is where playback starts", async () => {
        server.state = null;
        localStorage.setItem(STORAGE_KEYS.CURRENT_AUDIOBOOK, JSON.stringify(book));
        localStorage.setItem(STORAGE_KEYS.PLAYBACK_TYPE, "audiobook");
        await open();
        await act(async () => probe.controls.seek(500));
        expect(probe.state.currentAudiobook?.progress?.currentTime).toBe(500);
        await act(async () => { await probe.controls.resume(); });
        expect(engine.load).toHaveBeenLastCalledWith("/audiobook/b1/2", { seekTo: 100 });
    });

    it("does not save a position for a restored book that was never loaded", async () => {
        server.state = null;
        localStorage.setItem(STORAGE_KEYS.CURRENT_AUDIOBOOK, JSON.stringify({ ...book, trackIndex: 2, trackOffset: 400 }));
        localStorage.setItem(STORAGE_KEYS.PLAYBACK_TYPE, "audiobook");
        await open();
        await act(async () => probe.controls.playTracks([t("x")], 0));
        expect(server.audiobookProgress).not.toHaveBeenCalled();
    });

    it("a book that opens after the listener picked a song does not replace the song", async () => {
        server.state = null;
        server.audiobookDelayMs = 300;
        server.audiobook = { tracks: book.tracks };
        await open();
        await act(async () => probe.controls.playAudiobook({ ...book, tracks: undefined }));
        await act(async () => probe.controls.playTracks([t("x")], 0));
        await wait(600);
        expect(probe.state.playbackType).toBe("track");
        expect(probe.state.currentTrack?.id).toBe("x");
        expect(engine.load).toHaveBeenLastCalledWith("/api/library/tracks/x/stream", expect.anything());
    });
});

describe("casting", () => {
    it("the first song added to an empty queue goes to the speaker", async () => {
        server.state = null;
        await open();
        setCastStatus({
            active: true, device: { id: "lan:1", name: "Soundbar" }, state: "PLAYING", index: 0, queueLength: 1,
            track: null, position: 0, volume: 0.5, muted: false, error: null,
        } as never);
        await act(async () => probe.controls.addToQueue(t("x")));
        expect(server.startCast).toHaveBeenCalled();
        expect(engine.load).not.toHaveBeenCalled();
    });
});
