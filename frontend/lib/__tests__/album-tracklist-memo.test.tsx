/**
 * The album page re-renders on playback changes. Only the rows whose playing
 * state changed may re-render; fresh handler functions from the page must not
 * re-render every row, and clicks still reach the latest handlers.
 */
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const rowRenders = vi.hoisted(() => ({ count: 0 }));
vi.mock("@/hooks/useDoubleTap", () => ({
    useDoubleTap: (handler: () => void) => {
        rowRenders.count++;
        return { onDoubleClick: handler };
    },
}));
vi.mock("@/lib/i18n/language-context", () => ({ useLanguage: () => ({ locale: "en", t: (key: string) => key }) }));
vi.mock("@/components/ui/LikeButton", () => ({ LikeButton: ({ trackId }: { trackId?: string | null }) => (trackId ? <span data-like-track={trackId} /> : null) }));

import { TrackList } from "@/features/album/components/TrackList";
import type { Album, Track } from "@/features/album/types";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
beforeEach(() => { host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host); rowRenders.count = 0; });
afterEach(() => { act(() => root.unmount()); host.remove(); });

const tracks: Track[] = Array.from({ length: 20 }, (_, i) => ({ id: `t${i}`, title: `Track ${i}`, duration: 180, trackNumber: i + 1 }));
const album: Album = { id: "album", title: "Album", artist: { id: "artist", name: "Artist" }, tracks };

function renderList(currentTrackId: string | undefined, onPlayTrack: (track: Track, index: number) => void) {
    act(() => root.render(
        <TrackList tracks={tracks} album={album} source="library" currentTrackId={currentTrackId} colors={null}
            onPlayTrack={onPlayTrack} onAddToQueue={() => {}} onAddToPlaylist={() => {}}
            previewTrack={null} previewPlaying={false} onPreview={() => {}} />,
    ));
}

it("re-renders only the rows whose playing state changed", () => {
    renderList("t1", vi.fn());
    expect(rowRenders.count).toBe(20);

    rowRenders.count = 0;
    const latest = vi.fn();
    // The page passes fresh inline handlers on every render.
    renderList("t1", latest);
    expect(rowRenders.count).toBe(0);

    renderList("t2", latest);
    expect(rowRenders.count).toBe(2);

    const play = host.querySelector<HTMLElement>('[data-track-index="5"]')!;
    act(() => { play.dispatchEvent(new MouseEvent("dblclick", { bubbles: true })); });
    expect(latest).toHaveBeenCalledWith(tracks[5], 5);
});
