"use client";

import { useEffect, useSyncExternalStore } from "react";
import { api, type CastAction, type CastStatus } from "@/lib/api";

/**
 * What the Kima server is casting for this person, shared by the cast menu and the "Playing on" bar.
 * The server holds the speaker connection, so this is only a remote view: it polls every 2 s while
 * something is casting and stops when nothing is.
 */

const POLL_MS = 2_000;

let status: CastStatus | null = null;
let fetchedAt = 0;
const listeners = new Set<() => void>();
let timer: number | null = null;
let inFlight: Promise<void> | null = null;

function emit() {
    for (const listener of listeners) listener();
}

export function setCastStatus(next: CastStatus | null) {
    status = next;
    fetchedAt = Date.now();
    emit();
    schedule();
}

export async function refreshCastStatus(): Promise<void> {
    if (inFlight) return inFlight;
    inFlight = Promise.resolve()
        .then(() => api.getCastStatus())
        .then((next) => setCastStatus(next))
        .catch(() => {
            /* keep the last known state; the next poll tries again */
        })
        .finally(() => {
            inFlight = null;
        });
    return inFlight;
}

function schedule() {
    if (timer !== null) window.clearTimeout(timer);
    timer = null;
    if (!status?.active || listeners.size === 0) return;
    timer = window.setTimeout(() => {
        timer = null;
        void refreshCastStatus();
    }, POLL_MS);
}

function subscribe(listener: () => void) {
    listeners.add(listener);
    schedule();
    return () => {
        listeners.delete(listener);
        if (listeners.size === 0 && timer !== null) {
            window.clearTimeout(timer);
            timer = null;
        }
    };
}

function getSnapshot() {
    return status;
}

/** The current cast session; `check` asks the server once on mount (e.g. after a reload mid-cast). */
export function useServerCast(check = false): CastStatus | null {
    const value = useSyncExternalStore(subscribe, getSnapshot, () => null);
    useEffect(() => {
        if (check && Date.now() - fetchedAt > POLL_MS) void refreshCastStatus();
    }, [check]);
    return value;
}

/** The playhead, moving between polls while the speaker plays. */
export function castPosition(current: CastStatus, now = Date.now()): number {
    const elapsed = current.state === "PLAYING" ? (now - fetchedAt) / 1000 : 0;
    const position = current.position + Math.max(0, elapsed);
    return current.track?.duration ? Math.min(position, current.track.duration) : position;
}

export async function sendCastAction(action: CastAction, value?: number): Promise<CastStatus> {
    try {
        const next = await api.controlCast(action, value);
        setCastStatus(next);
        return next;
    } catch (err) {
        void refreshCastStatus();
        throw err;
    }
}

export async function stopServerCast(): Promise<void> {
    setCastStatus(await api.stopCast());
}

/** For tests. */
export function resetServerCastForTests() {
    if (timer !== null) window.clearTimeout(timer);
    timer = null;
    status = null;
    fetchedAt = 0;
    inFlight = null;
    listeners.clear();
}
