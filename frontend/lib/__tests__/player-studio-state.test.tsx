import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
    status: "active", preset: "flat", nightMode: false, autoDj: false, crossfadeSeconds: 0, ready: true,
    isShuffle: false, shuffleIndices: [] as number[], repeatMode: "off", playbackType: "track", currentIndex: 0,
    party: null as null | { id: string }, setTransition: vi.fn(), playTracks: vi.fn(),
}));
const queue = [
    { id: "a", title: "First", artist: { name: "A" }, album: { title: "X" }, duration: 200 },
    { id: "b", title: "Second", displayTitle: "Second (Edit)", artist: { name: "B" }, album: { title: "X" }, duration: 200 },
    { id: "c", title: "Third", artist: { name: "C" }, album: { title: "X" }, duration: 200 },
];
vi.mock("@/components/player/useSoundLab", () => ({
    SOUND_LAB_PRESET_LABEL: { flat: "Flat", bass: "Bass", voice: "Voice", warm: "Warm", custom: "Custom" },
    useSoundLab: () => ({
        settings: { enabled: true, preset: state.preset, lowDb: 0, midDb: 0, highDb: 0, nightMode: state.nightMode },
        status: state.status, autoDj: state.autoDj, crossfadeSeconds: state.crossfadeSeconds,
        transitionsReady: state.ready, setTransition: state.setTransition,
    }),
}));
vi.mock("@/lib/audio-context", () => ({
    useAudioState: () => ({ queue, currentIndex: state.currentIndex, isShuffle: state.isShuffle,
        shuffleIndices: state.shuffleIndices, repeatMode: state.repeatMode, playbackType: state.playbackType }),
    useAudioControls: () => ({ playTracks: state.playTracks }),
}));
vi.mock("@tanstack/react-query", () => ({ useQuery: () => ({ data: { party: state.party, requests: [] } }) }));

import { usePlayerQueue, usePlayerStudio } from "@/components/player/usePlayerStudio";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let host: HTMLDivElement;
let root: Root;
let result: ReturnType<typeof usePlayerStudio>;
let queueResult: ReturnType<typeof usePlayerQueue>;
function Probe({ onRender }: { onRender: (studio: typeof result, queued: typeof queueResult) => void }) {
    onRender(usePlayerStudio(), usePlayerQueue());
    return null;
}
function render() {
    act(() => root.render(<Probe onRender={(studio, queued) => { result = studio; queueResult = queued; }} />));
    return result;
}
beforeEach(() => {
    vi.clearAllMocks();
    Object.assign(state, { status: "active", preset: "flat", nightMode: false, autoDj: false, crossfadeSeconds: 0, ready: true,
        isShuffle: false, shuffleIndices: [], repeatMode: "off", playbackType: "track", currentIndex: 0, party: null });
    host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host);
});
afterEach(() => { act(() => root.unmount()); host.remove(); });

describe("player Studio state", () => {
    it("reports the equalizer only while a non-flat profile or night mode runs", () => {
        expect(render().soundActive).toBe(false);
        state.preset = "bass"; expect(render()).toMatchObject({ soundActive: true, soundLabel: "Bass" });
        state.status = "bypass"; expect(render()).toMatchObject({ soundActive: false, soundLabel: null });
        state.status = "active"; state.preset = "flat"; state.nightMode = true;
        expect(render()).toMatchObject({ soundActive: true, soundLabel: "Night mode" });
    });

    it("labels the next crossfade or Auto DJ transition from the real next track", () => {
        expect(render().nextTransition).toBeNull();
        state.crossfadeSeconds = 6; expect(render().nextTransition).toEqual({ mode: "crossfade", seconds: 6, title: "Second (Edit)" });
        state.autoDj = true; state.crossfadeSeconds = 4; expect(render().nextTransition).toMatchObject({ mode: "auto", title: "Second (Edit)" });
        state.isShuffle = true; state.shuffleIndices = [0, 2, 1]; expect(render().nextTransition?.title).toBe("Third");
    });

    it("hides the label when there is no next track, no running chain, spoken media or repeat-one", () => {
        state.crossfadeSeconds = 6; state.currentIndex = 2; expect(render().nextTransition).toBeNull();
        state.repeatMode = "all"; expect(render().nextTransition?.title).toBe("First");
        state.currentIndex = 0; state.repeatMode = "one"; expect(render().nextTransition).toBeNull();
        state.repeatMode = "off"; state.ready = false; expect(render().nextTransition).toBeNull();
        state.ready = true; state.playbackType = "podcast"; expect(render().nextTransition).toBeNull();
    });

    it("toggles Auto DJ only on a running chain, and reads the party from the shared query", () => {
        render().toggleAutoDj(); expect(state.setTransition).toHaveBeenCalledWith("auto");
        state.autoDj = true; render().toggleAutoDj(); expect(state.setTransition).toHaveBeenLastCalledWith(0);
        state.ready = false; expect(render().autoDjActive).toBe(false); render().toggleAutoDj();
        expect(state.setTransition).toHaveBeenCalledTimes(2);
        expect(render().partyActive).toBe(false); state.party = { id: "p1" }; expect(render().partyActive).toBe(true);
    });

    it("lists the queue in play order: the shuffle order while shuffle is on", () => {
        expect(render() && queueResult.order).toEqual([0, 1, 2]);
        state.isShuffle = true; state.shuffleIndices = [0, 2, 1];
        render(); expect(queueResult.order).toEqual([0, 2, 1]);
        // An order that does not cover the queue (not rebuilt yet) falls back to queue order.
        state.shuffleIndices = [];
        render(); expect(queueResult.order).toEqual([0, 1, 2]);
    });

    it("plays a queue row with the existing play-from-index action", () => {
        render(); queueResult.playIndex(2); expect(state.playTracks).toHaveBeenCalledWith(queue, 2);
    });
});
