/**
 * The sleep timer pauses through the app-level media controls, so it still
 * fires after the player surface that set it (the full-screen player) closes.
 */
import React, { act, useEffect } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const controls = vi.hoisted(() => ({ pause: vi.fn() }));
vi.mock("@/lib/audio-controls-context", () => ({ useAudioControls: () => controls }));

import { formatSleepRemaining, resetSleepTimerForTests, useSleepTimer, useSleepTimerExpiry } from "../useSleepTimer";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const surface = {} as { timer: ReturnType<typeof useSleepTimer> };
function TimerSurface() {
    const timer = useSleepTimer();
    useEffect(() => { surface.timer = timer; });
    return null;
}
function Controls() { useSleepTimerExpiry(); return null; }

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
    vi.useFakeTimers();
    resetSleepTimerForTests();
    controls.pause.mockClear();
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
});
afterEach(() => {
    act(() => root.unmount());
    host.remove();
    resetSleepTimerForTests();
    vi.useRealTimers();
});

describe("sleep timer expiry", () => {
    it("pauses after the surface that set it has unmounted", () => {
        act(() => root.render(<><Controls /><TimerSurface /></>));
        act(() => surface.timer.setTimer(1));
        // The full-screen player closes; only the mini player (no timer button) remains.
        act(() => root.render(<Controls />));
        act(() => { vi.advanceTimersByTime(61_000); });
        expect(controls.pause).toHaveBeenCalledTimes(1);
    });

    it("does not pause when cancelled", () => {
        act(() => root.render(<><Controls /><TimerSurface /></>));
        act(() => surface.timer.setTimer(1));
        act(() => surface.timer.clearTimer());
        act(() => { vi.advanceTimersByTime(61_000); });
        expect(controls.pause).not.toHaveBeenCalled();
    });
});

describe("remaining time display", () => {
    it("never shows 60 minutes next to an hour", () => {
        expect(formatSleepRemaining(3599)).toBe("1h 0m");
        expect(formatSleepRemaining(3600)).toBe("1h 0m");
        expect(formatSleepRemaining(3601)).toBe("1h 1m");
        expect(formatSleepRemaining(7170)).toBe("2h 0m");
        expect(formatSleepRemaining(5400)).toBe("1h 30m");
    });
    it("shows minutes below an hour and seconds below a minute", () => {
        expect(formatSleepRemaining(61)).toBe("2m");
        expect(formatSleepRemaining(60)).toBe("1m");
        expect(formatSleepRemaining(59)).toBe("0:59");
        expect(formatSleepRemaining(5)).toBe("0:05");
    });
});
