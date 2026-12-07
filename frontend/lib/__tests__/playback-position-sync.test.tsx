/**
 * The second inside a track is shared with the account's other devices. A page
 * that opens, or a silent device that takes over what another one plays,
 * continues at the saved place. A device that plays keeps its own place and
 * saves it: when it stops, every half minute, and when its tab goes to the
 * background. The place is a small save of its own (no queue) on top of the
 * state this device last saw, and a refused one changes nothing.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import React, { act, useEffect } from "react";

type State = Record<string, unknown> & { updatedAt: string };

// A fake backend with the real route's semantics: partial updates, compare-and-set
// on baseUpdatedAt, `since` answering { unchanged }, timestamps on the server's
// clock, and a save without a position that moves to another item starts it at 0.
const server = vi.hoisted(() => ({
    state: null as (Record<string, unknown> & { updatedAt: string }) | null,
    tick: 0,
    saves: [] as Array<Record<string, unknown>>,
    gets: [] as Array<string | null | undefined>,
    stamp(): string {
        server.tick += 1;
        return new Date(Date.now() + server.tick).toISOString();
    },
}));

vi.mock("@/lib/api", () => {
    const named: Record<string, unknown> = {
        getQueueLimit: async () => ({ maxQueueLength: 1000 }),
        getPlaybackState: async (since?: string | null) => {
            server.gets.push(since);
            if (!server.state) return null;
            if (since && since === server.state.updatedAt) return { unchanged: true, updatedAt: since };
            return JSON.parse(JSON.stringify(server.state));
        },
        getTrack: async (id: string) => ({ id, title: id, duration: 200, artist: { name: "Artist" }, album: { title: "Album" } }),
        savePlaybackState: async (body: Record<string, unknown>) => {
            server.saves.push(body);
            const { baseUpdatedAt, changedBy, ...fields } = body;
            if (baseUpdatedAt && server.state && baseUpdatedAt !== server.state.updatedAt) {
                throw Object.assign(new Error("Playback state changed on another device"), { status: 409 });
            }
            const itemChanged = !!server.state && fields.trackId !== undefined && fields.trackId !== server.state.trackId;
            server.state = {
                position: 0,
                ...(server.state ?? {}),
                ...fields,
                ...(fields.position === undefined && itemChanged ? { position: 0 } : {}),
                ...(changedBy !== undefined ? { changedBy: changedBy || null } : {}),
                updatedAt: server.stamp(),
            };
            const { queue: _queue, ...small } = server.state;
            return small;
        },
        clearPlaybackState: async () => ({}),
        getAudiobook: async () => null,
        getPodcast: async () => ({ episodes: [] }),
        getStreamUrl: (id: string) => `/stream/${id}`,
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
import { AudioStateProvider, useAudioState } from "@/lib/audio-state-context";
import { AudioPlaybackProvider, useAudioPlayback } from "@/lib/audio-playback-context";
import { AudioControlsProvider, useAudioControls } from "@/lib/audio-controls-context";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Listener = (data: unknown) => void;

/** An engine the test drives: it reports a status and time ticks, and remembers what was loaded. */
function fakeEngine() {
    const subscribers = new Set<Listener>();
    const listeners = new Map<string, Set<Listener>>();
    let src: string | null = null;
    let playhead = 0;
    const engine = {
        on: (event: string, fn: Listener) => {
            if (!listeners.has(event)) listeners.set(event, new Set());
            listeners.get(event)!.add(fn);
        },
        off: (event: string, fn: Listener) => { listeners.get(event)?.delete(fn); },
        subscribe: (fn: Listener) => {
            subscribers.add(fn);
            return () => { subscribers.delete(fn); };
        },
        load: vi.fn((url: string) => { src = url; }),
        play: vi.fn(),
        pause: vi.fn(),
        seek: vi.fn((time: number) => { playhead = time; }),
        cleanup: vi.fn(() => { src = null; }),
        setVolume: vi.fn(),
        setPlaybackRate: vi.fn(),
        setMuted: vi.fn(),
        notifyForeground: vi.fn(),
        clearExpectedNext: vi.fn(),
        setExpectedNext: vi.fn(),
        preloadNext: vi.fn(),
        prepareAutoTransition: vi.fn(),
        prepareDjTiming: vi.fn(),
        setLoudnessLoader: vi.fn(),
        getState: () => ({ currentSrc: src, volume: 1, isMuted: false }),
        getSnapshot: () => ({ status: "paused", currentTime: playhead }),
        isPlaying: () => false,
        hasEnded: () => false,
        isTransitioning: () => false,
        getCurrentTime: () => playhead,
        getDuration: () => (src ? 200 : 0),
    };
    return {
        engine,
        controller: engine as unknown as AudioController,
        status: (status: string) => act(async () => {
            subscribers.forEach((fn) => fn({ status, error: null }));
        }),
        time: (time: number) => act(async () => {
            playhead = time;
            listeners.get("timeupdate")?.forEach((fn) => fn({ time }));
        }),
    };
}

const probe = {} as {
    controls: ReturnType<typeof useAudioControls>;
    state: ReturnType<typeof useAudioState>;
    playback: ReturnType<typeof useAudioPlayback>;
};
function Probe() {
    const controls = useAudioControls();
    const state = useAudioState();
    const playback = useAudioPlayback();
    useEffect(() => {
        probe.controls = controls;
        probe.state = state;
        probe.playback = playback;
    });
    return null;
}

const t = (id: string) => ({ id, title: id, duration: 200, artist: { id: "ar", name: "Artist" }, album: { id: "al", title: "Album", coverArt: null } });
const wait = (ms: number) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
const placeSaves = () => server.saves.filter((save) => "position" in save);

let container: HTMLDivElement;
let root: Root;
let pollTick: () => unknown = () => undefined;
let player: ReturnType<typeof fakeEngine>;
let clockAheadMs = 0;

async function open() {
    const realSetInterval = globalThis.setInterval;
    vi.spyOn(globalThis, "setInterval").mockImplementation(((fn: () => unknown, ms: number) => {
        if (ms === 30000) pollTick = fn;
        return realSetInterval(() => undefined, 1_000_000);
    }) as typeof setInterval);
    const realNow = Date.now.bind(Date);
    vi.spyOn(Date, "now").mockImplementation(() => realNow() + clockAheadMs);
    player = fakeEngine();
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    await act(async () => {
        root.render(
            <LanguageProvider>
                <AudioControllerContext.Provider value={player.controller}>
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
    await wait(1500);
}

async function poll() {
    await act(async () => { await pollTick(); });
    await wait(50);
}

/** The listener presses Play: the restored track loads, and the engine reports that it plays. */
async function play() {
    await act(async () => { await probe.controls.resume(); });
    await player.status("loading");
    await player.status("playing");
}

/** Another device saves, stamped on the server's clock. */
function otherDeviceSaves(fields: Record<string, unknown>) {
    server.state = { ...(server.state as State), ...fields, updatedAt: server.stamp() };
}

function hideTab(hidden: boolean) {
    Object.defineProperty(document, "hidden", { configurable: true, get: () => hidden });
    return act(async () => { document.dispatchEvent(new Event("visibilitychange")); });
}

beforeEach(() => {
    localStorage.clear();
    server.saves = [];
    server.gets = [];
    server.tick = 0;
    clockAheadMs = 0;
    server.state = {
        playbackType: "track", trackId: "a", audiobookId: null, podcastId: null,
        queue: [t("a"), t("b")], currentIndex: 0, isShuffle: false, position: 0, changedBy: null,
        updatedAt: new Date(Date.now() - 60_000).toISOString(),
    };
});

afterEach(async () => {
    await hideTab(false);
    act(() => root.unmount());
    container.remove();
    vi.restoreAllMocks();
});

describe("a page that opens", () => {
    it("continues where the account got to, and writes nothing back", async () => {
        (server.state as State).position = 83_000;
        (server.state as State).changedBy = "Phone";
        await open();
        expect(probe.state.currentTrack?.id).toBe("a");
        expect(probe.playback.getCurrentTime()).toBe(83);

        await act(async () => { await probe.controls.resume(); });
        expect(player.engine.load).toHaveBeenCalledWith("/stream/a", expect.objectContaining({ seekTo: 83 }));

        // Nothing moved here yet: also a tab that goes to the background saves nothing.
        await hideTab(true);
        await wait(1500);
        expect(server.saves).toEqual([]);
    });

    it("starts a track again when the saved place is its very end", async () => {
        (server.state as State).position = 199_500;
        await open();
        expect(probe.playback.getCurrentTime()).toBe(0);
        expect(server.saves).toEqual([]);
    });
});

describe("a device that plays", () => {
    it("saves its place when it stops: a small save on top of the state it last saw", async () => {
        (server.state as State).changedBy = "Phone";
        await open();
        const restoredAt = (server.state as State).updatedAt;
        await play();
        await player.time(42.4);
        expect(server.saves).toEqual([]);

        await player.status("paused");
        await wait(50);
        expect(server.saves).toEqual([
            { playbackType: "track", trackId: "a", position: 42_400, changedBy: "", baseUpdatedAt: restoredAt },
        ]);
        // The queue the server had is untouched, and the name of the device that wrote before is gone.
        expect(server.state).toMatchObject({ trackId: "a", position: 42_400, changedBy: null, currentIndex: 0 });
        expect((server.state?.queue as unknown[]).length).toBe(2);

        // The next poll asks about the state this device just saved; nothing changes.
        await poll();
        expect(server.gets.at(-1)).toBe((server.state as State).updatedAt);
        expect(probe.playback.getCurrentTime()).toBe(42.4);
        await wait(1500);
        expect(server.saves).toHaveLength(1);
    });

    it("does not save the end of a track that plays out", async () => {
        await open();
        await play();
        await player.time(199.6);
        // The browser pauses the element just before it reports the end.
        await player.status("paused");
        await wait(50);
        expect(server.saves).toEqual([]);
    });

    it("saves its place every half minute, not with every tick", async () => {
        await open();
        await play();
        await player.time(5);
        clockAheadMs += 20_000;
        await player.time(25);
        expect(server.saves).toEqual([]);

        clockAheadMs += 11_000;
        await player.time(36);
        await wait(50);
        expect(placeSaves().map((save) => save.position)).toEqual([36_000]);

        await player.time(37);
        clockAheadMs += 29_000;
        await player.time(65);
        await wait(50);
        expect(placeSaves()).toHaveLength(1);

        clockAheadMs += 2_000;
        await player.time(67);
        await wait(50);
        expect(placeSaves().map((save) => save.position)).toEqual([36_000, 67_000]);
        // Each save was based on the one before, so none was refused.
        expect(server.state).toMatchObject({ position: 67_000 });
    });

    it("saves its place when the tab goes to the background", async () => {
        await open();
        await play();
        await player.time(15);
        await hideTab(true);
        await wait(50);
        expect(placeSaves().map((save) => save.position)).toEqual([15_000]);

        // Back and away again without having moved: no second save.
        await hideTab(false);
        await hideTab(true);
        await wait(50);
        expect(placeSaves()).toHaveLength(1);
    });

    it("keeps its own place when another device saves one", async () => {
        await open();
        await play();
        await player.time(20);
        otherDeviceSaves({ position: 95_000 });
        await poll();
        expect(probe.playback.getCurrentTime()).toBe(20);
        expect(player.engine.seek).not.toHaveBeenCalled();

        // Stopping later does not jump to the other device's place either.
        await player.status("paused");
        await wait(50);
        expect(probe.playback.getCurrentTime()).toBe(20);
        expect(server.state).toMatchObject({ position: 20_000 });
    });

    it("sends a new track first and its place after, when it stops right after choosing", async () => {
        await open();
        await play();
        await player.time(50);
        await act(async () => probe.controls.playTracks([t("x") as never, t("y") as never], 0));
        await player.status("loading");
        await player.status("playing");
        // A tick right after the jump to the new track is still the old element's.
        await wait(400);
        await player.time(3);
        // Stopped before the new track was saved (that waits a second for more changes).
        expect(server.saves).toEqual([]);
        await player.status("paused");
        await wait(1500);

        expect(server.saves).toHaveLength(2);
        expect(server.saves[0]).toMatchObject({ trackId: "x" });
        expect(server.saves[0]).not.toHaveProperty("position");
        expect(server.saves[1]).toEqual({
            playbackType: "track", trackId: "x", position: 3_000, changedBy: "",
            baseUpdatedAt: expect.any(String),
        });
        expect(server.state).toMatchObject({ trackId: "x", position: 3_000 });
    });

    it("loses nothing but that one save when another device was ahead of it", async () => {
        await open();
        await play();
        await player.time(30);
        otherDeviceSaves({ isShuffle: true });
        const theirs = (server.state as State).updatedAt;

        await player.status("paused");
        await wait(50);
        // Refused: the server still holds the other device's state.
        expect(placeSaves()).toHaveLength(1);
        expect((server.state as State).updatedAt).toBe(theirs);
        expect(server.state).toMatchObject({ position: 0, isShuffle: true });
        expect(probe.state.currentTrack?.id).toBe("a");
        expect(probe.playback.getCurrentTime()).toBe(30);

        // Their state arrives with the poll; the place here stays.
        await poll();
        await wait(1500);
        expect(probe.playback.getCurrentTime()).toBe(30);
        expect(server.saves).toHaveLength(1);
    });
});

describe("a silent device", () => {
    it("takes over another device's track at that device's place", async () => {
        await open();
        otherDeviceSaves({ trackId: "c", queue: [t("c"), t("d")], currentIndex: 0, position: 65_000 });
        await poll();
        expect(probe.state.currentTrack?.id).toBe("c");
        expect(probe.playback.getCurrentTime()).toBe(65);

        await act(async () => { await probe.controls.resume(); });
        expect(player.engine.load).toHaveBeenCalledWith("/stream/c", expect.objectContaining({ seekTo: 65 }));
        await wait(1500);
        expect(server.saves).toEqual([]);
    });

    it("starts another device's new track at its beginning, not at the old track's time", async () => {
        await open();
        await play();
        await player.time(120);
        await player.status("paused");
        await wait(50);
        otherDeviceSaves({ trackId: "c", queue: [t("c"), t("d")], currentIndex: 0, position: 0 });
        await poll();
        expect(probe.state.currentTrack?.id).toBe("c");
        expect(probe.playback.getCurrentTime()).toBe(0);
    });

    it("follows another device that plays on in the track loaded here", async () => {
        await open();
        await play();
        await player.time(20);
        await player.status("paused");
        await wait(50);
        otherDeviceSaves({ position: 95_000 });
        await poll();
        expect(probe.playback.getCurrentTime()).toBe(95);
        expect(player.engine.seek).toHaveBeenCalledWith(95);
        expect(placeSaves()).toHaveLength(1);
    });

    it("is not pulled back to the place it saved itself", async () => {
        await open();
        await play();
        await player.time(20);
        await player.status("paused");
        await wait(50);
        expect(server.state).toMatchObject({ position: 20_000 });

        // The listener drags the seek bar while paused; then another device changes something else.
        await wait(400);
        await act(async () => probe.controls.seek(100));
        expect(probe.playback.getCurrentTime()).toBe(100);
        otherDeviceSaves({ isShuffle: true });
        await poll();
        expect(probe.playback.getCurrentTime()).toBe(100);
    });
});
