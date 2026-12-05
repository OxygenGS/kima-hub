import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const selector = vi.hoisted(() => ({
    props: null as null | { isOpen: boolean; onSelectPlaylist?: (id: string) => Promise<void> },
}));

vi.mock("@/lib/i18n/language-context", () => ({
    useLanguage: () => ({ locale: "en", t: (key: string) => key }),
}));
vi.mock("@/lib/audio-state-context", () => ({
    useAudioState: () => ({ currentTrack: null }),
}));
vi.mock("@/components/ui/CachedImage", () => ({
    CachedImage: () => null,
}));
vi.mock("@/components/ui/PlaylistSelector", () => ({
    PlaylistSelector: (props: typeof selector.props) => {
        selector.props = props;
        return null;
    },
}));

import { TracksList } from "./TracksList";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
    selector.props = null;
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
});

afterEach(() => {
    act(() => root.unmount());
    host.remove();
});

function renderList(onAddToPlaylist: (playlistId: string, trackId: string) => Promise<void>) {
    act(() => root.render(
        <TracksList
            tracks={[{ id: "t-1", title: "Song", duration: 180,
                album: { id: "a-1", title: "Album", artist: { id: "ar-1", name: "Artist" } } }]}
            onPlay={vi.fn()}
            onAddToQueue={vi.fn()}
            onAddToPlaylist={onAddToPlaylist}
            onDelete={vi.fn()}
        />,
    ));
    const button = host.querySelector('button[aria-label="Add to playlist"]') as HTMLButtonElement;
    act(() => button.click());
    expect(selector.props?.isOpen).toBe(true);
}

describe("TracksList add to playlist", () => {
    it("hands a failed add back to the selector and keeps it open", async () => {
        renderList(() => Promise.reject(new Error("server down")));
        let outcome: unknown;
        await act(async () => {
            outcome = await selector.props!.onSelectPlaylist!("p-1").catch((error: Error) => error.message);
        });
        expect(outcome).toBe("server down");
        expect(selector.props?.isOpen).toBe(true);
    });

    it("closes the selector once the add succeeds", async () => {
        const add = vi.fn(() => Promise.resolve());
        renderList(add);
        await act(async () => {
            await selector.props!.onSelectPlaylist!("p-1");
        });
        expect(add).toHaveBeenCalledWith("p-1", "t-1");
        expect(selector.props?.isOpen).toBe(false);
    });
});
