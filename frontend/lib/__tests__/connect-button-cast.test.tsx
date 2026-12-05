import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ConnectButton } from "@/components/player/ConnectButton";

const fake = vi.hoisted(() => ({
    status: "available" as string,
    castQueue: vi.fn(),
    pause: vi.fn(),
    getTicket: vi.fn(),
}));

vi.mock("@/lib/google-cast", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/lib/google-cast")>()),
    isCastCapableBrowser: () => true,
    useCast: () => ({ status: fake.status, deviceName: fake.status === "connected" ? "Living room" : null, paused: false, title: "Song B" }),
    castQueue: fake.castQueue,
    castPlayOrPause: vi.fn(),
    castSkip: vi.fn(),
    stopCasting: vi.fn(),
}));
vi.mock("@/lib/api", () => ({
    api: {
        getConnectDevices: vi.fn().mockResolvedValue({ devices: [] }),
        getOutgoingConnectHandoff: vi.fn().mockResolvedValue({ handoff: null }),
        getStreamTicket: fake.getTicket,
        castUrls: (ticket: string, id: string, quality: string, cover?: string) => ({
            stream: `https://kima.test/api/library/tracks/${id}/stream?quality=${quality}&token=${ticket}`,
            image: cover ? `https://kima.test/cover/${cover}` : null,
        }),
    },
}));
vi.mock("@/lib/auth-context", () => ({ useAuth: () => ({ user: { id: "alice" } }) }));
const identity = (key: string) => key;
vi.mock("@/lib/i18n/language-context", () => ({ useLanguage: () => ({ locale: "en", t: identity }) }));
const queue = [
    { id: "a", title: "Song A", filePath: "/m/a.m4a", artist: { name: "X" }, album: { title: "Al", coverArt: "c1" } },
    { id: "b", title: "Song B", filePath: "/m/b.flac", artist: { name: "Y" }, album: { title: "Bl", coverArt: "c2" } },
    { id: "c", title: "Song C", filePath: "/m/c.mp3", artist: { name: "Z" }, album: { title: "Cl" } },
];
vi.mock("@/lib/audio-state-context", () => ({
    useAudioState: () => ({ playbackType: "track", currentIndex: 1, currentTrack: queue[1], queue }),
}));
vi.mock("@/lib/audio-playback-context", () => ({
    useAudioPlayback: () => ({ isPlaying: true, getCurrentTime: () => 33 }),
}));
vi.mock("@/lib/audio-controller-context", () => ({ useAudioController: () => ({ pause: fake.pause }) }));
vi.mock("@/lib/connect-device-id", () => ({ getConnectDeviceId: () => "aa47d96f-37dd-4fd4-a550-74e10e2f7241" }));

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
    vi.clearAllMocks();
    fake.status = "available";
    fake.getTicket.mockResolvedValue({ ticket: "tick", expiresIn: 14400 });
    fake.castQueue.mockResolvedValue("Living room");
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
});
afterEach(() => {
    act(() => root.unmount());
    host.remove();
});

const open = async (placement?: "above" | "below") => {
    act(() => root.render(<ConnectButton placement={placement} />));
    await act(async () => {
        (host.querySelector('[aria-label="Kima Connect"]') as HTMLButtonElement).click();
        await Promise.resolve();
    });
};
const panel = () => host.querySelector('[data-cast-section]')!.parentElement as HTMLElement;

describe("Kima Connect on phones", () => {
    it("opens as a sheet pinned inside both screen edges, not anchored to the button", async () => {
        await open();
        const cls = panel().className;
        expect(cls).toContain("fixed");
        expect(cls).toContain("inset-x-3");
        expect(cls).toMatch(/max-h-\[/);
        expect(cls).toContain("overflow-y-auto");
        // The anchored popover only applies from the sm breakpoint up.
        expect(cls).toContain("sm:absolute");
        expect(cls).not.toMatch(/(^|\s)absolute(\s|$)/);
    });

    it("keeps the top-bar variant inside the screen as well", async () => {
        await open("below");
        expect(panel().className).toContain("inset-x-3");
    });
});

describe("Casting to a Chromecast", () => {
    it("hands the queue from the current song to the Chromecast with ticketed URLs and pauses local playback", async () => {
        await open();
        await act(async () => {
            (Array.from(host.querySelectorAll("button")).find(b => b.textContent?.includes("Cast to a Chromecast")) as HTMLButtonElement).click();
            await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
        });
        expect(fake.getTicket).toHaveBeenCalledTimes(1);
        const [tracks, start, seconds] = fake.castQueue.mock.calls[0];
        expect(start).toBe(0);
        expect(seconds).toBe(33);
        expect(tracks.map((t: { title: string }) => t.title)).toEqual(["Song B", "Song C"]);
        expect(tracks[0]).toMatchObject({ contentType: "audio/flac", imageUrl: "https://kima.test/cover/c2", artist: "Y" });
        expect(tracks[0].url).toContain("quality=original&token=tick");
        expect(tracks[1].imageUrl).toBeNull();
        expect(fake.pause).toHaveBeenCalledTimes(1);
        expect(host.textContent).toContain("Casting to Living room");
    });

    it("keeps local playback going and explains when casting fails", async () => {
        fake.castQueue.mockRejectedValue(new Error("cancel"));
        await open();
        await act(async () => {
            (Array.from(host.querySelectorAll("button")).find(b => b.textContent?.includes("Cast to a Chromecast")) as HTMLButtonElement).click();
            await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
        });
        expect(fake.pause).not.toHaveBeenCalled();
        expect(host.textContent).toContain("Casting did not start");
    });

    it("shows remote controls while connected", async () => {
        fake.status = "connected";
        await open();
        expect(host.textContent).toContain("Casting to Living room");
        expect(host.querySelector('[aria-label="Chromecast controls"]')).not.toBeNull();
        expect(host.textContent).toContain("Stop casting");
    });
});
