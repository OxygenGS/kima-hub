"use client";

import { useEffect, useState } from "react";

/**
 * Google Cast (Chromecast) for the web player, through Google's Cast Web Sender SDK. It only works in Chrome
 * and Chromium-based browsers on Android and desktop; Safari, Firefox and Chrome on iOS have no Cast API. The
 * SDK is loaded only when someone opens the cast menu, never on page load.
 *
 * The Chromecast fetches the audio itself, so every URL it gets is absolute and carries a stream-scoped
 * ticket (POST /auth/stream-ticket) instead of the browser's session.
 */

const SDK_URL = "https://www.gstatic.com/cv/js/sender/v1/cast_sender.js?loadCastFramework=1";
const LOAD_TIMEOUT_MS = 10_000;

/* Only the small part of the Cast SDK that Kima uses. */
interface CastSessionLike {
    getCastDevice(): { friendlyName: string };
    loadMedia(request: unknown): Promise<unknown>;
    getMediaSession(): {
        queueNext(ok: () => void, fail: (e: unknown) => void): void;
        queuePrev(ok: () => void, fail: (e: unknown) => void): void;
    } | null;
}
interface CastContextLike {
    setOptions(options: Record<string, unknown>): void;
    requestSession(): Promise<unknown>;
    getCurrentSession(): CastSessionLike | null;
    getCastState(): string;
    endCurrentSession(stopCasting: boolean): void;
    addEventListener(type: string, listener: () => void): void;
    removeEventListener(type: string, listener: () => void): void;
}
interface RemotePlayerLike {
    isPaused: boolean;
    isConnected: boolean;
    mediaInfo: { metadata?: { title?: string } } | null;
}
interface RemoteControllerLike {
    playOrPause(): void;
    addEventListener(type: string, listener: () => void): void;
    removeEventListener(type: string, listener: () => void): void;
}
interface CastGlobals {
    cast: {
        framework: {
            CastContext: { getInstance(): CastContextLike };
            CastContextEventType: { CAST_STATE_CHANGED: string; SESSION_STATE_CHANGED: string };
            CastState: { NO_DEVICES_AVAILABLE: string; NOT_CONNECTED: string; CONNECTING: string; CONNECTED: string };
            RemotePlayer: new () => RemotePlayerLike;
            RemotePlayerController: new (player: RemotePlayerLike) => RemoteControllerLike;
            RemotePlayerEventType: { ANY_CHANGE: string };
        };
    };
    chrome: {
        cast: {
            AutoJoinPolicy: { ORIGIN_SCOPED: string };
            media: {
                DEFAULT_MEDIA_RECEIVER_APP_ID: string;
                MediaInfo: new (url: string, contentType: string) => Record<string, unknown>;
                MusicTrackMediaMetadata: new () => Record<string, unknown>;
                QueueItem: new (media: unknown) => Record<string, unknown>;
                QueueData: new () => Record<string, unknown>;
                LoadRequest: new (media: unknown) => Record<string, unknown>;
            };
            Image: new (url: string) => unknown;
        };
    };
}

type CastWindow = Window & Partial<CastGlobals> & { __onGCastApiAvailable?: (available: boolean) => void };

/** Chrome on Android and desktop (and Chromium-based browsers) can cast; iOS browsers cannot. */
export function isCastCapableBrowser(): boolean {
    if (typeof window === "undefined" || typeof navigator === "undefined") return false;
    const ua = navigator.userAgent;
    if (/iPhone|iPad|iPod/i.test(ua)) return false;
    return "chrome" in window && /Chrome\//.test(ua);
}

let loading: Promise<boolean> | null = null;

function globals(): CastGlobals | null {
    const w = window as CastWindow;
    return w.cast?.framework && w.chrome?.cast?.media ? (w as unknown as CastGlobals) : null;
}

/** Loads the Cast SDK once and configures it for the Default Media Receiver; resolves false when unavailable. */
export function loadCast(): Promise<boolean> {
    if (!isCastCapableBrowser()) return Promise.resolve(false);
    if (globals()) return Promise.resolve(true);
    if (loading) return loading;
    loading = new Promise<boolean>((resolve) => {
        const w = window as CastWindow;
        const timer = window.setTimeout(() => resolve(false), LOAD_TIMEOUT_MS);
        w.__onGCastApiAvailable = (available) => {
            window.clearTimeout(timer);
            const g = globals();
            if (!available || !g) return resolve(false);
            g.cast.framework.CastContext.getInstance().setOptions({
                receiverApplicationId: g.chrome.cast.media.DEFAULT_MEDIA_RECEIVER_APP_ID,
                autoJoinPolicy: g.chrome.cast.AutoJoinPolicy.ORIGIN_SCOPED,
            });
            resolve(true);
        };
        const script = document.createElement("script");
        script.src = SDK_URL;
        script.async = true;
        script.onerror = () => {
            window.clearTimeout(timer);
            resolve(false);
        };
        document.head.appendChild(script);
    }).then((ok) => {
        if (!ok) loading = null;
        return ok;
    });
    return loading;
}

export type CastStatus = "unsupported" | "loading" | "no-devices" | "available" | "connecting" | "connected";

export interface CastView {
    status: CastStatus;
    deviceName: string | null;
    paused: boolean;
    title: string | null;
}

let remote: { player: RemotePlayerLike; controller: RemoteControllerLike } | null = null;

const UNSUPPORTED: CastView = { status: "unsupported", deviceName: null, paused: false, title: null };

function readView(): CastView {
    const g = globals();
    if (!g) return UNSUPPORTED;
    const fw = g.cast.framework;
    const context = fw.CastContext.getInstance();
    const state = context.getCastState();
    const status: CastStatus = state === fw.CastState.CONNECTED ? "connected"
        : state === fw.CastState.CONNECTING ? "connecting"
        : state === fw.CastState.NO_DEVICES_AVAILABLE ? "no-devices" : "available";
    const session = context.getCurrentSession();
    const player = remote?.player;
    return {
        status,
        deviceName: session ? session.getCastDevice().friendlyName : null,
        paused: !!player?.isPaused,
        title: player?.mediaInfo?.metadata?.title ?? null,
    };
}

function remoteControls() {
    const g = globals();
    if (!g) return null;
    if (!remote) {
        const player = new g.cast.framework.RemotePlayer();
        remote = { player, controller: new g.cast.framework.RemotePlayerController(player) };
    }
    return remote;
}

/** The cast state for a menu that is open: loads the SDK on mount and follows devices and the session. */
export function useCast(enabled: boolean): CastView {
    const [view, setView] = useState<CastView>(() =>
        isCastCapableBrowser() ? { ...UNSUPPORTED, status: "loading" } : UNSUPPORTED);
    useEffect(() => {
        if (!enabled || !isCastCapableBrowser()) return;
        let cleanup = () => {};
        let active = true;
        void loadCast().then((ok) => {
            if (!active) return;
            const g = globals();
            if (!ok || !g) {
                setView(UNSUPPORTED);
                return;
            }
            const fw = g.cast.framework;
            const context = fw.CastContext.getInstance();
            const controls = remoteControls();
            const update = () => setView(readView());
            context.addEventListener(fw.CastContextEventType.CAST_STATE_CHANGED, update);
            context.addEventListener(fw.CastContextEventType.SESSION_STATE_CHANGED, update);
            controls?.controller.addEventListener(fw.RemotePlayerEventType.ANY_CHANGE, update);
            update();
            cleanup = () => {
                context.removeEventListener(fw.CastContextEventType.CAST_STATE_CHANGED, update);
                context.removeEventListener(fw.CastContextEventType.SESSION_STATE_CHANGED, update);
                controls?.controller.removeEventListener(fw.RemotePlayerEventType.ANY_CHANGE, update);
            };
        });
        return () => {
            active = false;
            cleanup();
        };
    }, [enabled]);
    return view;
}

export interface CastTrack {
    url: string;
    contentType: string;
    title: string;
    artist: string;
    album: string;
    imageUrl: string | null;
}

/**
 * Opens Chrome's device picker when no Chromecast is connected yet, then hands the queue to it from
 * `startIndex` at `startSeconds`. Resolves with the device name; rejects when the person cancels the picker
 * or the Chromecast refuses the media.
 */
export async function castQueue(tracks: CastTrack[], startIndex: number, startSeconds: number): Promise<string> {
    if (!(await loadCast())) throw new Error("Cast is not available in this browser");
    const g = globals()!;
    const context = g.cast.framework.CastContext.getInstance();
    if (!context.getCurrentSession()) await context.requestSession();
    const session = context.getCurrentSession();
    if (!session) throw new Error("No Chromecast session");
    const media = g.chrome.cast.media;
    const items = tracks.map((track) => {
        const info = new media.MediaInfo(track.url, track.contentType);
        const metadata = new media.MusicTrackMediaMetadata();
        metadata.title = track.title;
        metadata.artist = track.artist;
        metadata.albumName = track.album;
        if (track.imageUrl) metadata.images = [new g.chrome.cast.Image(track.imageUrl)];
        info.metadata = metadata;
        info.streamType = "BUFFERED";
        const item = new media.QueueItem(info);
        item.autoplay = true;
        item.preloadTime = 10;
        return item;
    });
    const queue = new media.QueueData();
    queue.items = items;
    queue.startIndex = startIndex;
    queue.repeatMode = "REPEAT_OFF";
    const request = new media.LoadRequest(items[startIndex]?.media ?? items[0].media);
    request.queueData = queue;
    request.autoplay = true;
    request.currentTime = Math.max(0, startSeconds);
    await session.loadMedia(request);
    return session.getCastDevice().friendlyName;
}

export function castPlayOrPause() {
    remoteControls()?.controller.playOrPause();
}

export function castSkip(direction: "next" | "previous") {
    const media = globals()?.cast.framework.CastContext.getInstance().getCurrentSession()?.getMediaSession();
    if (!media) return;
    const noop = () => {};
    if (direction === "next") media.queueNext(noop, noop);
    else media.queuePrev(noop, noop);
}

export function stopCasting() {
    globals()?.cast.framework.CastContext.getInstance().endCurrentSession(true);
}

const CAST_SAFE: Record<string, string> = {
    ".mp3": "audio/mpeg",
    ".flac": "audio/flac",
    ".ogg": "audio/ogg",
    ".oga": "audio/ogg",
    ".opus": "audio/ogg",
    ".wav": "audio/wav",
    ".aac": "audio/aac",
};

/**
 * Original files in a format every Chromecast plays are sent as they are; anything else (ALAC/m4a, WMA,
 * AIFF, unknown) is sent as Kima's 320 kbps MP3 so the Chromecast never receives a file it cannot decode.
 */
export function castFormat(filePath: string | undefined): { quality: "original" | "high"; contentType: string } {
    const ext = filePath ? filePath.slice(filePath.lastIndexOf(".")).toLowerCase() : "";
    const type = CAST_SAFE[ext];
    return type ? { quality: "original", contentType: type } : { quality: "high", contentType: "audio/mpeg" };
}
