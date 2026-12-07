import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
    getLikedTrackIds: vi.fn(),
    likeTrack: vi.fn(),
    unlikeTrack: vi.fn(),
}));
vi.mock("@/lib/api", () => ({ api: mocks }));
vi.mock("@/lib/i18n/language-context", () => ({
    useLanguage: () => ({ t: (key: string) => key, locale: "en" }),
}));

import { LikeButton } from "./LikeButton";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
let client: QueryClient;
let rowClicks: number;

beforeEach(() => {
    Object.values(mocks).forEach((mock) => mock.mockReset());
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    rowClicks = 0;
});

afterEach(() => {
    act(() => root.unmount());
    client.clear();
    host.remove();
});

async function render(trackIds: Array<string | null>) {
    await act(async () => {
        root.render(
            <QueryClientProvider client={client}>
                {trackIds.map((id, index) => (
                    <div key={index} onClick={() => rowClicks++} onDoubleClick={() => rowClicks++} onTouchEnd={() => rowClicks++}>
                        <LikeButton trackId={id} className="heart" iconClassName="icon" idleClassName="idle" activeClassName="active" />
                    </div>
                ))}
            </QueryClientProvider>,
        );
    });
    await settle();
}

const hearts = () => [...host.querySelectorAll<HTMLButtonElement>("button")];
const pressed = () => hearts().map((heart) => heart.getAttribute("aria-pressed"));

/** Lets the query library finish what it started: it reports to its listeners on a timer. */
async function settle() {
    for (let turn = 0; turn < 3; turn++) {
        await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
    }
}

async function click(heart: HTMLButtonElement) {
    await act(async () => {
        heart.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    await settle();
}

describe("LikeButton", () => {
    it("shows which tracks are liked, with one request for the whole page", async () => {
        mocks.getLikedTrackIds.mockResolvedValue({ ids: ["b"], total: 1 });
        await render(["a", "b"]);

        expect(pressed()).toEqual(["false", "true"]);
        expect(hearts().map((heart) => heart.getAttribute("aria-label"))).toEqual(["Like", "Unlike"]);
        expect(hearts()[1].className).toContain("active");
        expect(mocks.getLikedTrackIds).toHaveBeenCalledTimes(1);
    });

    it("draws nothing without a track", async () => {
        mocks.getLikedTrackIds.mockResolvedValue({ ids: [], total: 0 });
        await render([null]);
        expect(hearts()).toEqual([]);
    });

    it("cannot be pressed before the liked tracks are known", async () => {
        mocks.getLikedTrackIds.mockReturnValue(new Promise(() => {}));
        await render(["a"]);
        expect(hearts()[0].disabled).toBe(true);
    });

    it("likes at once, tells the server, and leaves the row it sits in alone", async () => {
        mocks.getLikedTrackIds.mockResolvedValue({ ids: [], total: 0 });
        let answer!: (value: unknown) => void;
        mocks.likeTrack.mockReturnValue(new Promise((resolve) => { answer = resolve; }));
        await render(["a", "a"]);

        await click(hearts()[0]);
        // Both hearts of the same track turn before the server has answered.
        expect(pressed()).toEqual(["true", "true"]);
        expect(mocks.likeTrack).toHaveBeenCalledWith("a");
        expect(rowClicks).toBe(0);

        mocks.getLikedTrackIds.mockResolvedValue({ ids: ["a"], total: 1 });
        await act(async () => { answer({ trackId: "a", liked: true, likedAt: "2026-01-01T12:00:00.000Z" }); });
        await settle();
        expect(pressed()).toEqual(["true", "true"]);

        await act(async () => {
            hearts()[0].dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
            hearts()[0].dispatchEvent(new Event("touchend", { bubbles: true }));
        });
        expect(rowClicks).toBe(0);
    });

    it("removes a like", async () => {
        mocks.getLikedTrackIds.mockResolvedValue({ ids: ["a"], total: 1 });
        mocks.unlikeTrack.mockResolvedValue({ trackId: "a", liked: false, likedAt: null });
        await render(["a"]);

        mocks.getLikedTrackIds.mockResolvedValue({ ids: [], total: 0 });
        await click(hearts()[0]);
        expect(mocks.unlikeTrack).toHaveBeenCalledWith("a");
        expect(pressed()).toEqual(["false"]);
    });

    it("puts the heart back when the server refuses", async () => {
        mocks.getLikedTrackIds.mockResolvedValue({ ids: [], total: 0 });
        mocks.likeTrack.mockRejectedValue(new Error("Track not found"));
        await render(["a"]);

        await click(hearts()[0]);
        expect(mocks.likeTrack).toHaveBeenCalledWith("a");
        expect(pressed()).toEqual(["false"]);
    });
});
