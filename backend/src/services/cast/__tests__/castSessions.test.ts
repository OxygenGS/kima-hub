import tls from "tls";
import fs from "fs";
import os from "os";
import path from "path";
import { execFileSync } from "child_process";
import { CastFrameReader, encodeCastMessage, NS } from "../castProtocol";

jest.mock("../../../utils/db", () => ({
    prisma: {
        user: { findUnique: jest.fn().mockResolvedValue({ id: "u1", tokenVersion: 0 }) },
        track: { findMany: jest.fn() },
    },
}));
jest.mock("../../../middleware/auth", () => ({ generateStreamTicket: () => "TICKET" }));

import { prisma } from "../../../utils/db";
import { castStatus, controlCast, endAllCastSessions, normalizeMediaBase, setCastReconnectTimes, setCastWatchTime, startCast, stopCast, updateCastQueue } from "../castSessions";

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

/** A minimal Cast device: platform receiver plus the Default Media Receiver's queue. */
class FakeSpeaker {
    server!: tls.Server;
    port = 0;
    received: Array<{ namespace: string; destination: string; data: Json }> = [];
    items: Json[] = [];
    current = 0;
    state = "PLAYING";
    appRunning = false;
    sockets: tls.TLSSocket[] = [];
    respond = true;
    holdLoads = false;
    heldLoad: { socket: tls.TLSSocket; from: string; requestId: number } | null = null;

    listen(key: Buffer, cert: Buffer) {
        return this.listenOn(0, key, cert);
    }

    async listenOn(port: number, key: Buffer, cert: Buffer) {
        this.server = tls.createServer({ key, cert }, (socket) => {
            this.sockets.push(socket);
            const reader = new CastFrameReader();
            socket.on("data", (chunk) => {
                for (const m of reader.push(chunk)) {
                    const data = JSON.parse(m.payload);
                    this.received.push({ namespace: m.namespace, destination: m.destinationId, data });
                    if (this.respond) this.handle(socket, m.namespace, m.sourceId, data);
                }
            });
            socket.on("error", () => {});
        });
        await new Promise<void>((r) => this.server.listen(port, "127.0.0.1", r));
        this.port = (this.server.address() as { port: number }).port;
    }

    send(socket: tls.TLSSocket, namespace: string, from: string, to: string, data: Json) {
        socket.write(encodeCastMessage({ sourceId: from, destinationId: to, namespace, payload: JSON.stringify(data) }));
    }

    receiverStatus(requestId = 0) {
        return {
            type: "RECEIVER_STATUS", requestId,
            status: {
                volume: { level: 0.4, muted: false },
                applications: this.appRunning ? [{ appId: "CC1AD845", sessionId: "app-1", transportId: "web-7" }] : [],
            },
        };
    }

    /** The speaker numbers every song it is given, and never uses a number twice. */
    nextItemId = 1;
    repeatMode = "REPEAT_OFF";
    /** A speaker that does not list the songs it holds. */
    listItems = true;

    take(items: Json[]) {
        return items.map((item) => ({ ...item, itemId: this.nextItemId++ }));
    }

    mediaStatus(requestId = 0) {
        const item = this.items[this.current];
        return {
            type: "MEDIA_STATUS", requestId,
            // As a real speaker does: the stream's own volume, always full, beside the speaker's in the receiver status.
            status: [{
                mediaSessionId: 9, playerState: this.state, currentTime: 12, currentItemId: item?.itemId, media: item?.media,
                volume: { level: 1, muted: false }, repeatMode: this.repeatMode,
                ...(this.listItems ? { items: this.items.map((i) => ({ itemId: i.itemId })) } : {}),
            }],
        };
    }

    handle(socket: tls.TLSSocket, ns: string, from: string, d: Json) {
        if (ns === NS.receiver && d.type === "LAUNCH") {
            this.appRunning = true;
            this.send(socket, ns, "receiver-0", from, this.receiverStatus(d.requestId));
        } else if (ns === NS.receiver && d.type === "GET_STATUS") {
            this.send(socket, ns, "receiver-0", from, this.receiverStatus(d.requestId));
        } else if (ns === NS.receiver && d.type === "SET_VOLUME") {
            this.send(socket, ns, "receiver-0", from, { ...this.receiverStatus(d.requestId), status: { ...this.receiverStatus().status, volume: d.volume } });
        } else if (ns === NS.receiver && d.type === "STOP") {
            this.appRunning = false;
            this.send(socket, ns, "receiver-0", from, this.receiverStatus(d.requestId));
        } else if (ns === NS.media) {
            if (d.type === "LOAD" && this.refuseLoadsOf && d.queueData.items[0].media.customData.trackId === this.refuseLoadsOf) {
                this.send(socket, ns, "web-7", from, { type: "LOAD_FAILED", requestId: d.requestId });
                return;
            }
            if (d.type === "LOAD") {
                this.items = this.take(d.queueData.items);
                this.current = d.queueData.startIndex;
                this.repeatMode = d.queueData.repeatMode;
            } else if (d.type === "QUEUE_INSERT") {
                this.items.push(...this.take(d.items));
            } else if (d.type === "QUEUE_REMOVE") {
                const playing = this.items[this.current];
                this.items = this.items.filter((i) => !d.itemIds.includes(i.itemId));
                this.current = Math.max(0, this.items.indexOf(playing));
            } else if (d.type === "QUEUE_UPDATE") {
                if (d.repeatMode) this.repeatMode = d.repeatMode;
                if (typeof d.jump === "number") this.current = Math.min(this.items.length - 1, Math.max(0, this.current + d.jump));
            } else if (d.type === "PAUSE") {
                this.state = "PAUSED";
            } else if (d.type === "PLAY") {
                this.state = "PLAYING";
            }
            if (d.type === "LOAD" && this.holdLoads) {
                // A speaker that is still loading when the next LOAD comes cancels the one before it.
                const held = this.heldLoad;
                this.heldLoad = { socket, from, requestId: d.requestId };
                if (held) this.send(held.socket, ns, "web-7", held.from, { type: "LOAD_CANCELLED", requestId: held.requestId });
                return;
            }
            if (d.type === "LOAD") this.playedOut = false;
            // A player that played all it was given holds nothing, and says so.
            this.send(socket, ns, "web-7", from, this.playedOut ? { type: "MEDIA_STATUS", requestId: d.requestId, status: [] } : this.mediaStatus(d.requestId));
        }
    }

    /** A song the speaker will not load. */
    refuseLoadsOf: string | null = null;

    /** The player played the last song it held. */
    playedOut = false;

    /** The connection drops (Wi-Fi), the speaker itself plays on. */
    drop() {
        for (const s of this.sockets) s.destroy();
        this.sockets = [];
    }

    /** Answers the LOAD that is still waiting. */
    finishLoad() {
        const held = this.heldLoad;
        this.heldLoad = null;
        this.holdLoads = false;
        if (held) this.send(held.socket, NS.media, "web-7", held.from, this.mediaStatus(held.requestId));
    }

    /** The speaker moves to another song on its own (the previous one finished). */
    advance(n = 1) {
        this.current += n;
        for (const s of this.sockets) this.send(s, NS.media, "web-7", "sender-kima", this.mediaStatus());
    }

    /** The speaker says something of its own accord. */
    say(data: Json) {
        for (const s of this.sockets) this.send(s, NS.media, "web-7", "sender-kima", data);
    }

    close() {
        for (const s of this.sockets) s.destroy();
        return new Promise<void>((r) => this.server.close(() => r()));
    }
}

let key: Buffer;
let cert: Buffer;
beforeAll(() => {
    // Cast devices use self-signed certificates; so does the fake one.
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kima-cast-"));
    execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-subj", "/CN=fake-speaker", "-days", "1",
        "-keyout", path.join(dir, "key.pem"), "-out", path.join(dir, "cert.pem")], { stdio: "ignore" });
    key = fs.readFileSync(path.join(dir, "key.pem"));
    cert = fs.readFileSync(path.join(dir, "cert.pem"));
    fs.rmSync(dir, { recursive: true, force: true });
});

function tracks(n: number) {
    return Array.from({ length: n }, (_, i) => ({
        id: `t${i}`, title: `Song ${i}`, displayTitle: null, filePath: i % 2 ? `/m/${i}.m4a` : `/m/${i}.flac`, duration: 200,
        album: { title: "Album", displayTitle: null, coverUrl: i === 0 ? "cover-0" : null, userCoverUrl: null,
            artist: { name: "Artist", displayName: null } },
    }));
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
let speaker: FakeSpeaker;

beforeEach(async () => {
    setCastReconnectTimes(1_000, 40);
    setCastWatchTime(60_000);
    speaker = new FakeSpeaker();
    await speaker.listen(key, cert);
});
afterEach(async () => {
    endAllCastSessions();
    await speaker.close();
});

function device() {
    return { id: "dev1", name: "Soundbar", host: "127.0.0.1", port: speaker.port, source: "added" as const, model: null };
}

it("launches the media receiver and loads the queue from the current song with ticketed absolute URLs", async () => {
    (prisma.track.findMany as jest.Mock).mockResolvedValue(tracks(3));
    const status = await startCast({ userId: "u1", device: device(), trackIds: ["t0", "t1", "t2"], startIndex: 1, startSeconds: 42, mediaBase: "https://kima.test" });

    expect(speaker.received.find((m) => m.data.type === "LAUNCH")?.data.appId).toBe("CC1AD845");
    const load = speaker.received.find((m) => m.data.type === "LOAD")!;
    expect(load.destination).toBe("web-7");
    expect(load.data.currentTime).toBe(42);
    expect(load.data.queueData.items).toHaveLength(2);
    const first = load.data.queueData.items[0].media;
    expect(first.contentUrl).toBe("https://kima.test/api/library/tracks/t1/stream?quality=high&token=TICKET");
    expect(first.contentType).toBe("audio/mpeg"); // .m4a goes as the 320 kbps MP3
    expect(load.data.queueData.items[1].media.contentUrl).toContain("quality=original");
    expect(load.data.queueData.items[1].media.contentType).toBe("audio/flac");
    // The speaker's own volume, not the stream's, which is always full.
    expect(status).toMatchObject({ active: true, state: "PLAYING", index: 1, device: { name: "Soundbar" }, track: { id: "t1" }, volume: 0.4 });
});

it("follows the speaker through the queue and controls it", async () => {
    (prisma.track.findMany as jest.Mock).mockResolvedValue(tracks(3));
    await startCast({ userId: "u1", device: device(), trackIds: ["t0", "t1", "t2"], startIndex: 0, startSeconds: 0, mediaBase: "https://kima.test" });

    speaker.advance();
    await wait(50);
    expect(castStatus("u1").track?.id).toBe("t1");

    expect((await controlCast("u1", "pause")).state).toBe("PAUSED");
    expect((await controlCast("u1", "play")).state).toBe("PLAYING");
    expect((await controlCast("u1", "next")).track?.id).toBe("t2");
    // 12 s into the song: "previous" restarts it, like any player.
    await controlCast("u1", "previous");
    expect(speaker.received.at(-1)?.data).toMatchObject({ type: "SEEK", currentTime: 0, mediaSessionId: 9 });
    expect((await controlCast("u1", "volume", 0.7)).volume).toBe(0.7);
    // What the player says next does not put the volume back to full.
    expect((await controlCast("u1", "pause")).volume).toBe(0.7);
});

it("appends the next window before the speaker runs out, with fresh tickets", async () => {
    (prisma.track.findMany as jest.Mock).mockResolvedValue(tracks(40));
    await startCast({ userId: "u1", device: device(), trackIds: tracks(40).map((t) => t.id), startIndex: 0, startSeconds: 0, mediaBase: "https://kima.test" });
    expect(speaker.items).toHaveLength(25);
    expect(speaker.received.some((m) => m.data.type === "QUEUE_INSERT")).toBe(false);
    speaker.advance(22);
    await wait(100);
    const insert = speaker.received.find((m) => m.data.type === "QUEUE_INSERT");
    expect(speaker.received.filter((m) => m.data.type === "QUEUE_INSERT")).toHaveLength(1);
    expect(insert?.data.items).toHaveLength(15);
    expect(insert?.data.items[0].media.customData).toMatchObject({ kimaIndex: 25, trackId: "t25" });
    expect(speaker.items).toHaveLength(40);
});

it("ends the session when the speaker stops the player, and reports why", async () => {
    (prisma.track.findMany as jest.Mock).mockResolvedValue(tracks(2));
    await startCast({ userId: "u1", device: device(), trackIds: ["t0", "t1"], startIndex: 0, startSeconds: 0, mediaBase: "https://kima.test" });
    speaker.appRunning = false;
    for (const s of speaker.sockets) speaker.send(s, NS.receiver, "receiver-0", "sender-kima", speaker.receiverStatus());
    await wait(50);
    expect(castStatus("u1")).toMatchObject({ active: false, error: "Casting was stopped on the speaker" });
});

it("stops the player on the speaker when the person stops casting", async () => {
    (prisma.track.findMany as jest.Mock).mockResolvedValue(tracks(2));
    await startCast({ userId: "u1", device: device(), trackIds: ["t0", "t1"], startIndex: 0, startSeconds: 0, mediaBase: "https://kima.test" });
    await stopCast("u1");
    expect(speaker.received.find((m) => m.data.type === "STOP")?.data).toMatchObject({ sessionId: "app-1" });
    expect(castStatus("u1")).toMatchObject({ active: false, error: null });
});

it("fails cleanly when nothing listens at the address", async () => {
    (prisma.track.findMany as jest.Mock).mockResolvedValue(tracks(1));
    await speaker.close();
    await expect(startCast({ userId: "u1", device: device(), trackIds: ["t0"], startIndex: 0, startSeconds: 0, mediaBase: "https://kima.test" }))
        .rejects.toThrow();
    expect(castStatus("u1").active).toBe(false);
    speaker = new FakeSpeaker();
    await speaker.listen(key, cert);
});

describe("normalizeMediaBase", () => {
    it("keeps the origin and base path", () => {
        expect(normalizeMediaBase("https://music.example/kima/")).toBe("https://music.example/kima");
        expect(normalizeMediaBase("http://192.168.1.10:3030")).toBe("http://192.168.1.10:3030");
    });
    it.each(["javascript:alert(1)", "https://u:p@x.test", "https://x.test/?a=1", "not a url", 5])("refuses %p", (v) => {
        expect(() => normalizeMediaBase(v)).toThrow();
    });
});

it("tells the previous speaker to stop when the person casts somewhere else", async () => {
    (prisma.track.findMany as jest.Mock).mockResolvedValue(tracks(2));
    const other = new FakeSpeaker();
    await other.listen(key, cert);
    try {
        await startCast({ userId: "u1", device: device(), trackIds: ["t0", "t1"], startIndex: 0, startSeconds: 0, mediaBase: "https://kima.test" });
        await startCast({
            userId: "u1",
            device: { id: "dev2", name: "Kitchen", host: "localhost", port: other.port, source: "added", model: null },
            trackIds: ["t0", "t1"], startIndex: 0, startSeconds: 0, mediaBase: "https://kima.test",
        });
        expect(speaker.received.find((m) => m.data.type === "STOP")?.data).toMatchObject({ sessionId: "app-1" });
        expect(castStatus("u1")).toMatchObject({ active: true, device: { name: "Kitchen" } });
    } finally {
        endAllCastSessions();
        await other.close();
    }
});

it("gives the speaker that is playing a new queue without stopping it (another playlist while casting)", async () => {
    (prisma.track.findMany as jest.Mock).mockResolvedValue(tracks(4));
    await startCast({ userId: "u1", device: device(), trackIds: ["t0", "t1"], startIndex: 0, startSeconds: 30, mediaBase: "https://kima.test" });
    await controlCast("u1", "volume", 0.7);

    // The speaker's id is looked up anew for every cast: the same speaker may come as another object.
    const status = await startCast({ userId: "u1", device: { ...device() }, trackIds: ["t3", "t2", "t1"], startIndex: 0, startSeconds: 0, mediaBase: "https://kima.test" });

    expect(speaker.received.filter((m) => m.data.type === "LAUNCH")).toHaveLength(1);
    expect(speaker.received.some((m) => m.data.type === "STOP")).toBe(false);
    const loads = speaker.received.filter((m) => m.data.type === "LOAD");
    expect(loads).toHaveLength(2);
    expect(loads[1].destination).toBe("web-7");
    expect(loads[1].data.currentTime).toBe(0);
    expect(loads[1].data.queueData.items.map((i: any) => i.media.customData.trackId)).toEqual(["t3", "t2", "t1"]);
    expect(status).toMatchObject({ active: true, state: "PLAYING", index: 0, queueLength: 3, track: { id: "t3" }, volume: 0.7 });
    // The new queue is followed like the first.
    speaker.advance();
    await wait(50);
    expect(castStatus("u1").track?.id).toBe("t2");
    expect((await controlCast("u1", "next")).track?.id).toBe("t1");
});

it("does not take the song a new one interrupts for the end of the queue", async () => {
    (prisma.track.findMany as jest.Mock).mockResolvedValue(tracks(2));
    await startCast({ userId: "u1", device: device(), trackIds: ["t0", "t1"], startIndex: 0, startSeconds: 0, mediaBase: "https://kima.test" });

    speaker.say({ type: "MEDIA_STATUS", requestId: 0, status: [{ mediaSessionId: 9, playerState: "IDLE", idleReason: "INTERRUPTED" }] });
    await wait(50);

    expect(castStatus("u1")).toMatchObject({ active: true, state: "PLAYING" });
});

it("resumes the start song at its position even when earlier songs cannot be cast", async () => {
    // "gone" is not returned by the database (missing or corrupt).
    (prisma.track.findMany as jest.Mock).mockResolvedValue(tracks(2));
    await startCast({ userId: "u1", device: device(), trackIds: ["gone", "t0", "t1"], startIndex: 2, startSeconds: 42, mediaBase: "https://kima.test" });
    const load = speaker.received.find((m) => m.data.type === "LOAD")!;
    expect(load.data.queueData.items[0].media.customData.trackId).toBe("t1");
    expect(load.data.currentTime).toBe(42);
});

it("starts at the next castable song, from its beginning, when the start song cannot be cast", async () => {
    (prisma.track.findMany as jest.Mock).mockResolvedValue(tracks(3).filter((t) => t.id !== "t1"));
    await startCast({ userId: "u1", device: device(), trackIds: ["t0", "t1", "t2"], startIndex: 1, startSeconds: 42, mediaBase: "https://kima.test" });
    const load = speaker.received.find((m) => m.data.type === "LOAD")!;
    expect(load.data.queueData.items[0].media.customData.trackId).toBe("t2");
    expect(load.data.currentTime).toBe(0);
});

it("keeps a window of long songs short enough for its stream tickets", async () => {
    (prisma.track.findMany as jest.Mock).mockResolvedValue(tracks(5).map((t) => ({ ...t, duration: 3600 })));
    await startCast({ userId: "u1", device: device(), trackIds: tracks(5).map((t) => t.id), startIndex: 0, startSeconds: 0, mediaBase: "https://kima.test" });
    const load = speaker.received.find((m) => m.data.type === "LOAD")!;
    expect(load.data.queueData.items).toHaveLength(1);
});

it("goes to the song before the one the cast started at", async () => {
    (prisma.track.findMany as jest.Mock).mockResolvedValue(tracks(4));
    await startCast({ userId: "u1", device: device(), trackIds: ["t0", "t1", "t2", "t3"], startIndex: 2, startSeconds: 0, mediaBase: "https://kima.test" });
    // The speaker holds t2 and t3 only, and the song has just begun.
    speaker.say({ type: "MEDIA_STATUS", requestId: 0, status: [{ mediaSessionId: 9, playerState: "PLAYING", currentTime: 1, currentItemId: speaker.items[0].itemId, media: speaker.items[0].media }] });
    await wait(50);

    const status = await controlCast("u1", "previous");

    const loads = speaker.received.filter((m) => m.data.type === "LOAD");
    expect(loads).toHaveLength(2);
    expect(loads[1].data.currentTime).toBe(0);
    expect(loads[1].data.queueData.items.map((i: any) => i.media.customData.trackId)).toEqual(["t1", "t2", "t3"]);
    expect(speaker.received.some((m) => m.data.type === "STOP")).toBe(false);
    expect(status).toMatchObject({ active: true, index: 1, track: { id: "t1" } });
    // And on from there, like any other song of the queue.
    expect((await controlCast("u1", "next")).track?.id).toBe("t2");
});

it("starts the first song of the queue again on previous", async () => {
    (prisma.track.findMany as jest.Mock).mockResolvedValue(tracks(2));
    await startCast({ userId: "u1", device: device(), trackIds: ["t0", "t1"], startIndex: 0, startSeconds: 0, mediaBase: "https://kima.test" });
    speaker.say({ type: "MEDIA_STATUS", requestId: 0, status: [{ mediaSessionId: 9, playerState: "PLAYING", currentTime: 1, currentItemId: speaker.items[0].itemId, media: speaker.items[0].media }] });
    await wait(50);

    await controlCast("u1", "previous");

    expect(speaker.received.filter((m) => m.data.type === "LOAD")).toHaveLength(1);
    expect(speaker.received.at(-1)?.data).toMatchObject({ type: "SEEK", currentTime: 0 });
});

it("keeps casting the newest queue when two are picked quickly after each other", async () => {
    (prisma.track.findMany as jest.Mock).mockResolvedValue(tracks(4));
    await startCast({ userId: "u1", device: device(), trackIds: ["t0"], startIndex: 0, startSeconds: 0, mediaBase: "https://kima.test" });

    speaker.holdLoads = true;
    const first = startCast({ userId: "u1", device: device(), trackIds: ["t1"], startIndex: 0, startSeconds: 0, mediaBase: "https://kima.test" });
    await wait(50);
    const second = startCast({ userId: "u1", device: device(), trackIds: ["t2", "t3"], startIndex: 0, startSeconds: 0, mediaBase: "https://kima.test" });
    await wait(50);
    speaker.finishLoad();
    await Promise.all([first, second]);

    // The cancelled load is not a failed cast: the speaker is not stopped and started again for it.
    expect(speaker.received.some((m) => m.data.type === "STOP")).toBe(false);
    expect(speaker.received.filter((m) => m.data.type === "LAUNCH")).toHaveLength(1);
    expect(castStatus("u1")).toMatchObject({ active: true, queueLength: 2, track: { id: "t2" } });
});

it("does not ask the speaker to add songs when next is pressed on the last one", async () => {
    (prisma.track.findMany as jest.Mock).mockResolvedValue(tracks(2));
    await startCast({ userId: "u1", device: device(), trackIds: ["t0", "t1"], startIndex: 1, startSeconds: 0, mediaBase: "https://kima.test" });

    await controlCast("u1", "next");

    expect(speaker.received.some((m) => m.data.type === "QUEUE_INSERT")).toBe(false);
    expect(speaker.received.at(-1)?.data).toMatchObject({ type: "QUEUE_UPDATE", jump: 1 });
});

describe("the queue changes under the playing song", () => {
    const ids = (items: Json[]) => items.map((i) => i.media.customData.trackId);

    it("gives the speaker other songs after the playing one without loading it again (shuffle)", async () => {
        (prisma.track.findMany as jest.Mock).mockResolvedValue(tracks(5));
        await startCast({ userId: "u1", device: device(), trackIds: ["t0", "t1", "t2", "t3", "t4"], startIndex: 0, startSeconds: 0, mediaBase: "https://kima.test" });
        speaker.advance();
        await wait(50);
        expect(castStatus("u1").track?.id).toBe("t1");

        const status = await updateCastQueue("u1", { trackIds: ["t1", "t4", "t0", "t3", "t2"] });

        expect(speaker.received.filter((m) => m.data.type === "LOAD")).toHaveLength(1);
        expect(speaker.received.find((m) => m.data.type === "QUEUE_REMOVE")?.data.itemIds).toEqual([1, 3, 4, 5]);
        expect(ids(speaker.items)).toEqual(["t1", "t4", "t0", "t3", "t2"]);
        expect(status).toMatchObject({ active: true, index: 0, queueLength: 5, track: { id: "t1" } });
        // The playing song still carries its old place; the songs after it are followed in the new order.
        speaker.say(speaker.mediaStatus());
        await wait(50);
        expect(castStatus("u1")).toMatchObject({ index: 0, track: { id: "t1" } });
        expect((await controlCast("u1", "next")).track?.id).toBe("t4");
        expect((await controlCast("u1", "next")).track?.id).toBe("t0");
    });

    it("keeps the playing song when the new list does not hold it", async () => {
        (prisma.track.findMany as jest.Mock).mockResolvedValue(tracks(4));
        await startCast({ userId: "u1", device: device(), trackIds: ["t0", "t1"], startIndex: 0, startSeconds: 0, mediaBase: "https://kima.test" });
        (prisma.track.findMany as jest.Mock).mockResolvedValue(tracks(4).slice(2));

        const status = await updateCastQueue("u1", { trackIds: ["t2", "t3"] });

        expect(ids(speaker.items)).toEqual(["t0", "t2", "t3"]);
        expect(status).toMatchObject({ index: 0, queueLength: 3, track: { id: "t0" } });
    });

    it("loads the queue again at the same second when the speaker does not list its songs", async () => {
        speaker.listItems = false;
        (prisma.track.findMany as jest.Mock).mockResolvedValue(tracks(3));
        await startCast({ userId: "u1", device: device(), trackIds: ["t0", "t1", "t2"], startIndex: 0, startSeconds: 0, mediaBase: "https://kima.test" });

        await updateCastQueue("u1", { trackIds: ["t0", "t2", "t1"] });

        const loads = speaker.received.filter((m) => m.data.type === "LOAD");
        expect(loads).toHaveLength(2);
        expect(loads[1].data.currentTime).toBeGreaterThanOrEqual(12);
        expect(ids(loads[1].data.queueData.items)).toEqual(["t0", "t2", "t1"]);
        expect(speaker.received.some((m) => m.data.type === "QUEUE_REMOVE")).toBe(false);
    });

    it("refuses when nothing is being cast", async () => {
        await expect(updateCastQueue("u1", { repeat: "all" })).rejects.toThrow("Nothing is being cast");
    });
});

describe("repeat", () => {
    it("lets the speaker repeat one song, and says so in the status", async () => {
        (prisma.track.findMany as jest.Mock).mockResolvedValue(tracks(2));
        await startCast({ userId: "u1", device: device(), trackIds: ["t0", "t1"], startIndex: 0, startSeconds: 0, mediaBase: "https://kima.test" });
        expect(castStatus("u1").repeat).toBe("off");

        expect((await updateCastQueue("u1", { repeat: "one" })).repeat).toBe("one");
        expect(speaker.repeatMode).toBe("REPEAT_SINGLE");
        expect((await updateCastQueue("u1", { repeat: "all" })).repeat).toBe("all");
        // The speaker holds a window of the queue, so going round is not left to it.
        expect(speaker.repeatMode).toBe("REPEAT_OFF");
    });

    it("starts the queue again from its first song when it ends and repeats", async () => {
        (prisma.track.findMany as jest.Mock).mockResolvedValue(tracks(2));
        await startCast({ userId: "u1", device: device(), trackIds: ["t0", "t1"], startIndex: 1, startSeconds: 0, mediaBase: "https://kima.test", repeat: "all" });

        speaker.say({ type: "MEDIA_STATUS", requestId: 0, status: [{ mediaSessionId: 9, playerState: "IDLE", idleReason: "FINISHED" }] });
        await wait(100);

        const loads = speaker.received.filter((m) => m.data.type === "LOAD");
        expect(loads).toHaveLength(2);
        expect(loads[1].data.queueData.items.map((i: any) => i.media.customData.trackId)).toEqual(["t0", "t1"]);
        expect(castStatus("u1")).toMatchObject({ active: true, state: "PLAYING", index: 0, track: { id: "t0" } });
    });

    it("stops at the end of the queue without repeat", async () => {
        (prisma.track.findMany as jest.Mock).mockResolvedValue(tracks(2));
        await startCast({ userId: "u1", device: device(), trackIds: ["t0", "t1"], startIndex: 1, startSeconds: 0, mediaBase: "https://kima.test" });
        speaker.say({ type: "MEDIA_STATUS", requestId: 0, status: [{ mediaSessionId: 9, playerState: "IDLE", idleReason: "FINISHED" }] });
        await wait(50);
        expect(speaker.received.filter((m) => m.data.type === "LOAD")).toHaveLength(1);
        expect(castStatus("u1").state).toBe("IDLE");
    });
});

describe("the connection to the speaker drops while it plays", () => {
    const ids = tracks(40).map((t) => t.id);
    const start = () => {
        (prisma.track.findMany as jest.Mock).mockResolvedValue(tracks(40));
        return startCast({ userId: "u1", device: device(), trackIds: ids, startIndex: 0, startSeconds: 0, mediaBase: "https://kima.test" });
    };

    it("connects again, follows the speaker from where it is and gives it the next songs", async () => {
        await start();
        speaker.drop();
        // The speaker played on by itself meanwhile.
        speaker.current = 23;
        await wait(300);

        expect(speaker.received.filter((m) => m.data.type === "LAUNCH")).toHaveLength(1);
        expect(speaker.received.filter((m) => m.data.type === "LOAD")).toHaveLength(1);
        expect(castStatus("u1")).toMatchObject({ active: true, state: "PLAYING", index: 23, track: { id: "t23" } });
        expect(speaker.items).toHaveLength(40);
        // It can be steered again, on the player that was running all along.
        expect((await controlCast("u1", "pause")).state).toBe("PAUSED");
    });

    it("plays on from the next song when the speaker ran out of songs meanwhile", async () => {
        await start();
        speaker.drop();
        speaker.playedOut = true;
        await wait(300);

        const loads = speaker.received.filter((m) => m.data.type === "LOAD");
        expect(loads).toHaveLength(2);
        expect(loads[1].data.queueData.items[0].media.customData).toMatchObject({ kimaIndex: 25, trackId: "t25" });
        expect(castStatus("u1")).toMatchObject({ active: true, state: "PLAYING", index: 25 });
    });

    it("keeps trying while the speaker is out of reach, and takes it up when it is back", async () => {
        await start();
        const port = speaker.port;
        await speaker.close();
        await wait(200);
        expect(castStatus("u1").active).toBe(true);

        const back = new FakeSpeaker();
        back.appRunning = true;
        back.items = speaker.items;
        back.current = 2;
        speaker = back;
        // The same address as before.
        await back.listenOn(port, key, cert);
        await wait(700);
        expect(castStatus("u1")).toMatchObject({ active: true, index: 2 });
    });

    it("ends the cast when the speaker stays out of reach", async () => {
        await start();
        await speaker.close();
        await wait(1_600);
        expect(castStatus("u1")).toMatchObject({ active: false, error: null });
        speaker = new FakeSpeaker();
        await speaker.listen(key, cert);
    });

    it("ends the cast when the player on the speaker was stopped meanwhile", async () => {
        await start();
        speaker.drop();
        speaker.appRunning = false;
        await wait(300);
        expect(castStatus("u1")).toMatchObject({ active: false, error: "Casting was stopped on the speaker" });
    });

    it("does not connect again after the person stopped casting", async () => {
        await start();
        await stopCast("u1");
        const before = speaker.received.length;
        await wait(300);
        expect(speaker.received).toHaveLength(before);
    });
});

it("plays on from the next song when the speaker ran out before the next ones were added", async () => {
    (prisma.track.findMany as jest.Mock).mockResolvedValue(tracks(40));
    await startCast({ userId: "u1", device: device(), trackIds: tracks(40).map((t) => t.id), startIndex: 0, startSeconds: 0, mediaBase: "https://kima.test" });
    // The speaker does not take the next songs, and reaches the last one it holds.
    speaker.respond = false;
    speaker.current = 24;
    speaker.say(speaker.mediaStatus());
    await wait(50);
    speaker.respond = true;
    speaker.say({ type: "MEDIA_STATUS", requestId: 0, status: [{ mediaSessionId: 9, playerState: "IDLE", idleReason: "FINISHED" }] });
    await wait(100);

    const loads = speaker.received.filter((m) => m.data.type === "LOAD");
    expect(loads).toHaveLength(2);
    expect(loads[1].data.queueData.items[0].media.customData).toMatchObject({ kimaIndex: 25, trackId: "t25" });
    expect(castStatus("u1")).toMatchObject({ active: true, state: "PLAYING", index: 25, track: { id: "t25" } });
});

describe("the speaker gives up on a song", () => {
    const ids = tracks(6).map((t) => t.id);
    const start = () => {
        (prisma.track.findMany as jest.Mock).mockResolvedValue(tracks(6));
        return startCast({ userId: "u1", device: device(), trackIds: ids, startIndex: 0, startSeconds: 0, mediaBase: "https://kima.test" });
    };
    const error = { type: "MEDIA_STATUS", requestId: 0, status: [{ mediaSessionId: 9, playerState: "IDLE", idleReason: "ERROR" }] };
    /** The speaker starts on its next song and has not played any of it yet. */
    const atStartOfNext = () => {
        speaker.current += 1;
        speaker.say({ type: "MEDIA_STATUS", requestId: 0, status: [{ ...speaker.mediaStatus().status[0], playerState: "BUFFERING", currentTime: 0 }] });
    };
    const loads = () => speaker.received.filter((m) => m.data.type === "LOAD");

    it("goes on with the next song when a song cannot be played from its start", async () => {
        await start();
        atStartOfNext();
        await wait(50);
        speaker.say(error);
        await wait(100);

        expect(loads()).toHaveLength(2);
        expect(loads()[1].data.currentTime).toBe(0);
        expect(loads()[1].data.queueData.items[0].media.customData).toMatchObject({ kimaIndex: 2, trackId: "t2" });
        expect(castStatus("u1")).toMatchObject({ active: true, state: "PLAYING", index: 2, error: null });
    });

    it("gives the speaker the same song again from where it broke off", async () => {
        await start();
        // 12 s into the first song.
        speaker.say(error);
        await wait(100);

        expect(loads()).toHaveLength(2);
        expect(loads()[1].data.currentTime).toBeGreaterThanOrEqual(12);
        expect(loads()[1].data.queueData.items[0].media.customData).toMatchObject({ kimaIndex: 0, trackId: "t0" });
        expect(castStatus("u1")).toMatchObject({ active: true, state: "PLAYING", index: 0 });
    });

    it("stops after three songs in a row that cannot be played, and says why", async () => {
        await start();
        // The speaker takes each song and gives up on it before it plays.
        speaker.state = "BUFFERING";
        atStartOfNext();
        await wait(50);
        for (let i = 0; i < 4; i++) {
            speaker.say(error);
            await wait(80);
        }

        expect(loads()).toHaveLength(4);
        expect(castStatus("u1")).toMatchObject({ active: true, state: "IDLE", error: "The speaker could not play this song" });
    });

    it("goes on with the song after one the speaker refuses to load", async () => {
        await start();
        speaker.refuseLoadsOf = "t2";
        atStartOfNext();
        await wait(50);
        speaker.say(error);
        await wait(150);

        expect(loads().map((m) => m.data.queueData.items[0].media.customData.trackId)).toEqual(["t0", "t2", "t3"]);
        expect(castStatus("u1")).toMatchObject({ active: true, state: "PLAYING", index: 3 });
    });

    it("stops at an error in the last song", async () => {
        await start();
        speaker.current = 4;
        atStartOfNext();
        await wait(50);
        speaker.say(error);
        await wait(80);
        expect(loads()).toHaveLength(1);
        expect(castStatus("u1")).toMatchObject({ state: "IDLE", error: "The speaker could not play this song" });
    });
});

describe("the speaker is asked what it is doing", () => {
    const ids = tracks(40).map((t) => t.id);
    const start = () => {
        setCastWatchTime(40);
        (prisma.track.findMany as jest.Mock).mockResolvedValue(tracks(40));
        return startCast({ userId: "u1", device: device(), trackIds: ids, startIndex: 0, startSeconds: 0, mediaBase: "https://kima.test" });
    };
    const loads = () => speaker.received.filter((m) => m.data.type === "LOAD");

    it("follows a speaker that moved on without saying so, and gives it the next songs", async () => {
        await start();
        speaker.current = 23;
        await wait(200);
        expect(castStatus("u1")).toMatchObject({ state: "PLAYING", index: 23, track: { id: "t23" } });
        expect(speaker.items).toHaveLength(40);
        expect(loads()).toHaveLength(1);
    });

    it("plays on from the next song when the player holds nothing any more and never said it stopped", async () => {
        await start();
        speaker.current = 4;
        await wait(100);
        speaker.playedOut = true;
        await wait(250);
        expect(loads()).toHaveLength(2);
        expect(loads()[1].data.queueData.items[0].media.customData).toMatchObject({ kimaIndex: 5, trackId: "t5" });
        expect(castStatus("u1")).toMatchObject({ active: true, state: "PLAYING", index: 5 });
    });

    it("gives a song that stays stuck while loading again", async () => {
        await start();
        speaker.state = "BUFFERING";
        await wait(400);
        expect(loads().length).toBeGreaterThanOrEqual(2);
        expect(loads()[1].data.queueData.items[0].media.customData).toMatchObject({ kimaIndex: 0 });
        expect(loads()[1].data.currentTime).toBe(12);
    });

    it("leaves a paused speaker alone", async () => {
        await start();
        await controlCast("u1", "pause");
        await wait(300);
        expect(loads()).toHaveLength(1);
        expect(castStatus("u1").state).toBe("PAUSED");
    });
});
