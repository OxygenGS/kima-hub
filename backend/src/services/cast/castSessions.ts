import path from "path";
import { prisma } from "../../utils/db";
import { logger } from "../../utils/logger";
import { generateStreamTicket } from "../../middleware/auth";
import { effectiveAlbumCover } from "../../utils/effectiveArtwork";
import { overrideOr } from "../../utils/metadataOverrides";
import { CastConnection } from "./castConnection";
import { DEFAULT_MEDIA_RECEIVER, NS } from "./castProtocol";
import type { CastDevice } from "./castDevices";

/**
 * Server-side casting, the way Spotify Connect works: Kima's server holds the connection to the speaker
 * and plays the queue on it, and phones and browsers are only remote controls. Playback carries on when the
 * phone sleeps or leaves, and works from any browser, including iPhones.
 *
 * The speaker gets the queue in windows of WINDOW tracks with stream tickets minted for that window; the next
 * window is appended while the last few tracks of the current one play, so long queues never outlive a ticket.
 */

const WINDOW = 25;
/**
 * Most playing time per window. A window's stream tickets (4 h) are minted while
 * the previous window still has at most its own length left to play, so two
 * windows must fit in a ticket's life: 110 min each keeps that under 4 h even for
 * long tracks (DJ mixes, classical). A single track longer than that still goes
 * alone in its window.
 */
const WINDOW_MAX_SECONDS = 110 * 60;
/** How long replacing a session waits for the old speaker to confirm STOP. */
const STOP_WAIT_MS = 3_000;
const APPEND_WHEN_LEFT = 3;
/** Seconds into a track after which "previous" restarts the track instead of going back. */
const RESTART_THRESHOLD_SECONDS = 3;
const MAX_QUEUE = 1000;
/** After this many songs in a row that the speaker could not play, the cast stops: then it is not the songs. */
const MAX_ERRORS_IN_A_ROW = 3;
/** A song that broke off closer to its end than this is taken as played. */
const NEAR_END_SECONDS = 5;
/**
 * How long a speaker that dropped the connection is tried again before the cast is given up. The speaker
 * plays on meanwhile from the songs it holds; a speaker that was switched off stays "casting" this long.
 */
let reconnectForMs = 120_000;
/** The wait before the first try; doubled for every next one, up to RECONNECT_SLOWEST_MS. */
let reconnectFirstMs = 1_000;
const RECONNECT_SLOWEST_MS = 15_000;

/**
 * How often the speaker is asked what it is doing. It says so of its own accord when something changes,
 * but a word that is missed, or a speaker that falls silent without one, would leave the queue standing
 * until somebody picks up a phone.
 */
let watchMs = 10_000;
/** A player that holds nothing this many times in a row has stopped. */
const EMPTY_ASKS = 2;
/** A song that stays at the same second, loading, this many times in a row is stuck. */
const STUCK_ASKS = 4;

/** For tests. */
export function setCastWatchTime(ms: number) {
    watchMs = ms;
}

/** For tests: a speaker that is gone is given up sooner. */
export function setCastReconnectTimes(forMs: number, firstMs: number) {
    reconnectForMs = forMs;
    reconnectFirstMs = firstMs;
}

/** Original files in a format every Cast device decodes go as they are; anything else as the 320 kbps MP3. */
const CAST_SAFE: Record<string, string> = {
    ".mp3": "audio/mpeg", ".flac": "audio/flac", ".ogg": "audio/ogg", ".oga": "audio/ogg",
    ".opus": "audio/ogg", ".wav": "audio/wav", ".aac": "audio/aac",
};

export function castFormatForPath(filePath: string): { quality: "original" | "high"; contentType: string } {
    const type = CAST_SAFE[path.extname(filePath).toLowerCase()];
    return type ? { quality: "original", contentType: type } : { quality: "high", contentType: "audio/mpeg" };
}

/** The address the speaker fetches audio from: the origin the person uses Kima on, http(s) only, no credentials. */
export function normalizeMediaBase(value: unknown): string {
    if (typeof value !== "string" || value.length > 300) throw new Error("A media address is required");
    let url: URL;
    try {
        url = new URL(value);
    } catch {
        throw new Error("Invalid media address");
    }
    if ((url.protocol !== "http:" && url.protocol !== "https:") || url.username || url.password || url.search || url.hash) {
        throw new Error("Invalid media address");
    }
    return `${url.origin}${url.pathname.replace(/\/+$/, "")}`;
}

interface QueueTrack {
    trackId: string;
    filePath: string;
    title: string;
    artist: string;
    album: string;
    cover: string | null;
    duration: number;
}

/** "all" starts the queue again after its last song; "one" plays the same song again. */
export type CastRepeat = "off" | "all" | "one";

export type CastPlayerState = "CONNECTING" | "BUFFERING" | "PLAYING" | "PAUSED" | "IDLE" | "ENDED";

export interface CastStatus {
    active: boolean;
    device: { id: string; name: string } | null;
    state: CastPlayerState;
    index: number;
    queueLength: number;
    track: { id: string; title: string; artist: string; album: string; duration: number; coverUrl: string | null } | null;
    position: number;
    volume: number | null;
    muted: boolean;
    error: string | null;
    repeat: CastRepeat;
}

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

class CastSession {
    conn: CastConnection;
    transportId: string | null = null;
    appSessionId: string | null = null;
    mediaSessionId: number | null = null;
    state: CastPlayerState = "CONNECTING";
    index: number;
    /** Tracks [windowStart, loadedUntil) are on the speaker. */
    windowStart: number;
    loadedUntil: number;
    position = 0;
    positionAt = Date.now();
    volume: number | null = null;
    muted = false;
    error: string | null = null;
    /** The window that is being added right now; a second ask waits for the same one. */
    private appending: Promise<void> | null = null;
    /** The last LOAD has been answered; until then the speaker's window is not known. */
    private loaded = false;
    /** Counts the queues this speaker was given, so that work on an earlier one is told apart. */
    private generation = 0;
    repeat: CastRepeat = "off";
    /**
     * The speaker's own ids of the songs it holds, in order, as its last status listed them: what a
     * removal names. Null when it has not said, or said less than the window.
     */
    private itemIds: number[] | null = null;
    /**
     * The song that kept playing when the rest of the queue was changed under it: its item on the
     * speaker still carries the place it had in the queue before.
     */
    private carried: { itemId: number; index: number } | null = null;
    /** The speaker has started the player for this session: a connection that drops is made again. */
    private established = false;
    /** The connection dropped and is being made again. */
    private reconnecting = false;
    /** The speaker is being asked where it is after a time without a connection. */
    private rejoining = false;
    private retryTimer: NodeJS.Timeout | null = null;
    /** Songs the speaker gave up on since it last played one. */
    private errorsInARow = 0;
    private watchTimer: NodeJS.Timeout | null = null;
    private asking = false;
    private emptyAsks = 0;
    private stuckAsks = 0;
    private stuckAt = -1;

    constructor(
        readonly userId: string,
        readonly device: CastDevice,
        public tracks: QueueTrack[],
        startIndex: number,
        public mediaBase: string,
        private readonly onEnd: (session: CastSession) => void,
    ) {
        this.conn = new CastConnection(device.host, device.port);
        this.index = startIndex;
        this.windowStart = startIndex;
        this.loadedUntil = startIndex;
    }

    async start(startSeconds: number) {
        this.listen(this.conn);
        await this.conn.connect();
        const launched = await this.conn.platformRequest({ type: "LAUNCH", appId: DEFAULT_MEDIA_RECEIVER });
        this.readReceiverStatus(launched);
        if (!this.transportId) throw new Error("The speaker did not start the media player");
        this.conn.connectTo(this.transportId);
        await this.load(startSeconds);
        this.established = true;
        this.watchTimer = setInterval(() => void this.watch(), watchMs);
        this.watchTimer.unref();
    }

    /**
     * Asks the speaker what it is doing, and acts on what it had not said: its answer is read as any
     * status (the song it is on, the next songs to add, an end, an error). A player that holds nothing
     * any more is given the queue from the next song, and a song that stays stuck while loading is
     * given again.
     */
    private async watch() {
        if (this.ended || this.reconnecting || this.asking || !this.loaded || !this.transportId || !this.conn.isOpen) return;
        this.asking = true;
        const generation = this.generation;
        try {
            const media = await this.conn.request(NS.media, this.transportId, { type: "GET_STATUS" });
            if (this.ended || generation !== this.generation || !this.loaded) return;
            const list: Json[] = Array.isArray(media.status) ? media.status : [];
            if (list.length === 0) {
                this.stuckAsks = 0;
                if (this.state === "IDLE" || ++this.emptyAsks < EMPTY_ASKS) return;
                this.emptyAsks = 0;
                logger.info(`[Cast] ${this.device.name} holds no songs any more and did not say why`);
                if (!this.playOn(this.index + 1)) this.state = "IDLE";
                return;
            }
            this.emptyAsks = 0;
            const at = Math.floor(this.position);
            if (this.state === "BUFFERING" && at === this.stuckAt) {
                if (++this.stuckAsks < STUCK_ASKS) return;
                this.stuckAsks = 0;
                logger.info(`[Cast] ${this.device.name} is stuck loading song ${this.index + 1} at ${at} s`);
                if (!this.stepOverError()) {
                    this.state = "IDLE";
                    this.error = "The speaker could not play this song";
                }
            } else {
                this.stuckAsks = 0;
                this.stuckAt = this.state === "BUFFERING" ? at : -1;
            }
        } catch {
            // A speaker that does not answer is the heartbeat's to deal with.
        } finally {
            this.asking = false;
        }
    }

    private listen(conn: CastConnection) {
        conn.on("message", (namespace: string, sourceId: string, data: Json) => {
            if (conn === this.conn) this.onMessage(namespace, sourceId, data);
        });
        conn.on("close", (reason: string) => {
            if (conn === this.conn) this.lost(reason);
        });
    }

    /**
     * The connection to the speaker closed. A speaker that was playing goes on playing the songs it holds,
     * so the cast is not over: the connection is made again, or the speaker would stop at the last of
     * those songs with nobody left to give it the next ones (a Wi-Fi hiccup while the phone sleeps).
     */
    private lost(reason: string) {
        if (this.state === "ENDED" || this.reconnecting) return;
        if (!this.established) {
            logger.info(`[Cast] Connection to ${this.device.name} closed: ${reason}`);
            this.finish(null);
            return;
        }
        logger.info(`[Cast] Connection to ${this.device.name} lost (${reason}), connecting again`);
        this.reconnecting = true;
        void this.reconnect();
    }

    /** Asked anew after every wait: the cast can end while a connection is being made. */
    private get ended(): boolean {
        return this.state === "ENDED";
    }

    private async reconnect() {
        const until = Date.now() + reconnectForMs;
        let wait = reconnectFirstMs;
        while (!this.ended) {
            await new Promise<void>((resolve) => {
                this.retryTimer = setTimeout(resolve, wait);
            });
            this.retryTimer = null;
            if (this.ended) return;
            try {
                await this.rejoin();
                this.reconnecting = false;
                if (this.ended) return;
                logger.info(`[Cast] Connected to ${this.device.name} again`);
                // It dropped again while it was being asked where it is.
                if (!this.conn.isOpen) this.lost("closed while connecting again");
                return;
            } catch (err) {
                this.conn.close("could not connect again");
                if (this.ended) return;
                if (Date.now() >= until) {
                    logger.info(`[Cast] ${this.device.name} stayed out of reach, the cast is over: ${(err as Error).message}`);
                    this.finish(null);
                    return;
                }
                wait = Math.min(wait * 2, RECONNECT_SLOWEST_MS);
            }
        }
    }

    /** Connects to the speaker anew and takes up the player that is still running on it. */
    private async rejoin() {
        const conn = new CastConnection(this.device.host, this.device.port);
        this.conn = conn;
        this.listen(conn);
        await conn.connect();
        // Its answer is read as any receiver status: a speaker whose player was stopped or taken over
        // meanwhile ends the cast.
        await conn.platformRequest({ type: "GET_STATUS" });
        if (this.ended || !this.transportId) return;
        conn.connectTo(this.transportId);
        if (!this.loaded) {
            // The connection dropped while the speaker was being given a queue.
            await this.load(0);
            return;
        }
        this.rejoining = true;
        try {
            const media = await conn.request(NS.media, this.transportId, { type: "GET_STATUS" });
            const list: Json[] = Array.isArray(media.status) ? media.status : [];
            // Nothing in the player any more: it played all it held and has been silent since.
            if (list.length === 0 && this.loaded && !this.playOn(this.loadedUntil)) this.state = "IDLE";
        } finally {
            this.rejoining = false;
        }
    }

    /**
     * The speaker played the last song it holds. Loads the queue from song `next`, or from its first song
     * when the queue is over and repeats. False when there is nothing more to play.
     */
    private playOn(next: number): boolean {
        const from = next < this.tracks.length ? next : this.repeat === "all" ? 0 : -1;
        if (from < 0) return false;
        // A queue is being loaded already: what the speaker says is about the one before it.
        if (!this.loaded) return true;
        if (next < this.tracks.length) logger.info(`[Cast] ${this.device.name} ran out of songs, playing on from song ${from + 1} of ${this.tracks.length}`);
        this.resumeAt(from);
        return true;
    }

    /**
     * Another queue for the speaker that is playing already (another playlist was picked while casting).
     * The player app on the speaker stays as it is and is given the new songs: stopping it and starting
     * it again takes seconds, leaves a moment in which nothing is cast, and fails on some speakers.
     */
    async replaceQueue(tracks: QueueTrack[], startIndex: number, startSeconds: number, mediaBase: string) {
        if (this.state === "ENDED" || !this.transportId) throw new Error("The speaker is not playing");
        this.generation++;
        this.errorsInARow = 0;
        this.tracks = tracks;
        this.mediaBase = mediaBase;
        this.index = startIndex;
        this.windowStart = startIndex;
        this.loadedUntil = startIndex;
        this.error = null;
        this.state = "BUFFERING";
        await this.load(startSeconds);
    }

    /** Plays the queue from another song of it, for a song the speaker does not hold. */
    private async loadFrom(index: number, startSeconds = 0) {
        if (this.state === "ENDED" || !this.transportId) throw new Error("The speaker is not playing");
        this.generation++;
        this.index = index;
        this.windowStart = index;
        this.loadedUntil = index;
        this.error = null;
        this.state = "BUFFERING";
        this.position = startSeconds;
        this.positionAt = Date.now();
        await this.load(startSeconds);
    }

    /**
     * Loads the queue from song `index` by the server's own doing (the speaker ran out, or gave up on a
     * song). A speaker that refuses that song too is given the one after it, as for any song it cannot play.
     */
    private resumeAt(index: number, startSeconds = 0) {
        const generation = this.generation + 1;
        this.loadFrom(index, startSeconds).catch((err) => {
            logger.warn(`[Cast] Could not play on at song ${index + 1} on ${this.device.name}: ${(err as Error).message}`);
            // Something newer was asked of the speaker meanwhile, or the cast is over.
            if (this.state === "ENDED" || generation !== this.generation || !this.conn.isOpen) return;
            this.position = 0;
            if (!this.stepOverError(true)) {
                this.state = "IDLE";
                this.error = "The speaker could not play this song";
            }
        });
    }

    /**
     * The speaker gave up on a song (it cannot decode the file, or the stream broke off): it stops there
     * and plays nothing more by itself. A song that broke off half-way is given again from that second,
     * once; otherwise the queue goes on with the next song. False when the cast stops: three songs in a
     * row failed, or there is no next song.
     */
    private stepOverError(refused = false): boolean {
        // A queue is being loaded already: what the speaker says is about the one before it.
        if (!refused && !this.loaded) return true;
        if (this.errorsInARow >= MAX_ERRORS_IN_A_ROW) return false;
        this.errorsInARow++;
        const at = this.currentPosition();
        const duration = this.tracks[this.index]?.duration || 0;
        const brokeOff = this.errorsInARow === 1 && at > RESTART_THRESHOLD_SECONDS && (duration <= 0 || at < duration - NEAR_END_SECONDS);
        if (brokeOff) {
            logger.info(`[Cast] ${this.device.name} stopped in song ${this.index + 1} at ${Math.round(at)} s with an error, giving it that song again from there`);
            this.resumeAt(this.index, at);
            return true;
        }
        const next = this.index + 1 < this.tracks.length ? this.index + 1 : this.repeat === "all" && this.tracks.length > 1 ? 0 : -1;
        if (next < 0) return false;
        logger.info(`[Cast] ${this.device.name} could not play song ${this.index + 1}, going on with song ${next + 1} of ${this.tracks.length}`);
        this.resumeAt(next);
        return true;
    }

    private async load(startSeconds: number) {
        if (!this.transportId) throw new Error("The speaker did not start the media player");
        const generation = this.generation;
        const index = this.index;
        // What the speaker says of the songs it is leaving is not about this queue.
        this.loaded = false;
        this.itemIds = null;
        this.carried = null;
        const items = await this.buildItems(index, this.windowEnd(index));
        let loaded: Json;
        try {
            loaded = await this.conn.request(NS.media, this.transportId, {
                type: "LOAD",
                media: items[0].media,
                autoplay: true,
                currentTime: Math.max(0, startSeconds),
                queueData: { items, startIndex: 0, repeatMode: this.speakerRepeat() },
            });
        } catch (err) {
            // A newer queue was given while the speaker was loading this one: the speaker cancels the
            // older load (LOAD_CANCELLED), which is what was asked for and not a failure of the cast.
            if (generation !== this.generation) return;
            throw err;
        }
        // Replaced again while the speaker was loading: the newer queue is the one that counts.
        if (generation !== this.generation) return;
        this.loadedUntil = index + items.length;
        this.loaded = true;
        this.readMediaStatus(loaded);
    }

    /**
     * What the speaker itself repeats. Only one song: it holds a window of the queue, so "all" on the
     * speaker would go round the window. The whole queue is started again from here when it ends.
     */
    private speakerRepeat() {
        return this.repeat === "one" ? "REPEAT_SINGLE" : "REPEAT_OFF";
    }

    async setRepeat(mode: CastRepeat) {
        if (this.repeat === mode) return;
        const before = this.speakerRepeat();
        this.repeat = mode;
        if (before !== this.speakerRepeat() && this.loaded && this.transportId && this.mediaSessionId !== null) {
            await this.mediaCommand({ type: "QUEUE_UPDATE", repeatMode: this.speakerRepeat() });
        }
    }

    /**
     * Other songs after the one that is playing (shuffle switched, a song added to the queue), without
     * a break in that song: the speaker drops the other songs it holds and is given the new ones.
     * When the speaker has not said which songs it holds, the queue is loaded again at the same second.
     */
    async updateQueue(tracks: QueueTrack[], mediaBase: string) {
        if (this.state === "ENDED" || !this.transportId) throw new Error("The speaker is not playing");
        const current = this.tracks[this.index];
        if (!current) return this.replaceQueue(tracks, 0, 0, mediaBase);
        let at = tracks.findIndex((track) => track.trackId === current.trackId);
        if (at < 0) {
            // The playing song is not in the new list: it plays on, and the list follows it.
            tracks = [current, ...tracks];
            at = 0;
        }
        const held = this.loadedUntil - this.windowStart;
        const keep = this.itemIds?.[this.index - this.windowStart];
        if (!this.loaded || this.appending || this.mediaSessionId === null || this.state === "IDLE"
            || !this.itemIds || this.itemIds.length !== held || keep === undefined || mediaBase !== this.mediaBase) {
            return this.replaceQueue(tracks, at, this.currentPosition(), mediaBase);
        }
        const remove = this.itemIds.filter((id) => id !== keep);
        this.generation++;
        this.tracks = tracks;
        this.index = at;
        this.windowStart = at;
        this.loadedUntil = at + 1;
        this.carried = { itemId: keep, index: at };
        this.itemIds = [keep];
        if (remove.length > 0) await this.mediaCommand({ type: "QUEUE_REMOVE", itemIds: remove });
        await this.appendWindow();
    }

    /** End (exclusive) of the window starting at `from`: at most WINDOW tracks and WINDOW_MAX_SECONDS. */
    windowEnd(from: number): number {
        const last = Math.min(this.tracks.length, from + WINDOW);
        let end = from;
        let seconds = 0;
        while (end < last) {
            const duration = this.tracks[end].duration || 0;
            if (end > from && seconds + duration > WINDOW_MAX_SECONDS) break;
            seconds += duration;
            end++;
        }
        return end;
    }

    private async ticket(): Promise<string> {
        const user = await prisma.user.findUnique({ where: { id: this.userId }, select: { id: true, tokenVersion: true } });
        if (!user) throw new Error("User not found");
        return generateStreamTicket(user);
    }

    private async buildItems(from: number, to: number) {
        const token = await this.ticket();
        return this.tracks.slice(from, to).map((track, offset) => {
            const format = castFormatForPath(track.filePath);
            const contentUrl = `${this.mediaBase}/api/library/tracks/${encodeURIComponent(track.trackId)}/stream?${new URLSearchParams({ quality: format.quality, token })}`;
            const images = track.cover ? [{ url: this.coverUrl(track.cover, token) }] : [];
            return {
                autoplay: true,
                preloadTime: 10,
                media: {
                    contentId: contentUrl,
                    contentUrl,
                    contentType: format.contentType,
                    streamType: "BUFFERED",
                    duration: track.duration || undefined,
                    metadata: { metadataType: 3, title: track.title, artist: track.artist, albumName: track.album, images },
                    customData: { kimaIndex: from + offset, trackId: track.trackId, q: this.generation },
                },
            };
        });
    }

    private coverUrl(cover: string, token: string): string {
        if (/^(https?:\/\/|native:)/.test(cover)) {
            return `${this.mediaBase}/api/library/cover-art?${new URLSearchParams({ url: cover, size: "500", token })}`;
        }
        return `${this.mediaBase}/api/library/cover-art/${encodeURIComponent(cover)}?${new URLSearchParams({ size: "500", token })}`;
    }

    private onMessage(namespace: string, sourceId: string, data: Json) {
        if (namespace === NS.receiver && data.type === "RECEIVER_STATUS") {
            this.readReceiverStatus(data);
        } else if (namespace === NS.media && data.type === "MEDIA_STATUS") {
            // While a queue is being loaded the speaker still reports on the one before it.
            if (this.loaded) this.readMediaStatus(data);
        } else if (namespace === NS.connection && data.type === "CLOSE" && sourceId === this.transportId) {
            this.finish("The speaker closed the player");
        }
    }

    private readReceiverStatus(data: Json) {
        const status = data.status as Json | undefined;
        if (!status) return;
        if (status.volume) {
            if (typeof status.volume.level === "number") this.volume = status.volume.level;
            this.muted = !!status.volume.muted;
        }
        const apps: Json[] = Array.isArray(status.applications) ? status.applications : [];
        const mine = apps.find((app) => app.appId === DEFAULT_MEDIA_RECEIVER);
        if (mine) {
            if (this.appSessionId && mine.sessionId !== this.appSessionId) {
                // The same player app was started again by someone else.
                this.finish("Another device started casting to this speaker");
                return;
            }
            this.appSessionId = mine.sessionId;
            this.transportId = mine.transportId;
        } else if (this.appSessionId) {
            this.finish("Casting was stopped on the speaker");
        }
    }

    private readMediaStatus(data: Json) {
        const list: Json[] = Array.isArray(data.status) ? data.status : [];
        const status = list[0];
        if (!status) return;
        if (typeof status.mediaSessionId === "number") this.mediaSessionId = status.mediaSessionId;
        if (Array.isArray(status.items)) {
            const ids = status.items.map((item: Json) => item?.itemId);
            this.itemIds = ids.every((id: unknown) => typeof id === "number") ? ids : null;
        }
        const custom = status.media?.customData ??
            (Array.isArray(status.items) ? status.items.find((i: Json) => i.itemId === status.currentItemId)?.media?.customData : undefined);
        if (this.carried && status.currentItemId === this.carried.itemId) {
            this.index = this.carried.index;
        } else if (custom && Number.isInteger(custom.kimaIndex) && (custom.q === undefined || custom.q === this.generation)) {
            // A place in the queue only counts for the queue it was given with.
            this.index = custom.kimaIndex;
        }
        if (typeof status.currentTime === "number") {
            this.position = status.currentTime;
            this.positionAt = Date.now();
        }
        // The volume in a media status is that of the stream inside the player app, which stays at 1.
        // What is heard and what the volume command sets is the speaker's own, in the receiver status.
        switch (status.playerState) {
            case "PLAYING":
                this.state = "PLAYING";
                this.errorsInARow = 0;
                break;
            case "PAUSED": this.state = "PAUSED"; break;
            case "BUFFERING": case "LOADING": this.state = "BUFFERING"; break;
            case "IDLE":
                if (status.idleReason === "ERROR") {
                    if (this.stepOverError()) break;
                    this.error = "The speaker could not play this song";
                }
                // Interrupted: another song is being loaded in its place, which is not the end of the cast.
                if (status.idleReason === "INTERRUPTED") break;
                // The speaker played all it holds. With songs left in the queue (the next ones could not be
                // added in time) it is given them now; a queue that repeats starts again from its first song.
                // After a time without a connection the place last heard is old: all it held was played.
                if (status.idleReason === "FINISHED" && this.playOn(this.rejoining ? this.loadedUntil : this.index + 1)) break;
                if (status.idleReason) {
                    if (this.state !== "IDLE") logger.info(`[Cast] ${this.device.name} stopped playing at song ${this.index + 1} of ${this.tracks.length} (${String(status.idleReason)})`);
                    this.state = "IDLE";
                }
                break;
        }
        if (this.loadedUntil - this.index <= APPEND_WHEN_LEFT && this.loadedUntil < this.tracks.length) void this.appendWindow();
    }

    private appendWindow(): Promise<void> {
        if (this.appending) return this.appending;
        if (!this.loaded || !this.transportId || this.mediaSessionId === null) return Promise.resolve();
        // Nothing left to add: "next" on the last song asked the speaker to insert an empty list.
        if (this.loadedUntil >= this.tracks.length) return Promise.resolve();
        this.appending = this.addWindow().finally(() => {
            this.appending = null;
        });
        return this.appending;
    }

    private async addWindow() {
        if (!this.transportId || this.mediaSessionId === null) return;
        const generation = this.generation;
        try {
            const from = this.loadedUntil;
            const to = this.windowEnd(from);
            const items = await this.buildItems(from, to);
            if (generation !== this.generation) return;
            await this.conn.request(NS.media, this.transportId, { type: "QUEUE_INSERT", mediaSessionId: this.mediaSessionId, items });
            if (generation === this.generation) this.loadedUntil = to;
        } catch (err) {
            logger.warn(`[Cast] Could not add the next songs on ${this.device.name}: ${(err as Error).message}`);
        }
    }

    private mediaCommand(data: Json) {
        if (!this.transportId || this.mediaSessionId === null) throw new Error("Nothing is playing on the speaker");
        return this.conn.request(NS.media, this.transportId, { ...data, mediaSessionId: this.mediaSessionId })
            .then((reply) => this.readMediaStatus(reply));
    }

    currentPosition() {
        return this.state === "PLAYING" ? this.position + (Date.now() - this.positionAt) / 1000 : this.position;
    }

    async control(action: string, value?: number) {
        switch (action) {
            case "play": return this.mediaCommand({ type: "PLAY" });
            case "pause": return this.mediaCommand({ type: "PAUSE" });
            case "next":
                if (this.index + 1 >= this.loadedUntil) await this.appendWindow();
                return this.mediaCommand({ type: "QUEUE_UPDATE", jump: 1 });
            case "previous":
                if (this.currentPosition() > RESTART_THRESHOLD_SECONDS || this.index <= 0) {
                    return this.mediaCommand({ type: "SEEK", currentTime: 0 });
                }
                // The speaker holds the songs from the one the cast started at. The song before that
                // one is not on it, so it is loaded: without this, "previous" on the song that was
                // picked from the middle of a list only ever started that song again.
                if (this.index <= this.windowStart) return this.loadFrom(this.index - 1);
                return this.mediaCommand({ type: "QUEUE_UPDATE", jump: -1 });
            case "seek":
                if (typeof value !== "number" || !Number.isFinite(value) || value < 0) throw new Error("Invalid position");
                return this.mediaCommand({ type: "SEEK", currentTime: value });
            case "volume":
                if (typeof value !== "number" || !Number.isFinite(value)) throw new Error("Invalid volume");
                await this.conn.platformRequest({ type: "SET_VOLUME", volume: { level: Math.min(1, Math.max(0, value)) } });
                this.volume = Math.min(1, Math.max(0, value));
                return;
            default:
                throw new Error("Unknown action");
        }
    }

    async stop(waitMs?: number) {
        try {
            if (this.appSessionId) {
                const stopped = this.conn.platformRequest({ type: "STOP", sessionId: this.appSessionId });
                if (waitMs === undefined) {
                    await stopped;
                } else {
                    let timer: NodeJS.Timeout | undefined;
                    await Promise.race([
                        stopped,
                        new Promise<void>((resolve) => {
                            timer = setTimeout(resolve, waitMs);
                        }),
                    ]).finally(() => clearTimeout(timer));
                }
            }
        } catch {
            /* the speaker may already be gone */
        }
        this.finish(null);
    }

    finish(error: string | null) {
        if (this.state === "ENDED") return;
        if (error) this.error = error;
        this.state = "ENDED";
        if (this.retryTimer) clearTimeout(this.retryTimer);
        this.retryTimer = null;
        if (this.watchTimer) clearInterval(this.watchTimer);
        this.watchTimer = null;
        this.conn.close("session ended");
        this.onEnd(this);
    }

    view(): CastStatus {
        const track = this.tracks[this.index] ?? null;
        return {
            active: this.state !== "ENDED",
            device: { id: this.device.id, name: this.device.name },
            state: this.state,
            index: this.index,
            queueLength: this.tracks.length,
            track: track && {
                id: track.trackId, title: track.title, artist: track.artist, album: track.album,
                duration: track.duration, coverUrl: track.cover,
            },
            position: Math.round(this.currentPosition() * 10) / 10,
            volume: this.volume,
            muted: this.muted,
            error: this.error,
            repeat: this.repeat,
        };
    }
}

const sessions = new Map<string, CastSession>();
/** Why the last session of a user ended, shown once to that user. */
const lastErrors = new Map<string, string>();

async function loadQueue(trackIds: string[]): Promise<QueueTrack[]> {
    const rows = await prisma.track.findMany({
        where: { id: { in: trackIds }, corrupt: false, missingSince: null },
        select: {
            id: true, title: true, displayTitle: true, filePath: true, duration: true,
            album: { select: { title: true, displayTitle: true, coverUrl: true, userCoverUrl: true,
                artist: { select: { name: true, displayName: true } } } },
        },
    });
    const byId = new Map(rows.map((row) => [row.id, row]));
    return trackIds.flatMap((id) => {
        const row = byId.get(id);
        if (!row) return [];
        return [{
            trackId: row.id,
            filePath: row.filePath,
            title: overrideOr(row.displayTitle, row.title),
            artist: overrideOr(row.album.artist.displayName, row.album.artist.name),
            album: overrideOr(row.album.displayTitle, row.album.title),
            cover: effectiveAlbumCover(row.album),
            duration: row.duration,
        }];
    });
}

export async function startCast(options: {
    userId: string;
    device: CastDevice;
    trackIds: string[];
    startIndex: number;
    startSeconds: number;
    mediaBase: string;
    repeat?: CastRepeat;
}): Promise<CastStatus> {
    // At most MAX_QUEUE songs, taken around the start song so it is always included.
    const requestedStart = Math.min(Math.max(0, Math.floor(options.startIndex) || 0), Math.max(0, options.trackIds.length - 1));
    const sliceFrom = Math.max(0, Math.min(requestedStart - Math.floor(MAX_QUEUE / 2), options.trackIds.length - MAX_QUEUE));
    const requested = options.trackIds.slice(sliceFrom, sliceFrom + MAX_QUEUE);
    const start = requestedStart - sliceFrom;
    const startId = requested[start];
    const tracks = await loadQueue(requested);
    if (tracks.length === 0) throw new Error("None of these songs can be cast");
    // loadQueue keeps the requested order and drops songs that cannot be cast, so
    // the start song's position is the number of castable songs before it (a
    // queue may repeat a song, so this is by position, not by id). When the
    // start song itself cannot be cast, the same position is the next castable
    // song after it; past the end, the last one. Never song 1 by accident.
    const castable = new Set(tracks.map((t) => t.trackId));
    const castableBefore = requested.slice(0, start).filter((id) => castable.has(id)).length;
    const index = Math.min(castableBefore, tracks.length - 1);
    // The resume position belongs to the start song only.
    const startSeconds = castable.has(startId) ? options.startSeconds : 0;

    // One session per person, and one per speaker: a new cast replaces both.
    // The person's previous speaker is told to stop: closing the connection
    // alone leaves it playing the rest of its loaded songs, out of reach.
    const previous = sessions.get(options.userId);
    // The same speaker again, with other songs: it keeps playing and is given the new queue.
    if (previous && previous.device.host === options.device.host && previous.device.port === options.device.port && previous.state !== "ENDED") {
        try {
            if (options.repeat) previous.repeat = options.repeat;
            await previous.replaceQueue(tracks, index, startSeconds, options.mediaBase);
            if (sessions.get(options.userId) === previous) {
                lastErrors.delete(options.userId);
                return previous.view();
            }
        } catch (err) {
            // Started anew below, as for a speaker that was not playing.
            logger.warn(`[Cast] Could not give ${previous.device.name} a new queue, starting it again: ${(err as Error).message}`);
        }
    }
    if (previous) await previous.stop(STOP_WAIT_MS);
    for (const other of sessions.values()) {
        if (other.device.host === options.device.host) other.finish("Another person started casting to this speaker");
    }
    lastErrors.delete(options.userId);

    const session = new CastSession(options.userId, options.device, tracks, index, options.mediaBase, (ended) => {
        if (sessions.get(ended.userId) === ended) sessions.delete(ended.userId);
        if (ended.error) lastErrors.set(ended.userId, ended.error);
    });
    sessions.set(options.userId, session);
    if (options.repeat) session.repeat = options.repeat;
    try {
        await session.start(startSeconds);
    } catch (err) {
        session.finish(null);
        lastErrors.delete(options.userId);
        throw err;
    }
    return session.view();
}

export function castStatus(userId: string): CastStatus {
    const session = sessions.get(userId);
    if (session) return session.view();
    return {
        active: false, device: null, state: "ENDED", index: 0, queueLength: 0, track: null,
        position: 0, volume: null, muted: false, error: lastErrors.get(userId) ?? null, repeat: "off",
    };
}

export async function controlCast(userId: string, action: string, value?: number): Promise<CastStatus> {
    const session = sessions.get(userId);
    if (!session) throw new Error("Nothing is being cast");
    await session.control(action, value);
    return session.view();
}

/**
 * Changes what follows the playing song, how the queue repeats, or both, without a break in that song.
 * The songs that cannot be cast are left out, as at the start of a cast.
 */
export async function updateCastQueue(userId: string, change: { trackIds?: string[]; repeat?: CastRepeat; mediaBase?: string }): Promise<CastStatus> {
    const session = sessions.get(userId);
    if (!session) throw new Error("Nothing is being cast");
    if (change.repeat) await session.setRepeat(change.repeat);
    if (change.trackIds) {
        const tracks = await loadQueue(change.trackIds.slice(0, MAX_QUEUE));
        if (tracks.length === 0) throw new Error("None of these songs can be cast");
        if (sessions.get(userId) !== session) throw new Error("Nothing is being cast");
        await session.updateQueue(tracks, change.mediaBase ?? session.mediaBase);
    }
    return session.view();
}

export async function stopCast(userId: string): Promise<void> {
    lastErrors.delete(userId);
    await sessions.get(userId)?.stop();
    lastErrors.delete(userId);
}

/** For tests and shutdown. */
export function endAllCastSessions() {
    for (const session of Array.from(sessions.values())) session.finish(null);
    sessions.clear();
    lastErrors.clear();
}
