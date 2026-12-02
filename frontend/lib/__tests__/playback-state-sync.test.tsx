/**
 * Cross-device playback sync compares only the server's own timestamps, so a
 * device clock that is minutes off neither misses another device's change nor
 * overwrites a newer local one. A save based on a state another device has
 * replaced is refused (409) and merged. Polls and saves do not move the queue
 * when it did not change.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import React, { act, useEffect } from "react";

type State = Record<string, unknown> & { updatedAt: string };

// A fake backend with the real route's semantics: partial updates, compare-and-set
// on baseUpdatedAt, `since` answering { unchanged } and timestamps on the server's clock.
const server = vi.hoisted(() => ({
    state: null as (Record<string, unknown> & { updatedAt: string }) | null,
    clockOffsetMs: 0,
    tick: 0,
    saves: [] as Array<Record<string, unknown>>,
    gets: [] as Array<string | null | undefined>,
    stamp(): string {
        server.tick += 1;
        return new Date(Date.now() + server.clockOffsetMs + server.tick).toISOString();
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
            const { baseUpdatedAt, ...fields } = body;
            if (baseUpdatedAt && server.state && baseUpdatedAt !== server.state.updatedAt) {
                throw Object.assign(new Error("Playback state changed on another device"), { status: 409 });
            }
            server.state = { ...(server.state ?? {}), ...fields, updatedAt: server.stamp() };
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
import { AudioPlaybackProvider } from "@/lib/audio-playback-context";
import { AudioControlsProvider, useAudioControls } from "@/lib/audio-controls-context";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function fakeController(): AudioController {
    const engine = {
        on: () => undefined,
        off: () => undefined,
        subscribe: () => () => undefined,
        load: vi.fn(),
        play: vi.fn(),
        pause: vi.fn(),
        seek: vi.fn(),
        setVolume: vi.fn(),
        setPlaybackRate: vi.fn(),
        setMuted: vi.fn(),
        notifyForeground: vi.fn(),
        clearExpectedNext: vi.fn(),
        setLoudnessLoader: vi.fn(),
        getState: () => ({ currentSrc: null, volume: 1, isMuted: false }),
        isPlaying: () => false,
        hasEnded: () => false,
        isTransitioning: () => false,
        getCurrentTime: () => 0,
        getDuration: () => 0,
    };
    return engine as unknown as AudioController;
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

const t = (id: string) => ({ id, title: id, duration: 200, artist: { id: "ar", name: "Artist" }, album: { id: "al", title: "Album", coverArt: null } });
const wait = (ms: number) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
const ids = (queue: unknown) => (queue as Array<{ id: string }> | undefined)?.map((track) => track.id);

let container: HTMLDivElement;
let root: Root;
let pollTick: () => unknown = () => undefined;

async function open() {
    const realSetInterval = globalThis.setInterval;
    vi.spyOn(globalThis, "setInterval").mockImplementation(((fn: () => unknown, ms: number) => {
        if (ms === 30000) pollTick = fn;
        return realSetInterval(() => undefined, 1_000_000);
    }) as typeof setInterval);
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    await act(async () => {
        root.render(
            <LanguageProvider>
                <AudioControllerContext.Provider value={fakeController()}>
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

/** Another device saves, stamped on the server's clock. */
function otherDeviceSaves(fields: Record<string, unknown>) {
    server.state = { ...(server.state as State), ...fields, updatedAt: server.stamp() };
}

beforeEach(() => {
    localStorage.clear();
    server.saves = [];
    server.gets = [];
    server.tick = 0;
    server.clockOffsetMs = 0;
    server.state = {
        playbackType: "track", trackId: "a", audiobookId: null, podcastId: null,
        queue: [t("a"), t("b")], currentIndex: 0, isShuffle: false,
        updatedAt: new Date(Date.now() - 60_000).toISOString(),
    };
});

afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.restoreAllMocks();
});

describe("device clock skew", () => {
    it("applies another device's change although the server clock is 5 minutes behind", async () => {
        server.clockOffsetMs = -5 * 60_000;
        await open();
        expect(probe.state.currentTrack?.id).toBe("a");
        otherDeviceSaves({ trackId: "c", queue: [t("c"), t("d")], currentIndex: 0 });
        await poll();
        expect(probe.state.currentTrack?.id).toBe("c");
        expect(ids(probe.state.queue)).toEqual(["c", "d"]);
        // Nothing is written back.
        await wait(1500);
        expect(server.saves).toEqual([]);
    });

    it("keeps a newer local change although the server clock is 5 minutes ahead, and merges it", async () => {
        server.clockOffsetMs = 5 * 60_000;
        await open();
        // Another device replaces the queue; then this listener turns shuffle on.
        otherDeviceSaves({ trackId: "c", queue: [t("c"), t("d")], currentIndex: 0 });
        await act(async () => probe.controls.toggleShuffle());
        await wait(1500);
        await poll();
        await wait(1500);
        // The stale save was refused, then merged: their queue, this device's shuffle.
        expect(probe.state.isShuffle).toBe(true);
        expect(probe.state.currentTrack?.id).toBe("c");
        expect(ids(probe.state.queue)).toEqual(["c", "d"]);
        expect(server.state).toMatchObject({ trackId: "c", isShuffle: true });
        expect(ids(server.state?.queue)).toEqual(["c", "d"]);
        // The resolving save did not re-send the queue the server already had.
        expect(server.saves.at(-1)).not.toHaveProperty("queue");
    });
});

describe("conflicting writes (409)", () => {
    it("a local queue change wins over the other device's queue, the other device's shuffle is kept", async () => {
        await open();
        otherDeviceSaves({ isShuffle: true });
        await act(async () => probe.controls.playTracks([t("x") as never, t("y") as never], 0));
        await wait(1500);
        await wait(500);
        expect(server.saves.length).toBeGreaterThanOrEqual(2);
        expect(server.saves[0]).toHaveProperty("baseUpdatedAt");
        expect(server.state).toMatchObject({ trackId: "x", isShuffle: true });
        expect(ids(server.state?.queue)).toEqual(["x", "y"]);
        expect(probe.state.isShuffle).toBe(true);
        expect(probe.state.currentTrack?.id).toBe("x");
    });
});

describe("bytes per poll and save", () => {
    it("polls with the server's timestamp and sends a save without the unchanged queue", async () => {
        await open();
        const restoredAt = (server.state as State).updatedAt;
        await poll();
        expect(server.gets.at(-1)).toBe(restoredAt);
        expect(probe.state.currentTrack?.id).toBe("a");

        await act(async () => probe.controls.toggleShuffle());
        await wait(1500);
        expect(server.saves).toHaveLength(1);
        expect(server.saves[0]).not.toHaveProperty("queue");
        expect(server.saves[0]).toMatchObject({ isShuffle: true, baseUpdatedAt: restoredAt, currentIndex: 0 });

        // The next poll asks about the state this device just saved; nothing changes.
        await poll();
        expect(server.gets.at(-1)).toBe((server.state as State).updatedAt);
        expect(server.saves).toHaveLength(1);
    });
});
