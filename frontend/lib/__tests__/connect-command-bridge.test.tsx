import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ConnectDeviceBridge, CONNECT_BACKGROUND_PULSE_MS, CONNECT_PULSE_MS } from "@/components/player/ConnectDeviceBridge";
import { setLiveConnected } from "@/lib/live-connection";

const fake = vi.hoisted(() => ({
    heartbeat: vi.fn(),
    ack: vi.fn(),
    updateHandoff: vi.fn(),
    incoming: vi.fn(),
    outgoing: vi.fn(),
    pause: vi.fn(),
    next: vi.fn(),
    previous: vi.fn(),
    playing: true,
    playbackType: "track" as string,
}));

vi.mock("@/lib/api", () => ({
    api: {
        connectHeartbeat: fake.heartbeat,
        acknowledgeConnectCommand: fake.ack,
        updateConnectHandoff: fake.updateHandoff,
        getIncomingConnectHandoff: fake.incoming,
        getOutgoingConnectHandoff: fake.outgoing,
    },
}));
vi.mock("@/lib/auth-context", () => ({
    useAuth: () => ({ user: { id: "alice" } }),
}));
vi.mock("@/lib/audio-state-context", () => ({
    useAudioState: () => ({
        playbackType: fake.playbackType,
        currentTrack: { id: "track1", title: "Test track" },
    }),
}));
vi.mock("@/lib/audio-playback-context", () => ({
    // The playhead is read on demand, not subscribed to (see playback-time-isolation).
    useAudioPlayback: () => ({ isPlaying: fake.playing, getCurrentTime: () => 10 }),
}));
vi.mock("@/lib/audio-controls-context", () => ({
    useAudioControls: () => ({
        pause: fake.pause,
        next: fake.next,
        previous: fake.previous,
    }),
}));
vi.mock("@/lib/connect-device-id", () => ({
    getConnectDeviceId: () => "aa47d96f-37dd-4fd4-a550-74e10e2f7241",
    getConnectDeviceName: () => "Kima desktop",
}));
vi.mock("@/components/player/ConnectHandoffPrompt", () => ({
    ConnectHandoffPrompt: () => null,
}));

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
    vi.clearAllMocks();
    fake.playing = true;
    fake.playbackType = "track";
    fake.heartbeat.mockResolvedValue({ command: null, ttlSeconds: 45 });
    fake.ack.mockResolvedValue({ command: { status: "handled" } });
    fake.updateHandoff.mockResolvedValue({ status: "observed" });
    fake.incoming.mockResolvedValue({ handoff: null });
    fake.outgoing.mockResolvedValue({ handoff: null });
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
});

afterEach(() => {
    act(() => root.unmount());
    host.remove();
    setLiveConnected(false);
    setVisibility("visible");
    vi.useRealTimers();
});

function setVisibility(value: "visible" | "hidden") {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => value });
}

async function flush() {
    for (let i = 0; i < 6; i++) await Promise.resolve();
}

async function mountBridge() {
    await act(async () => {
        root.render(<ConnectDeviceBridge />);
        await Promise.resolve();
        await Promise.resolve();
    });
}

describe("Kima Connect command handling receipts", () => {
    it("reports handled after invoking the local pause callback", async () => {
        fake.heartbeat.mockResolvedValue({
            command: { id: "cmd-1", type: "pause", createdAt: Date.now() },
            ttlSeconds: 45,
        });
        await mountBridge();
        expect(fake.pause).toHaveBeenCalledOnce();
        expect(fake.ack).toHaveBeenCalledWith(
            "cmd-1", "aa47d96f-37dd-4fd4-a550-74e10e2f7241", "handled",
        );
    });

    it("reports ignored without triggering track navigation when the player is paused", async () => {
        fake.playing = false;
        fake.heartbeat.mockResolvedValue({
            command: { id: "cmd-2", type: "next", createdAt: Date.now() },
            ttlSeconds: 45,
        });
        await mountBridge();
        expect(fake.next).not.toHaveBeenCalled();
        expect(fake.ack).toHaveBeenCalledWith(
            "cmd-2", "aa47d96f-37dd-4fd4-a550-74e10e2f7241", "ignored",
        );
    });

    it("wakes the addressed browser immediately without waiting for the periodic heartbeat", async () => {
        await mountBridge();
        expect(fake.heartbeat).toHaveBeenCalledTimes(1);
        await act(async () => {
            window.dispatchEvent(new CustomEvent("kima-connect-command-wake", {
                detail: { deviceId: "aa47d96f-37dd-4fd4-a550-74e10e2f7241" },
            }));
            await Promise.resolve();
            await Promise.resolve();
        });
        expect(fake.heartbeat).toHaveBeenCalledTimes(2);
    });

    it("ignores wake hints addressed to other browsers and unregisters on unmount", async () => {
        await mountBridge();
        window.dispatchEvent(new CustomEvent("kima-connect-command-wake", {
            detail: { deviceId: "bb47d96f-37dd-4fd4-a550-74e10e2f7242" },
        }));
        expect(fake.heartbeat).toHaveBeenCalledTimes(1);

        act(() => root.unmount());
        window.dispatchEvent(new CustomEvent("kima-connect-command-wake", {
            detail: { deviceId: "aa47d96f-37dd-4fd4-a550-74e10e2f7241" },
        }));
        expect(fake.heartbeat).toHaveBeenCalledTimes(1);
        // Replace the already unmounted root so afterEach can always clean up.
        root = createRoot(host);
    });

    it("does not lose a wake hint delivered while a heartbeat is in flight", async () => {
        let releaseFirst!: (value: { command: null; ttlSeconds: number }) => void;
        fake.heartbeat.mockImplementationOnce(() => new Promise(resolve => { releaseFirst = resolve; }));
        await mountBridge();
        expect(fake.heartbeat).toHaveBeenCalledTimes(1);
        window.dispatchEvent(new CustomEvent("kima-connect-command-wake", {
            detail: { deviceId: "aa47d96f-37dd-4fd4-a550-74e10e2f7241" },
        }));
        expect(fake.heartbeat).toHaveBeenCalledTimes(1);

        await act(async () => {
            releaseFirst({ command: null, ttlSeconds: 45 });
            await Promise.resolve();
            await Promise.resolve();
            await Promise.resolve();
        });
        expect(fake.heartbeat).toHaveBeenCalledTimes(2);
    });

    it("immediately observes a started handoff when the source receives its SSE hint", async () => {
        await mountBridge();
        expect(fake.pause).not.toHaveBeenCalled();
        fake.outgoing.mockResolvedValue({
            handoff: {
                id: "handoff-started", status: "started", sourceTrackId: "track1",
                positionSeconds: 10, createdAt: 1800000000000, serverNow: 1800000000000,
            },
        });
        await act(async () => {
            window.dispatchEvent(new CustomEvent("kima-connect-handoff-wake", {
                detail: { deviceId: "aa47d96f-37dd-4fd4-a550-74e10e2f7241" },
            }));
            await Promise.resolve();
            await Promise.resolve();
        });
        expect(fake.heartbeat).toHaveBeenCalledTimes(2);
        expect(fake.pause).toHaveBeenCalledOnce();
        expect(fake.updateHandoff).toHaveBeenCalledWith(
            "handoff-started", "aa47d96f-37dd-4fd4-a550-74e10e2f7241", "observed",
        );
    });

    it("never pauses changed source playback on a delayed handoff hint", async () => {
        await mountBridge();
        fake.outgoing.mockResolvedValue({
            handoff: {
                id: "handoff-changed", status: "started", sourceTrackId: "different-track",
                positionSeconds: 10, createdAt: 1800000000000, serverNow: 1800000000000,
            },
        });
        await act(async () => {
            window.dispatchEvent(new CustomEvent("kima-connect-handoff-wake", {
                detail: { deviceId: "aa47d96f-37dd-4fd4-a550-74e10e2f7241" },
            }));
            await Promise.resolve();
            await Promise.resolve();
        });
        expect(fake.pause).not.toHaveBeenCalled();
        expect(fake.updateHandoff).toHaveBeenCalledWith(
            "handoff-changed", "aa47d96f-37dd-4fd4-a550-74e10e2f7241", "observed",
        );
    });

    it("uses the transfers folded into the heartbeat: one request per pulse", async () => {
        fake.heartbeat.mockResolvedValue({
            command: null, ttlSeconds: 45,
            handoffs: {
                incoming: null,
                outgoing: {
                    id: "handoff-folded", status: "started", sourceTrackId: "track1",
                    positionSeconds: 10, createdAt: 1800000000000, serverNow: 1800000000000,
                },
            },
        });
        await act(async () => {
            root.render(<ConnectDeviceBridge />);
            await flush();
        });
        expect(fake.heartbeat).toHaveBeenCalledTimes(1);
        expect(fake.incoming).not.toHaveBeenCalled();
        expect(fake.outgoing).not.toHaveBeenCalled();
        expect(fake.pause).toHaveBeenCalledOnce();
        expect(fake.updateHandoff).toHaveBeenCalledWith(
            "handoff-folded", "aa47d96f-37dd-4fd4-a550-74e10e2f7241", "observed",
        );
    });

    it("reads transfers separately from a server that does not fold them", async () => {
        await mountBridge();
        await act(flush);
        expect(fake.incoming).toHaveBeenCalledTimes(1);
        expect(fake.outgoing).toHaveBeenCalledTimes(1);
    });

    it("slows to the background rate only while hidden with SSE connected, and wakes instantly", async () => {
        vi.useFakeTimers();
        fake.heartbeat.mockResolvedValue({ command: null, ttlSeconds: 45, handoffs: { incoming: null, outgoing: null } });
        setLiveConnected(true);
        await act(async () => { root.render(<ConnectDeviceBridge />); await flush(); });
        expect(fake.heartbeat).toHaveBeenCalledTimes(1);

        // Visible: the usual rate.
        await act(async () => { await vi.advanceTimersByTimeAsync(CONNECT_PULSE_MS); });
        expect(fake.heartbeat).toHaveBeenCalledTimes(2);

        // Hidden with SSE: one heartbeat per background interval (2.4 per minute).
        setVisibility("hidden");
        await act(async () => { await vi.advanceTimersByTimeAsync(CONNECT_PULSE_MS); });
        expect(fake.heartbeat).toHaveBeenCalledTimes(3);
        await act(async () => { await vi.advanceTimersByTimeAsync(CONNECT_BACKGROUND_PULSE_MS - 1); });
        expect(fake.heartbeat).toHaveBeenCalledTimes(3);
        await act(async () => { await vi.advanceTimersByTimeAsync(1); });
        expect(fake.heartbeat).toHaveBeenCalledTimes(4);
        await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
        expect(fake.heartbeat).toHaveBeenCalledTimes(6);

        // An SSE wake hint still pulses at once.
        await act(async () => {
            window.dispatchEvent(new CustomEvent("kima-connect-command-wake", {
                detail: { deviceId: "aa47d96f-37dd-4fd4-a550-74e10e2f7241" },
            }));
            await flush();
        });
        expect(fake.heartbeat).toHaveBeenCalledTimes(7);

        // SSE down: wake hints may be lost, so back to the visible rate.
        await act(async () => { setLiveConnected(false); await flush(); });
        await act(async () => { await vi.advanceTimersByTimeAsync(CONNECT_PULSE_MS); });
        expect(fake.heartbeat).toHaveBeenCalledTimes(8);

        // Coming back to the tab checks at once for a waiting transfer.
        setLiveConnected(true);
        await act(async () => { await flush(); });
        const beforeVisible = fake.heartbeat.mock.calls.length;
        setVisibility("visible");
        await act(async () => { document.dispatchEvent(new Event("visibilitychange")); await flush(); });
        expect(fake.heartbeat).toHaveBeenCalledTimes(beforeVisible + 1);
        expect(fake.incoming).not.toHaveBeenCalled();
    });

    it("reports a local play/pause change without waiting for the next heartbeat", async () => {
        vi.useFakeTimers();
        fake.heartbeat.mockResolvedValue({ command: null, ttlSeconds: 45, handoffs: { incoming: null, outgoing: null } });
        await act(async () => { root.render(<ConnectDeviceBridge />); await flush(); });
        expect(fake.heartbeat).toHaveBeenLastCalledWith(expect.objectContaining({ status: "playing" }));
        fake.playing = false;
        await act(async () => { root.render(<ConnectDeviceBridge />); await flush(); });
        await act(async () => { await vi.advanceTimersByTimeAsync(2_000); });
        expect(fake.heartbeat).toHaveBeenCalledTimes(2);
        expect(fake.heartbeat).toHaveBeenLastCalledWith(expect.objectContaining({ status: "paused" }));
    });

    it("never sends a receipt for an empty command heartbeat", async () => {
        await mountBridge();
        expect(fake.ack).not.toHaveBeenCalled();
        expect(fake.pause).not.toHaveBeenCalled();
    });
});
