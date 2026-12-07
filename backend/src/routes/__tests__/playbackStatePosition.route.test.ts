// The saved queue across devices: how far into the track, who wrote last, and the notice the other
// devices get. Real database, real routes and sign-in; the event bus is listened to directly.

import express from "express";
import request from "supertest";
import { prisma } from "../../utils/db";
import playbackStateRoutes from "../playbackState";
import { subsonicRouter } from "../subsonic/index";
import { createApiKey } from "../../services/users/apiKeyStore";
import { eventBus, SSEEvent } from "../../services/eventBus";
import { queues } from "../../workers/queues";
import { redisClient } from "../../utils/redis";
import { closeClient } from "../../utils/closeRedisClient";
import { closeQueue } from "../../__tests__/helpers/closeQueue";

jest.setTimeout(60_000);

const PREFIX = "zz-pbspos-";
const DATE = new Date("2026-02-01T10:00:00.000Z");

const app = express();
app.use(express.json());
app.use("/api/playback-state", playbackStateRoutes);
app.use("/rest", subsonicRouter);

let events: SSEEvent[] = [];
let unsubscribe: Array<() => void> = [];

async function listener(tag: string) {
    const user = await prisma.user.create({ data: { username: `${PREFIX}${tag}`, passwordHash: "x", role: "user" } });
    const { key } = await createApiKey(user.id, "test device");
    unsubscribe.push(eventBus.subscribe(user.id, { send: (event) => { events.push(event); return true; } }));
    return { id: user.id, key };
}

async function wipe() {
    await prisma.artist.deleteMany({ where: { id: { startsWith: PREFIX } } });
    await prisma.user.deleteMany({ where: { username: { startsWith: PREFIX } } });
}

const track = (n: number) => `${PREFIX}track-${n}`;
const entry = (n: number) => ({ id: track(n), title: `Song ${n}`, duration: 100 + n });

beforeEach(async () => {
    unsubscribe.forEach((stop) => stop());
    unsubscribe = [];
    events = [];
    await wipe();
    await prisma.artist.create({
        data: { id: `${PREFIX}artist`, name: "Queue Artist", identityKey: `${PREFIX}artist`, sortName: "queue artist", normalizedName: "queue artist", lastSynced: DATE },
    });
    await prisma.album.create({
        data: { id: `${PREFIX}album`, rgMbid: `${PREFIX}rg`, artistId: `${PREFIX}artist`, title: "Queue Album", identityKey: `${PREFIX}album`, sortName: "queue album", primaryType: "Album", lastSynced: DATE },
    });
    for (const n of [1, 2, 3]) {
        await prisma.track.create({
            data: { id: track(n), albumId: `${PREFIX}album`, title: `Song ${n}`, trackNo: n, duration: 100 + n, filePath: `${PREFIX}${n}.flac`, mime: "FLAC", fileSize: 1000 + n, fileModified: DATE, updatedAt: DATE },
        });
    }
});

afterAll(async () => {
    unsubscribe.forEach((stop) => stop());
    await wipe();
    await prisma.$disconnect();
    await Promise.all(queues.map((q) => closeQueue(q)));
    await closeClient(redisClient);
});

const save = (key: string, body: Record<string, unknown>, compact = false) =>
    request(app).post(`/api/playback-state${compact ? "?compact=1" : ""}`).set("X-API-Key", key).send({ playbackType: "track", ...body });
const read = (key: string) => request(app).get("/api/playback-state").set("X-API-Key", key);
const stored = (userId: string) => prisma.playbackState.findUnique({ where: { userId } });
const subsonic = (key: string, view: string, query: Record<string, unknown> = {}) =>
    request(app).get(`/rest/${view}.view`).query({ apiKey: key, f: "json", v: "1.16.1", c: "Symfonium", ...query });

describe("position and writer of the saved queue", () => {
    it("stores how far into the track playback is and who wrote, and gives both back", async () => {
        const { id, key } = await listener("store");

        const res = await save(key, { trackId: track(1), queue: [entry(1), entry(2)], currentIndex: 0, position: 83_250.9, changedBy: "  Honor Magic V5  " });
        expect(res.status).toBe(200);
        expect(res.body).toMatchObject({ trackId: track(1), position: 83_250, changedBy: "Honor Magic V5" });
        expect(await stored(id)).toMatchObject({ position: 83_250, changedBy: "Honor Magic V5", currentIndex: 0 });

        const back = await read(key);
        expect(back.body).toMatchObject({ trackId: track(1), position: 83_250, changedBy: "Honor Magic V5" });
        expect(back.body.queue).toHaveLength(2);
    });

    it("gives both in the short answer too", async () => {
        const { key } = await listener("compact");
        const res = await save(key, { trackId: track(1), queue: [entry(1)], position: 5_000, changedBy: "Phone" }, true);
        expect(res.status).toBe(200);
        expect(res.body).toMatchObject({ position: 5_000, changedBy: "Phone", updatedAt: expect.any(String) });
        expect(res.body).not.toHaveProperty("queue");
    });

    it("refuses a position or a name that is not what it should be, and stores nothing", async () => {
        const { id, key } = await listener("invalid");
        for (const position of [-1, "12", true, {}]) {
            const res = await save(key, { trackId: track(1), position });
            expect(res.status).toBe(400);
        }
        expect((await save(key, { trackId: track(1), changedBy: 12 })).status).toBe(400);
        expect(await stored(id)).toBeNull();
        expect(events).toEqual([]);
    });

    it("keeps a position within what the column holds and a name within its length", async () => {
        const { id, key } = await listener("bounds");
        const res = await save(key, { trackId: track(1), position: 9e15, changedBy: "x".repeat(300) });
        expect(res.status).toBe(200);
        const row = await stored(id);
        expect(row?.position).toBe(2_147_483_647);
        expect(row?.changedBy).toHaveLength(64);
    });

    it("leaves both alone when a client that sends neither saves the same track again", async () => {
        const { id, key } = await listener("same");
        await save(key, { trackId: track(1), queue: [entry(1), entry(2)], position: 42_000, changedBy: "Phone" });

        // What the web app sends: no position, no name.
        const res = await save(key, { trackId: track(1), isShuffle: true });
        expect(res.status).toBe(200);
        expect(await stored(id)).toMatchObject({ position: 42_000, changedBy: "Phone", isShuffle: true });
    });

    it("resets both when such a client moves to another track: the old second is not the new track's", async () => {
        const { id, key } = await listener("moved");
        await save(key, { trackId: track(1), queue: [entry(1), entry(2)], currentIndex: 0, position: 42_000, changedBy: "Phone" });

        const res = await save(key, { trackId: track(2), currentIndex: 1 });
        expect(res.status).toBe(200);
        expect(await stored(id)).toMatchObject({ trackId: track(2), currentIndex: 1, position: 0, changedBy: null });
    });

    it("lets a client that names itself move to another track at a position of its own", async () => {
        const { id, key } = await listener("named");
        await save(key, { trackId: track(1), queue: [entry(1), entry(2)], position: 42_000, changedBy: "Phone" });
        await save(key, { trackId: track(2), currentIndex: 1, position: 7_000, changedBy: "Tablet" });
        expect(await stored(id)).toMatchObject({ trackId: track(2), position: 7_000, changedBy: "Tablet" });
    });
});

describe("two devices and one queue", () => {
    it("lets the second writer lose when it wrote on a state it had not seen, and changes nothing", async () => {
        const { id, key } = await listener("conflict");
        const first = await save(key, { trackId: track(1), queue: [entry(1), entry(2), entry(3)], currentIndex: 0, position: 1_000, changedBy: "Phone" });
        const seenByBoth = first.body.updatedAt;

        // The tablet moves on, based on what both saw.
        const tablet = await save(key, { trackId: track(2), currentIndex: 1, position: 2_000, changedBy: "Tablet", baseUpdatedAt: seenByBoth });
        expect(tablet.status).toBe(200);

        // The phone, still on the old state, tries to move somewhere else.
        const phone = await save(key, { trackId: track(3), currentIndex: 2, position: 3_000, changedBy: "Phone", baseUpdatedAt: seenByBoth });
        expect(phone.status).toBe(409);
        expect(phone.body.updatedAt).toBe(tablet.body.updatedAt);
        expect(await stored(id)).toMatchObject({ trackId: track(2), currentIndex: 1, position: 2_000, changedBy: "Tablet" });

        // After reading the newer state the phone may write on it.
        const current = await read(key);
        const retry = await save(key, { trackId: track(3), currentIndex: 2, position: 3_000, changedBy: "Phone", baseUpdatedAt: current.body.updatedAt });
        expect(retry.status).toBe(200);
        expect(await stored(id)).toMatchObject({ trackId: track(3), position: 3_000, changedBy: "Phone" });
    });

    it("tells the account's devices about every change, and nobody else", async () => {
        const one = await listener("event-one");
        const other = await listener("event-other");

        const saved = await save(one.key, { trackId: track(1), queue: [entry(1)], position: 10, changedBy: "Phone" });
        expect(events).toEqual([
            { type: "playback-state:updated", userId: one.id, payload: { updatedAt: saved.body.updatedAt, changedBy: "Phone" } },
        ]);

        // A refused write is not a change.
        events = [];
        const refused = await save(one.key, { trackId: track(2), baseUpdatedAt: "2020-01-01T00:00:00.000Z" });
        expect(refused.status).toBe(409);
        expect(events).toEqual([]);

        const cleared = await request(app).delete("/api/playback-state").set("X-API-Key", one.key);
        expect(cleared.body).toMatchObject({ cleared: 1 });
        expect(events).toEqual([{ type: "playback-state:updated", userId: one.id, payload: { updatedAt: null, changedBy: null } }]);

        // Clearing what is already gone changes nothing, so it tells nothing.
        events = [];
        await request(app).delete("/api/playback-state").set("X-API-Key", one.key);
        expect(events).toEqual([]);
        expect(await stored(other.id)).toBeNull();
    });
});

describe("the same queue through Subsonic", () => {
    it("shows a Subsonic client the position and name an app saved", async () => {
        const { key } = await listener("to-subsonic");
        await save(key, { trackId: track(2), queue: [entry(1), entry(2)], currentIndex: 1, position: 61_000, changedBy: "Kima Hub on Honor Magic V5" });

        const res = await subsonic(key, "getPlayQueue");
        const queue = res.body["subsonic-response"].playQueue;
        expect(queue).toMatchObject({ current: track(2), position: 61_000, changedBy: "Kima Hub on Honor Magic V5" });
        expect(queue.entry.map((song: { id: string }) => song.id)).toEqual([track(1), track(2)]);
    });

    it("shows an app what a Subsonic client saved, and tells the account's devices", async () => {
        const { id, key } = await listener("from-subsonic");
        const res = await subsonic(key, "savePlayQueue", { id: [track(1), track(3)], current: track(3), position: 15_500 });
        expect(res.body["subsonic-response"].status).toBe("ok");

        const state = await read(key);
        expect(state.body).toMatchObject({ trackId: track(3), currentIndex: 1, position: 15_500, changedBy: "Symfonium" });
        expect(events).toEqual([
            { type: "playback-state:updated", userId: id, payload: { updatedAt: state.body.updatedAt, changedBy: "Symfonium" } },
        ]);
    });
});
