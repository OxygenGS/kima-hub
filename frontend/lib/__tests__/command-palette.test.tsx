/**
 * The ⌘K command palette: how it opens, what it lists for this account and
 * device, keyboard control, and the debounced library search.
 */
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { translate, type Locale } from "@/lib/i18n/translations";

const mocks = vi.hoisted(() => ({
    locale: "en" as "en" | "nl",
    setLocale: vi.fn(),
    push: vi.fn(),
    role: "user",
    audiobookshelfEnabled: false,
    playbackType: null as "track" | "audiobook" | "podcast" | null,
    hasTrack: false,
    pause: vi.fn(),
    resumeWithGesture: vi.fn(),
    next: vi.fn(),
    previous: vi.fn(),
    toggleShuffle: vi.fn(),
    playTracks: vi.fn(),
    addToQueue: vi.fn(),
    setPlayerMode: vi.fn(),
    leveling: { supported: true, enabled: false, setEnabled: vi.fn() },
    search: vi.fn(),
    getPlaylistStudio: vi.fn(),
}));

vi.mock("next/navigation", () => ({
    useRouter: () => ({ push: mocks.push, replace: vi.fn(), prefetch: vi.fn() }),
    usePathname: () => "/",
}));
vi.mock("@/lib/i18n/language-context", () => ({
    useLanguage: () => ({
        locale: mocks.locale,
        setLocale: mocks.setLocale,
        t: (key: string) => translate(mocks.locale as Locale, key),
    }),
}));
vi.mock("@/lib/auth-context", () => ({ useAuth: () => ({ user: { id: "u1", role: mocks.role } }) }));
vi.mock("@/lib/features-context", () => ({ useFeatures: () => ({ audiobookshelfEnabled: mocks.audiobookshelfEnabled }) }));
vi.mock("@/lib/audio-context", () => ({
    useAudioState: () => ({
        playbackType: mocks.playbackType,
        currentTrack: mocks.hasTrack ? { id: "t0" } : null,
        currentAudiobook: null,
        currentPodcast: null,
        setPlayerMode: mocks.setPlayerMode,
    }),
    useAudioPlayback: () => ({ isPlaying: false }),
    useAudioControls: () => ({
        pause: mocks.pause,
        resumeWithGesture: mocks.resumeWithGesture,
        next: mocks.next,
        previous: mocks.previous,
        toggleShuffle: mocks.toggleShuffle,
        playTracks: mocks.playTracks,
        addToQueue: mocks.addToQueue,
    }),
}));
vi.mock("@/lib/audio-controller-context", () => ({ useAudioController: () => null }));
vi.mock("@/components/player/VolumeLevelingToggle", () => ({ useVolumeLeveling: () => mocks.leveling }));
vi.mock("@/components/ui/CachedImage", () => ({ CachedImage: () => null }));
vi.mock("@/lib/api", () => ({
    api: {
        search: mocks.search,
        getPlaylistStudio: mocks.getPlaylistStudio,
        getCoverArtUrl: (id: string) => `/cover/${id}`,
    },
}));

import { CommandPaletteHost } from "@/components/command-palette/CommandPaletteHost";
import {
    COMMAND_PALETTE_OPEN_EVENT,
    COMMAND_PALETTE_RECENT_KEY,
    commandPaletteShortcut,
    fuzzyScore,
    openCommandPalette,
} from "@/lib/command-palette";
import { pickMusicResults, type PaletteMusicItem } from "@/components/command-palette/musicSearch";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
let client: QueryClient;

async function flush(ms = 0) {
    await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, ms));
    });
}

async function waitFor<T>(read: () => T | null | undefined | false, timeout = 2000): Promise<T> {
    const start = Date.now();
    for (;;) {
        const value = read();
        if (value) return value;
        if (Date.now() - start > timeout) throw new Error("waitFor timed out");
        await flush(10);
    }
}

const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]');
const input = () => document.querySelector<HTMLInputElement>('[role="combobox"]');
const optionTitles = () =>
    Array.from(document.querySelectorAll('[role="option"]')).map((option) => option.querySelector("span.block")?.textContent ?? "");

async function press(target: EventTarget, key: string, init: KeyboardEventInit = {}) {
    const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init });
    await act(async () => { target.dispatchEvent(event); });
    return event;
}

async function type(value: string) {
    const field = input()!;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    await act(async () => {
        setter.call(field, value);
        field.dispatchEvent(new Event("input", { bubbles: true }));
    });
}

async function openWithShortcut() {
    await press(document.body, "k", { metaKey: true });
    return waitFor(() => input());
}

beforeEach(async () => {
    vi.clearAllMocks();
    localStorage.clear();
    Object.assign(mocks, {
        locale: "en",
        role: "user",
        audiobookshelfEnabled: false,
        playbackType: null,
        hasTrack: false,
    });
    mocks.leveling.supported = true;
    mocks.leveling.enabled = false;
    mocks.search.mockResolvedValue({ artists: [], albums: [], tracks: [] });
    mocks.getPlaylistStudio.mockResolvedValue({ items: [] });
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    host = document.createElement("div");
    // A transformed page wrapper, like the entrance animations leave behind.
    host.style.transform = "translateY(0)";
    document.body.appendChild(host);
    root = createRoot(host);
    await act(async () => {
        root.render(
            <QueryClientProvider client={client}>
                <button type="button" id="opener">opener</button>
                <input aria-label="page field" id="page-field" />
                <CommandPaletteHost />
            </QueryClientProvider>,
        );
    });
});

afterEach(async () => {
    await act(async () => root.unmount());
    host.remove();
    client.clear();
});

describe("opening the command palette", () => {
    it("opens on ⌘K and on Ctrl+K, as a modal dialog portalled to document.body", async () => {
        await openWithShortcut();
        const node = dialog()!;
        expect(node.getAttribute("aria-modal")).toBe("true");
        expect(host.contains(node)).toBe(false);
        expect(document.body.contains(node)).toBe(true);
        expect(document.activeElement).toBe(input());

        await press(input()!, "k", { metaKey: true }); // toggles closed
        expect(dialog()).toBeNull();

        const event = await press(document.body, "k", { ctrlKey: true });
        expect(event.defaultPrevented).toBe(true);
        await waitFor(() => dialog());
    });

    it("opens on the kima:open-command-palette event, optionally with a query", async () => {
        expect(COMMAND_PALETTE_OPEN_EVENT).toBe("kima:open-command-palette");
        await act(async () => openCommandPalette({ query: "stats" }));
        await waitFor(() => input());
        expect(input()!.value).toBe("stats");
        expect(optionTitles()).toContain("Stats");
    });

    it("opens on / outside text fields only, and leaves / to an earlier handler", async () => {
        const field = document.getElementById("page-field")!;
        const typed = await press(field, "/");
        expect(typed.defaultPrevented).toBe(false);
        await flush(20);
        expect(dialog()).toBeNull();

        // Another component (the top bar's search focus) already took it.
        const taken = new KeyboardEvent("keydown", { key: "/", bubbles: true, cancelable: true });
        taken.preventDefault();
        await act(async () => { document.body.dispatchEvent(taken); });
        await flush(20);
        expect(dialog()).toBeNull();

        await press(document.body, "/");
        await waitFor(() => dialog());
    });

    it("does not open over another modal dialog", async () => {
        const other = document.createElement("div");
        other.setAttribute("role", "dialog");
        other.setAttribute("aria-modal", "true");
        document.body.appendChild(other);
        await press(document.body, "k", { metaKey: true });
        await flush(20);
        expect(document.querySelectorAll('[role="dialog"]').length).toBe(1);
        other.remove();
    });

    it("closes on Escape and gives focus back to the opener", async () => {
        const opener = document.getElementById("opener")!;
        opener.focus();
        await openWithShortcut();
        expect(document.activeElement).toBe(input());
        await press(input()!, "Escape");
        expect(dialog()).toBeNull();
        expect(document.activeElement).toBe(opener);
    });
});

describe("actions", () => {
    it("filters actions by English and Dutch labels and keywords", async () => {
        await openWithShortcut();
        await type("queue");
        expect(optionTitles()).toContain("Open queue");
        // Dutch words match while the interface is English.
        await type("wachtrij");
        expect(optionTitles()).toContain("Open queue");
        await type("feest");
        expect(optionTitles()).toContain("Start party");
        await type("zzzz-no-such-command");
        expect(optionTitles()).not.toContain("Open queue");
    });

    it("shows Dutch titles in Dutch and still matches English words", async () => {
        mocks.locale = "nl";
        await openWithShortcut();
        await type("wachtrij");
        expect(optionTitles()).toContain("Wachtrij openen");
        await type("queue");
        expect(optionTitles()).toContain("Wachtrij openen");
        expect(document.querySelector('[role="listbox"]')!.textContent).toContain("Acties");
    });

    it("runs the chosen action with Enter and closes", async () => {
        await openWithShortcut();
        await type("stats");
        await press(input()!, "Enter");
        expect(mocks.push).toHaveBeenCalledWith("/stats");
        expect(dialog()).toBeNull();
    });

    it("moves the active option with the arrow keys, wrapping at both ends", async () => {
        await openWithShortcut();
        const field = input()!;
        const options = () => Array.from(document.querySelectorAll('[role="option"]'));
        expect(field.getAttribute("aria-activedescendant")).toBe(options()[0].id);
        expect(options()[0].getAttribute("aria-selected")).toBe("true");

        await press(field, "ArrowDown");
        expect(field.getAttribute("aria-activedescendant")).toBe(options()[1].id);
        await press(field, "ArrowUp");
        await press(field, "ArrowUp");
        const last = options()[options().length - 1];
        expect(field.getAttribute("aria-activedescendant")).toBe(last.id);
        await press(field, "ArrowDown");
        expect(field.getAttribute("aria-activedescendant")).toBe(options()[0].id);

        await press(field, "ArrowDown");
        const second = optionTitles()[1];
        await press(field, "Enter");
        expect(dialog()).toBeNull();
        expect(second).toBe("Start Kima Flow");
        expect(mocks.push).toHaveBeenCalledWith("/flow");
    });

    it("hides actions this account or device cannot use", async () => {
        await openWithShortcut();
        const titles = optionTitles();
        expect(titles).not.toContain("Next track");
        expect(titles).not.toContain("Open Now Playing");
        expect(titles).not.toContain("Audiobooks");
        expect(titles).not.toContain("Settings: Users");
        expect(titles).toContain("Settings: Account");
        expect(titles).not.toContain("Transitions: Auto DJ"); // no Sound Lab session here
        expect(titles).not.toContain("Switch language to English");
        expect(titles).toContain("Switch language to Dutch");
        await press(input()!, "Escape");

        mocks.role = "admin";
        mocks.audiobookshelfEnabled = true;
        mocks.playbackType = "track";
        mocks.hasTrack = true;
        mocks.leveling.supported = false;
        await openWithShortcut();
        const adminTitles = optionTitles();
        expect(adminTitles).toContain("Next track");
        expect(adminTitles).toContain("Open Now Playing");
        expect(adminTitles).toContain("Audiobooks");
        expect(adminTitles).toContain("Settings: Users");
        expect(adminTitles).not.toContain("Volume leveling: on");
    });

    it("remembers recently used items per device and lists them first", async () => {
        await openWithShortcut();
        await type("stats");
        await press(input()!, "Enter");
        expect(JSON.parse(localStorage.getItem(COMMAND_PALETTE_RECENT_KEY)!)).toEqual([{ kind: "action", id: "go-stats" }]);

        await openWithShortcut();
        expect(optionTitles()[0]).toBe("Stats");
        expect(document.querySelector('[role="group"]')!.textContent).toContain("Recent");
    });

    it("keeps working when browser storage is blocked", async () => {
        const getItem = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new Error("blocked"); });
        const setItem = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("blocked"); });
        try {
            await openWithShortcut();
            await type("stats");
            await press(input()!, "Enter");
            expect(mocks.push).toHaveBeenCalledWith("/stats");
        } finally {
            getItem.mockRestore();
            setItem.mockRestore();
        }
    });
});

describe("music search", () => {
    it("debounces the library search and ignores a slower answer for an older query", async () => {
        const pending: Array<{ query: string; signal?: AbortSignal; resolve: (value: unknown) => void }> = [];
        mocks.search.mockImplementation((query: string, _type: string, _limit: number, signal?: AbortSignal) =>
            new Promise((resolve) => pending.push({ query, signal, resolve })));

        await openWithShortcut();
        await type("ol");
        await flush(50);
        expect(mocks.search).not.toHaveBeenCalled();
        await waitFor(() => pending.length === 1);
        expect(pending[0].query).toBe("ol");

        await type("ne");
        await waitFor(() => pending.length === 2);
        expect(pending[1].query).toBe("ne");
        expect(pending[0].signal?.aborted).toBe(true);

        await act(async () => pending[1].resolve({
            artists: [{ id: "a-new", name: "Newer Artist" }], albums: [], tracks: [],
        }));
        await waitFor(() => optionTitles().includes("Newer Artist"));
        await act(async () => pending[0].resolve({
            artists: [{ id: "a-old", name: "Older Artist" }], albums: [], tracks: [],
        }));
        await flush(20);
        expect(optionTitles()).toContain("Newer Artist");
        expect(optionTitles()).not.toContain("Older Artist");
    });

    it("plays a track hit with Enter, queues it with Ctrl+Enter and opens other hits", async () => {
        mocks.search.mockResolvedValue({
            artists: [{ id: "ar1", name: "Feestband" }],
            albums: [],
            tracks: [{ id: "tr1", title: "Feestbeest", duration: 200, album: { id: "al1", title: "Album", coverUrl: null, artist: { id: "ar1", name: "Bollo" } } }],
        });
        mocks.getPlaylistStudio.mockResolvedValue({ items: [{ id: "pl1", name: "Feest", trackCount: 3, user: { username: "me" }, items: [] }] });
        await openWithShortcut();
        await type("feestb");
        await waitFor(() => optionTitles().includes("Feestbeest"));
        expect(optionTitles()).toContain("Feest");
        expect(optionTitles().some((title) => title.startsWith("Search everywhere"))).toBe(true);

        const field = input()!;
        const trackIndex = optionTitles().indexOf("Feestbeest");
        for (let i = 0; i < trackIndex; i++) await press(field, "ArrowDown");
        await press(field, "Enter", { ctrlKey: true });
        expect(mocks.addToQueue).toHaveBeenCalledWith(expect.objectContaining({ id: "tr1", title: "Feestbeest" }));
        expect(dialog()).not.toBeNull();

        await press(field, "Enter");
        expect(mocks.playTracks).toHaveBeenCalledWith([expect.objectContaining({ id: "tr1" })], 0);
        expect(dialog()).toBeNull();

        await openWithShortcut();
        await type("feestb");
        await waitFor(() => optionTitles().includes("Feestband"));
        const artistIndex = optionTitles().indexOf("Feestband");
        for (let i = 0; i < artistIndex; i++) await press(input()!, "ArrowDown");
        await press(input()!, "Enter");
        expect(mocks.push).toHaveBeenCalledWith("/artist/ar1");
    });

    it("sends Search everywhere to the search page", async () => {
        await openWithShortcut();
        await type("rare words");
        const index = optionTitles().findIndex((title) => title.startsWith("Search everywhere"));
        expect(index).toBeGreaterThanOrEqual(0);
        for (let i = 0; i < index; i++) await press(input()!, "ArrowDown");
        await press(input()!, "Enter");
        expect(mocks.push).toHaveBeenCalledWith("/search?q=rare%20words");
    });
});

describe("palette helpers", () => {
    const key = (init: KeyboardEventInit, target?: Element) => {
        const event = new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init });
        if (target) Object.defineProperty(event, "target", { value: target });
        return event;
    };

    it("recognises the shortcuts without stealing typing or browser combinations", () => {
        expect(commandPaletteShortcut(key({ key: "k", metaKey: true }))).toBe("mod");
        expect(commandPaletteShortcut(key({ key: "K", ctrlKey: true }))).toBe("mod");
        expect(commandPaletteShortcut(key({ key: "k", ctrlKey: true, shiftKey: true }))).toBeNull();
        expect(commandPaletteShortcut(key({ key: "/" }, document.body))).toBe("slash");
        expect(commandPaletteShortcut(key({ key: "/" }, document.createElement("textarea")))).toBeNull();
        const editable = document.createElement("div");
        editable.setAttribute("contenteditable", "true");
        expect(commandPaletteShortcut(key({ key: "/" }, editable))).toBeNull();
    });

    it("scores prefixes and word starts above scattered letters, ignoring accents", () => {
        expect(fuzzyScore("open", "Open queue")!).toBeGreaterThan(fuzzyScore("queue", "Open queue")!);
        expect(fuzzyScore("queue", "Open queue")!).toBeGreaterThan(fuzzyScore("nwpl", "New playlist")!);
        expect(fuzzyScore("cafe", "Café del Mar")).not.toBeNull();
        expect(fuzzyScore("xyz", "Open queue")).toBeNull();
        expect(fuzzyScore("oe", "Open queue")).toBeNull();
    });

    it("caps music hits at eight while keeping every kind of hit", () => {
        const make = (type: PaletteMusicItem["type"], n: number) =>
            Array.from({ length: n }, (_, i) => ({ type, id: `${type}${i}`, title: `${type}${i}`, detail: "", href: "/" }));
        const picked = pickMusicResults([make("artist", 4), make("album", 4), make("track", 4), make("playlist", 3)]);
        expect(picked).toHaveLength(8);
        expect(new Set(picked.map((item) => item.type))).toEqual(new Set(["artist", "album", "track", "playlist"]));
        expect(picked.map((item) => item.type)).toEqual(["artist", "artist", "album", "album", "track", "track", "playlist", "playlist"]);
    });
});
