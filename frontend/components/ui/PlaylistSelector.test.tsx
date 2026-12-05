import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
    getPlaylists: vi.fn(),
    createPlaylist: vi.fn(),
}));
vi.mock("@/lib/api", () => ({
    api: { getPlaylists: mocks.getPlaylists, createPlaylist: mocks.createPlaylist },
}));
vi.mock("@/lib/i18n/language-context", () => ({
    useLanguage: () => ({ t: (key: string) => key, locale: "en" }),
}));

import { PlaylistSelector } from "./PlaylistSelector";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
    mocks.getPlaylists.mockReset();
    mocks.createPlaylist.mockReset();
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
});

afterEach(() => {
    act(() => root.unmount());
    host.remove();
});

function render() {
    act(() => root.render(
        <PlaylistSelector isOpen onClose={() => {}} onSelectPlaylist={async () => {}} />,
    ));
}

function nameInput(): HTMLInputElement {
    return document.body.querySelector<HTMLInputElement>('input[type="text"]')!;
}

function pressEnter() {
    act(() => {
        nameInput().dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    });
}

describe("PlaylistSelector", () => {
    it("does not claim there are no playlists while the list is still loading", () => {
        mocks.getPlaylists.mockReturnValue(new Promise(() => {}));
        render();
        expect(document.body.textContent).not.toContain("No playlists yet");
    });

    it("does not create a playlist when Enter is pressed on an empty name", () => {
        mocks.getPlaylists.mockResolvedValue([]);
        render();
        pressEnter();
        expect(mocks.createPlaylist).not.toHaveBeenCalled();
    });

    it("creates one playlist when Enter is pressed twice while the first is pending", async () => {
        mocks.getPlaylists.mockResolvedValue([]);
        mocks.createPlaylist.mockReturnValue(new Promise(() => {}));
        render();
        const input = nameInput();
        act(() => {
            const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
            setValue.call(input, "Road trip");
            input.dispatchEvent(new Event("input", { bubbles: true }));
        });
        pressEnter();
        pressEnter();
        expect(mocks.createPlaylist).toHaveBeenCalledTimes(1);
    });
});
