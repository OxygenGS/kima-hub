/**
 * Starting media shows the mini player on phones too; the full-screen overlay
 * opens only when the listener taps it.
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

describe("no automatic overlay on phones", () => {
    it("keeps the mini player when the listener starts something", () => {
        render();
        audio.currentTrack = { id: "a" };
        render();
        audio.isPlaying = true;
        render();
        audio.currentTrack = { id: "b" };
        render();
        expect(audio.setPlayerMode).not.toHaveBeenCalled();
    });
});
