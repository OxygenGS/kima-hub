/**
 * Phones open the full-screen player the first time the listener starts
 * something. A new item commits while it is still loading, so the switch waits
 * for playback to start instead of being missed.
 */
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const audio = vi.hoisted(() => ({
    playerMode: "mini" as string,
    setPlayerMode: vi.fn(),
    currentTrack: null as { id: string } | null,
    currentAudiobook: null,
    currentPodcast: null,
    isPlaying: false,
}));
vi.mock("@/lib/audio-context", () => ({ useAudio: () => audio }));
vi.mock("@/hooks/useMediaQuery", () => ({ useIsMobile: () => true, useIsTablet: () => false }));
vi.mock("@/lib/server-cast", () => ({ useServerCast: () => null }));
vi.mock("@/components/player/MobilePlayer", () => ({ MobilePlayer: () => null }));
vi.mock("@/components/player/FullPlayer", () => ({ FullPlayer: () => null }));
vi.mock("@/components/player/OverlayPlayer", () => ({ OverlayPlayer: () => null }));
vi.mock("@/components/player/CastControls", () => ({ CastNowPlayingBar: () => null }));

import { UniversalPlayer } from "@/components/player/UniversalPlayer";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
const render = () => act(() => root.render(<UniversalPlayer />));
beforeEach(() => {
    audio.setPlayerMode.mockClear();
    audio.currentTrack = null;
    audio.isPlaying = false;
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
});
afterEach(() => { act(() => root.unmount()); host.remove(); });

describe("auto overlay on phones", () => {
    it("opens the overlay once the newly chosen item starts playing", () => {
        render();
        audio.currentTrack = { id: "a" }; // committed while loading
        render();
        expect(audio.setPlayerMode).not.toHaveBeenCalled();
        audio.isPlaying = true;
        render();
        expect(audio.setPlayerMode).toHaveBeenCalledWith("overlay");
    });

    it("only switches once per mount", () => {
        render();
        audio.currentTrack = { id: "a" };
        audio.isPlaying = true;
        render();
        audio.currentTrack = { id: "b" };
        render();
        expect(audio.setPlayerMode).toHaveBeenCalledTimes(1);
    });
});
