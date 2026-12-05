/** Casting hands the speaker the songs in the order they would play here. */
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CastQueue } from "@/components/player/SpeakersSection";

const audio = vi.hoisted(() => ({
    playbackType: "track", currentIndex: 1, isShuffle: false, shuffleIndices: [] as number[],
    queue: ["a", "b", "c", "d"].map((id) => ({ id, title: id, duration: 100, artist: { name: "A" }, album: { title: "X" } })),
    getQueue: null as null | (() => CastQueue | null),
}));
vi.mock("@/lib/auth-context", () => ({ useAuth: () => ({ user: { id: "u1" } }) }));
vi.mock("@/lib/i18n/language-context", () => ({ useLanguage: () => ({ t: (key: string) => key }) }));
vi.mock("@/lib/audio-state-context", () => ({ useAudioState: () => audio }));
vi.mock("@/lib/audio-playback-context", () => ({ useAudioPlayback: () => ({ getCurrentTime: () => 12 }) }));
vi.mock("@/lib/audio-controller-context", () => ({ useAudioController: () => null }));
vi.mock("@/lib/server-cast", () => ({ useServerCast: () => null }));
vi.mock("@/components/player/SpeakersSection", () => ({
    SpeakersSection: ({ getQueue }: { getQueue: () => CastQueue | null }) => { audio.getQueue = getQueue; return null; },
}));

import { CastButton } from "@/components/player/CastButton";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
    audio.isShuffle = false; audio.shuffleIndices = []; audio.getQueue = null;
    host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host);
    act(() => root.render(<CastButton />));
    act(() => (host.querySelector("button") as HTMLButtonElement).click());
});
afterEach(() => { act(() => root.unmount()); host.remove(); });

describe("cast queue", () => {
    it("sends the queue from the current song in queue order", () => {
        expect(audio.getQueue!()).toEqual({ trackIds: ["b", "c", "d"], startIndex: 0, position: 12 });
    });
    it("sends the shuffle order while shuffle is on", () => {
        audio.isShuffle = true; audio.shuffleIndices = [3, 1, 0, 2];
        expect(audio.getQueue!()?.trackIds).toEqual(["b", "a", "c"]);
    });
});
