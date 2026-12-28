"use client";

import { useEffect, useSyncExternalStore } from "react";
import { api, type CastAction, type CastRepeat, type CastStatus } from "@/lib/api";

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
            // Keep the last known state and ask again. Nothing used to schedule that next poll, so one
            // request lost to a network blip left the cast screen frozen until the page was reloaded.
            schedule();
        })
        .finally(() => {
            inFlight = null;
        });
    return inFlight;
}

let waitingForVisible = false;

function awaitVisible() {
    if (waitingForVisible) return;
    waitingForVisible = true;
    const onVisible = () => {
        if (document.visibilityState === "hidden") return;
        document.removeEventListener("visibilitychange", onVisible);
        waitingForVisible = false;
        if (listeners.size > 0) void refreshCastStatus();
    };
    document.addEventListener("visibilitychange", onVisible);
}

/** Forget the speaker of the account that signed out, so the next account's first Play is its own. */
export function resetCastState() {
    synced = null;
    setCastStatus(null);
}

function schedule() {
    if (timer !== null) window.clearTimeout(timer);
    timer = null;
    if (!status?.active || listeners.size === 0) return;
    timer = window.setTimeout(() => {
        timer = null;
        // A tab nobody is looking at does not ask every two seconds; it asks again when it is shown.
        if (typeof document !== "undefined" && document.visibilityState === "hidden") {
            awaitVisible();
            return;
        }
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

/** The speaker this person is casting to right now, if any. */
export function activeCast(): CastStatus | null {
    return status?.active && status.device ? status : null;
}

const SPEAKER_QUEUE_LIMIT = 1000;

/**
 * While casting, a song picked anywhere in Kima plays on the speaker instead of in this browser.
 * Returns false when nothing is casting, so the caller plays locally as usual.
 */
export function playOnSpeaker(trackIds: string[], startIndex: number, onError?: (message: string) => void, repeat?: CastRepeat): boolean {
    const current = activeCast();
    if (!current?.device || trackIds.length === 0) return false;
    const start = Math.min(Math.max(0, startIndex), trackIds.length - 1);
    const from = Math.max(0, Math.min(start, trackIds.length - SPEAKER_QUEUE_LIMIT));
    const ids = trackIds.slice(from, from + SPEAKER_QUEUE_LIMIT);
    // What goes out now is what the speaker has: the same queue is not sent after it once more.
    if (repeat) noteSpeakerQueue(trackIds, repeat);
    void api
        .startCast({ deviceId: current.device.id, trackIds: ids, startIndex: start - from, position: 0, mediaBase: api.castMediaBase(), ...(repeat ? { repeat } : {}) })
        .then((next) => setCastStatus(next))
        .catch((err: unknown) => {
            void refreshCastStatus();
            onError?.(err instanceof Error ? err.message : "Could not play on the speaker");
        });
    return true;
}

/** The queue (in play order) and repeat mode this browser last saw or sent while casting. */
let synced: { ids: string; repeat: CastRepeat } | null = null;

/** Says what a cast was started with, so that only a later change is sent after it. */
export function noteSpeakerQueue(trackIds: string[], repeat: CastRepeat) {
    synced = { ids: trackIds.join("\n"), repeat };
}

/**
 * Keeps the speaker's queue in step with this player's while casting: shuffle switched on or off, a
 * song added to or taken from the queue, repeat changed. `trackIds` is the queue in the order it plays.
 * The song on the speaker plays on; only what follows it changes. The first call of a cast sends
 * nothing: the speaker may have been given its queue by another device, which is not overwritten
 * before something changes here.
 */
export function syncSpeakerQueue(trackIds: string[], repeat: CastRepeat) {
    const current = activeCast();
    if (!current) {
        synced = null;
        return;
    }
    const ids = trackIds.join("\n");
    if (!synced) {
        synced = { ids, repeat };
        return;
    }
    const body: { trackIds?: string[]; repeat?: CastRepeat } = {};
    if (ids !== synced.ids && trackIds.length > 0) {
        // A very long queue goes as the stretch around the song the speaker plays.
        const at = Math.max(0, trackIds.indexOf(current.track?.id ?? ""));
        const from = Math.max(0, Math.min(at, trackIds.length - SPEAKER_QUEUE_LIMIT));
        body.trackIds = trackIds.slice(from, from + SPEAKER_QUEUE_LIMIT);
    }
    if (repeat !== synced.repeat) body.repeat = repeat;
    synced = { ids, repeat };
    if (!body.trackIds && !body.repeat) return;
    void api
        .updateCastQueue(body)
        .then((next) => setCastStatus(next))
        .catch(() => {
            // An older server has no such route, or the speaker refused: the status says what plays.
            void refreshCastStatus();
        });
}

/** Sends a play/pause/next/previous from the regular player to the speaker; false when nothing is casting. */
export function controlSpeaker(action: Extract<CastAction, "play" | "pause" | "next" | "previous">): boolean {
    if (!activeCast()) return false;
    void sendCastAction(action).catch(() => {
        /* the status poll shows what the speaker is doing */
    });
    return true;
}

export async function stopServerCast(): Promise<void> {
    setCastStatus(await api.stopCast());
}

/** For tests. */
export function resetServerCastForTests() {
    if (timer !== null) window.clearTimeout(timer);
    timer = null;
    status = null;
    synced = null;
    fetchedAt = 0;
    inFlight = null;
    listeners.clear();
}
