import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const fake = vi.hoisted(() => ({
    role: "user" as string,
    getDevices: vi.fn(),
    addDevice: vi.fn(),
    removeDevice: vi.fn(),
    startCast: vi.fn(),
    control: vi.fn(),
    stop: vi.fn(),
    status: vi.fn(),
}));

vi.mock("@/lib/api", () => ({
    api: {
        getCastDevices: fake.getDevices, addCastDevice: fake.addDevice, removeCastDevice: fake.removeDevice,
        startCast: fake.startCast, controlCast: fake.control, stopCast: fake.stop, getCastStatus: fake.status,
        castMediaBase: () => "https://kima.test",
    },
}));
vi.mock("@/lib/auth-context", () => ({ useAuth: () => ({ user: { id: "u1", role: fake.role } }) }));
const identity = (key: string) => key;
vi.mock("@/lib/i18n/language-context", () => ({ useLanguage: () => ({ locale: "en", t: identity }) }));

import { SpeakersSection } from "@/components/player/SpeakersSection";
import { CastNowPlayingBar } from "@/components/player/CastControls";
import { resetServerCastForTests, setCastStatus } from "@/lib/server-cast";
import type { CastStatus } from "@/lib/api";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const soundbar = { id: "d1", name: "Living room soundbar", host: "192.168.1.50", port: 8009, source: "added", model: null };
const playing: CastStatus = {
    active: true, device: { id: "d1", name: "Living room soundbar" }, state: "PLAYING", index: 0, queueLength: 3,
    track: { id: "t1", title: "Song A", artist: "Artist", album: "Album", duration: 200, coverUrl: null },
    position: 30, volume: 0.4, muted: false, error: null,
};
const ended: CastStatus = { ...playing, active: false, state: "ENDED", device: null, track: null, volume: null };

let host: HTMLDivElement;
let root: Root;
const flush = async () => {
    await act(async () => {
        await new Promise((r) => setTimeout(r, 0));
        await Promise.resolve();
    });
};

beforeEach(() => {
    vi.clearAllMocks();
    resetServerCastForTests();
    fake.role = "user";
    fake.getDevices.mockResolvedValue({ devices: [soundbar] });
    fake.status.mockResolvedValue(ended);
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
});
afterEach(() => {
    act(() => root.unmount());
    host.remove();
    resetServerCastForTests();
});

const button = (text: string) =>
    Array.from(host.querySelectorAll("button")).find((b) => b.textContent?.includes(text) || b.getAttribute("aria-label") === text) as HTMLButtonElement;

describe("Speakers and TVs", () => {
    it("lists the server's speakers and hands it the queue from the current song", async () => {
        const started = vi.fn();
        fake.startCast.mockResolvedValue(playing);
        act(() => root.render(<SpeakersSection open getQueue={() => ({ trackIds: ["t1", "t2"], startIndex: 0, position: 33 })} onCastStarted={started} />));
        await flush();
        expect(host.textContent).toContain("Living room soundbar");
        await act(async () => { button("Living room soundbar").click(); });
        await flush();
        expect(fake.startCast).toHaveBeenCalledWith({ deviceId: "d1", trackIds: ["t1", "t2"], startIndex: 0, position: 33, mediaBase: "https://kima.test" });
        expect(started).toHaveBeenCalledTimes(1);
        expect(host.textContent).toContain("Playing on Living room soundbar");
        expect(host.textContent).toContain("Song A");
    });

    it("keeps local playback and shows the server's reason when casting fails", async () => {
        const started = vi.fn();
        fake.startCast.mockRejectedValue(new Error("Could not reach Living room soundbar. Check that it is on and on the same network as Kima."));
        act(() => root.render(<SpeakersSection open getQueue={() => ({ trackIds: ["t1"], startIndex: 0, position: 0 })} onCastStarted={started} />));
        await flush();
        await act(async () => { button("Living room soundbar").click(); });
        await flush();
        expect(started).not.toHaveBeenCalled();
        expect(host.textContent).toContain("Could not reach Living room soundbar");
    });

    it("explains when there is nothing to cast", async () => {
        act(() => root.render(<SpeakersSection open getQueue={() => null} onCastStarted={vi.fn()} />));
        await flush();
        await act(async () => { button("Living room soundbar").click(); });
        expect(fake.startCast).not.toHaveBeenCalled();
        expect(host.textContent).toContain("Play a song first");
    });

    it("offers adding by IP address only to admins", async () => {
        fake.getDevices.mockResolvedValue({ devices: [] });
        act(() => root.render(<SpeakersSection open getQueue={() => null} onCastStarted={vi.fn()} />));
        await flush();
        expect(host.querySelector("#cast-address")).toBeNull();
        expect(host.textContent).toContain("Ask an admin to add your speaker.");

        fake.role = "admin";
        fake.addDevice.mockResolvedValue({ device: soundbar });
        act(() => root.render(<SpeakersSection open getQueue={() => null} onCastStarted={vi.fn()} />));
        await flush();
        const input = host.querySelector("#cast-address") as HTMLInputElement;
        await act(async () => {
            const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
            setter.call(input, " 192.168.1.50 ");
            input.dispatchEvent(new Event("input", { bubbles: true }));
        });
        await act(async () => { (host.querySelector("form") as HTMLFormElement).requestSubmit(); });
        await flush();
        expect(fake.addDevice).toHaveBeenCalledWith("192.168.1.50");
        expect(host.textContent).toContain("Living room soundbar");
        expect(host.querySelector('[aria-label="Remove speaker - Living room soundbar"]')).not.toBeNull();
    });
});

describe("Playing on a speaker", () => {
    it("sends every control to the server, not to the local player", async () => {
        fake.control.mockResolvedValue({ ...playing, state: "PAUSED" });
        setCastStatus(playing);
        act(() => root.render(<CastNowPlayingBar status={playing} />));
        expect(host.textContent).toContain("Song A");
        expect(host.textContent).toContain("Playing on Living room soundbar");
        await act(async () => { button("Pause").click(); });
        await act(async () => { button("Next track").click(); });
        await act(async () => { button("Previous track").click(); });
        expect(fake.control.mock.calls.map((c) => c[0])).toEqual(["pause", "next", "previous"]);
    });

    it("stops casting from the full controls", async () => {
        fake.stop.mockResolvedValue(ended);
        setCastStatus(playing);
        act(() => root.render(<SpeakersSection open getQueue={() => null} onCastStarted={vi.fn()} />));
        await flush();
        await act(async () => { button("Stop casting").click(); });
        await flush();
        expect(fake.stop).toHaveBeenCalledTimes(1);
        expect(host.textContent).not.toContain("Playing on Living room soundbar");
    });
});
