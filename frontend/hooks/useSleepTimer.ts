"use client";

import { useEffect, useCallback, useRef, useSyncExternalStore } from "react";
import { useAudioControls } from "@/lib/audio-controls-context";

// Module-level shared state so timer persists across player mode switches
let endTime: number | null = null;
let remaining: number | null = null;
let tickInterval: ReturnType<typeof setInterval> | null = null;
// Pause callbacks registered by useSleepTimerExpiry. It is mounted with the
// app's media controls, not with a player surface: the mini player has no
// timer button, and expiry must still pause after the full player closes.
const expireCallbacks = new Set<() => void>();

const listeners = new Set<() => void>();
function notify() { listeners.forEach((fn) => fn()); }

function subscribe(cb: () => void) {
    listeners.add(cb);
    return () => { listeners.delete(cb); };
}

function tick() {
    if (endTime === null) {
        remaining = null;
        return;
    }
    const leftMs = Math.max(0, endTime - Date.now());
    if (leftMs <= 0) {
        endTime = null;
        remaining = null;
        if (tickInterval) { clearInterval(tickInterval); tickInterval = null; }
        expireCallbacks.forEach((pause) => pause());
        notify();
        return;
    }
    remaining = Math.ceil(leftMs / 1000);
    notify();
}

function startTimer(minutes: number) {
    endTime = Date.now() + minutes * 60 * 1000;
    tick();
    if (!tickInterval) tickInterval = setInterval(tick, 1000);
}

function stopTimer() {
    endTime = null;
    remaining = null;
    if (tickInterval) { clearInterval(tickInterval); tickInterval = null; }
    notify();
}

function getEndTime() { return endTime; }
function getRemaining() { return remaining; }
function getServerSnapshot() { return null; }

/** For tests. */
export function resetSleepTimerForTests() {
    stopTimer();
    expireCallbacks.clear();
}

interface SleepTimerState {
    remainingSeconds: number | null;
    isActive: boolean;
    setTimer: (minutes: number) => void;
    clearTimer: () => void;
    displayRemaining: string;
}

/** Pauses playback when the sleep timer runs out. Mount once, where the app's media controls live. */
export function useSleepTimerExpiry(): void {
    const { pause } = useAudioControls();
    const pauseRef = useRef(pause);
    useEffect(() => { pauseRef.current = pause; }, [pause]);

    useEffect(() => {
        const onExpire = () => pauseRef.current();
        expireCallbacks.add(onExpire);
        return () => { expireCallbacks.delete(onExpire); };
    }, []);
}

/** Formats the time left from whole minutes, so 59m30s reads "1h 0m", never "0h 60m" or "1h 60m". */
export function formatSleepRemaining(remainingSeconds: number): string {
    if (remainingSeconds < 60) return `0:${String(Math.max(0, remainingSeconds)).padStart(2, "0")}`;
    const totalMinutes = Math.ceil(remainingSeconds / 60);
    if (totalMinutes >= 60) return `${Math.floor(totalMinutes / 60)}h ${totalMinutes % 60}m`;
    return `${totalMinutes}m`;
}

export function useSleepTimer(): SleepTimerState {
    const active = useSyncExternalStore(subscribe, getEndTime, getServerSnapshot);
    const remainingSeconds = useSyncExternalStore(subscribe, getRemaining, getServerSnapshot);

    const setTimer = useCallback((minutes: number) => { startTimer(minutes); }, []);
    const clearTimer = useCallback(() => { stopTimer(); }, []);

    const displayRemaining = remainingSeconds === null ? "" : formatSleepRemaining(remainingSeconds);

    return {
        remainingSeconds,
        isActive: active !== null,
        setTimer,
        clearTimer,
        displayRemaining,
    };
}
