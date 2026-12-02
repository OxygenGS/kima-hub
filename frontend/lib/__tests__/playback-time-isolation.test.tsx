/**
 * The playhead ticks about four times a second. Only components that show the
 * time may re-render on a tick: pages that ask whether something is playing, and
 * every useAudioControls consumer, stay still, and the controller's listeners are
 * not re-attached per tick.
 */
import { it, expect, vi } from "vitest";
import { createRoot } from "react-dom/client";
import React, { act, useEffect } from "react";

vi.mock("@/lib/api", () => {
    const named: Record<string, unknown> = {
        getQueueLimit: async () => ({ maxQueueLength: 1000 }),
        getPlaybackState: async () => null,
        savePlaybackState: async () => ({ updatedAt: new Date().toISOString() }),
        clearPlaybackState: async () => ({}),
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
import { AudioStateProvider } from "@/lib/audio-state-context";
import { AudioPlaybackProvider, useAudioPlayback, usePlaybackTime } from "@/lib/audio-playback-context";
import { AudioControlsProvider, useAudioControls } from "@/lib/audio-controls-context";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const handlers: Record<string, Set<(d: unknown) => void>> = {};
const subscriptionCalls = { on: 0, off: 0 };

function fakeController(): AudioController {
    const engine = {
        on: (e: string, h: (d: unknown) => void) => { subscriptionCalls.on++; (handlers[e] ??= new Set()).add(h); },
        off: (e: string, h: (d: unknown) => void) => { subscriptionCalls.off++; handlers[e]?.delete(h); },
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

const counts = { controls: 0, isPlayingOnly: 0, time: 0, controlsIdentity: new Set<unknown>() };
const seen = {
    lastShownTime: -1,
    readNow: null as (() => number) | null,
    seekTo: null as ((time: number) => void) | null,
};

// Each probe counts its commits: an effect without dependencies runs once per render that commits.
function ControlsConsumer() {
    const controls = useAudioControls();
    useEffect(() => {
        counts.controls++;
        counts.controlsIdentity.add(controls);
    });
    return null;
}
function PageLike() {
    const { isPlaying, getCurrentTime } = useAudioPlayback();
    useEffect(() => {
        seen.readNow = getCurrentTime;
        counts.isPlayingOnly++;
    });
    return <span>{String(isPlaying)}</span>;
}
function TimeReader() {
    const time = usePlaybackTime();
    useEffect(() => {
        seen.lastShownTime = time;
        counts.time++;
    });
    return null;
}

it("40 time ticks re-render only time readers, keep the controls value and listeners", async () => {
    localStorage.clear();
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    await act(async () => {
        root.render(
            <LanguageProvider>
                <AudioControllerContext.Provider value={fakeController()}>
                    <AudioStateProvider>
                        <AudioPlaybackProvider>
                            <AudioControlsProvider>
                                <ControlsConsumer />
                                <PageLike />
                                <TimeReader />
                            </AudioControlsProvider>
                        </AudioPlaybackProvider>
                    </AudioStateProvider>
                </AudioControllerContext.Provider>
            </LanguageProvider>,
        );
    });
    await act(async () => { await new Promise((r) => setTimeout(r, 400)); });

    const before = {
        controls: counts.controls,
        page: counts.isPlayingOnly,
        time: counts.time,
        ids: counts.controlsIdentity.size,
        on: subscriptionCalls.on,
        off: subscriptionCalls.off,
    };
    expect(handlers["timeupdate"]?.size).toBeGreaterThan(0);

    for (let i = 1; i <= 40; i++) {
        await act(async () => { handlers["timeupdate"]?.forEach((h) => h({ time: i * 0.25 })); });
    }

    expect(counts.isPlayingOnly - before.page).toBe(0);
    expect(counts.controls - before.controls).toBe(0);
    expect(counts.controlsIdentity.size - before.ids).toBe(0);
    // No ended/gapless/canplay listener is re-attached per tick.
    expect(subscriptionCalls.on - before.on).toBe(0);
    expect(subscriptionCalls.off - before.off).toBe(0);
    // The time itself still flows to the components that show it.
    expect(counts.time - before.time).toBe(40);
    expect(seen.lastShownTime).toBe(10);
    expect(seen.readNow?.()).toBe(10);

    act(() => root.unmount());
    container.remove();
});

it("the lock screen position is pushed on duration change and seek, not on every time tick", async () => {
    const setPositionState = vi.fn();
    const mediaSession = {
        metadata: null as unknown,
        playbackState: "none",
        setActionHandler: vi.fn(),
        setPositionState,
    };
    Object.defineProperty(navigator, "mediaSession", { value: mediaSession, configurable: true });
    const { useMediaSession } = await import("@/hooks/useMediaSession");
    function Handler() {
        useMediaSession();
        const { setCurrentTime } = useAudioPlayback();
        useEffect(() => { seen.seekTo = setCurrentTime; });
        return null;
    }
    for (const key of Object.keys(handlers)) handlers[key].clear();
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    await act(async () => {
        root.render(
            <LanguageProvider>
                <AudioControllerContext.Provider value={fakeController()}>
                    <AudioStateProvider>
                        <AudioPlaybackProvider>
                            <AudioControlsProvider>
                                <Handler />
                            </AudioControlsProvider>
                        </AudioPlaybackProvider>
                    </AudioStateProvider>
                </AudioControllerContext.Provider>
            </LanguageProvider>,
        );
    });
    await act(async () => { handlers["canplay"]?.forEach((h) => h({ duration: 200 })); });
    const afterDuration = setPositionState.mock.calls.length;
    expect(afterDuration).toBeGreaterThan(0);
    expect(setPositionState).toHaveBeenLastCalledWith({ duration: 200, playbackRate: 1, position: 0 });

    for (let i = 1; i <= 40; i++) {
        await act(async () => { handlers["timeupdate"]?.forEach((h) => h({ time: i * 0.25 })); });
    }
    expect(setPositionState.mock.calls.length).toBe(afterDuration);

    await act(async () => {
        seen.seekTo?.(42);
        handlers["seeked"]?.forEach((h) => h({}));
    });
    expect(setPositionState).toHaveBeenLastCalledWith({ duration: 200, playbackRate: 1, position: 42 });

    act(() => root.unmount());
    container.remove();
    Reflect.deleteProperty(navigator, "mediaSession");
});
