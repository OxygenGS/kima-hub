// Likes through /api, on a real database and the real routes. A like is the row a Subsonic client
// calls a star, so both directions are tried: set here and read there, set there and read here.

import express from "express";
import request from "supertest";
import { prisma } from "../../utils/db";
import libraryRoutes from "../library";
import { subsonicRouter } from "../subsonic/index";
import { createApiKey } from "../../services/users/apiKeyStore";
import { queues } from "../../workers/queues";
import { redisClient } from "../../utils/redis";
import { closeClient } from "../../utils/closeRedisClient";
import { closeQueue } from "../../__tests__/helpers/closeQueue";

jest.setTimeout(60_000);

const PREFIX = "zz-likes-";
const DATE = new Date("2026-02-01T10:00:00.000Z");

const app = express();
app.use(express.json());
app.use("/api/library", libraryRoutes);
app.use("/rest", subsonicRouter);

async function listener(tag: string) {
    const user = await prisma.user.create({ data: { username: `${PREFIX}${tag}`, passwordHash: "x", role: "user" } });
    const { key } = await createApiKey(user.id, "test device");
    return { id: user.id, key };
}

async function wipe() {
    await prisma.artist.deleteMany({ where: { id: { startsWith: PREFIX } } });
    await prisma.user.deleteMany({ where: { username: { startsWith: PREFIX } } });
}

const track = (n: number) => `${PREFIX}track-${n}`;

beforeEach(async () => {
    await wipe();
    await prisma.artist.create({
        data: { id: `${PREFIX}artist`, name: "Likes Artist", identityKey: `${PREFIX}artist`, sortName: "likes artist", normalizedName: "likes artist", lastSynced: DATE },
    });
    await prisma.album.create({
        data: {
            id: `${PREFIX}album`, rgMbid: `${PREFIX}rg`, artistId: `${PREFIX}artist`, title: "Likes Album", identityKey: `${PREFIX}album`,
            sortName: "likes album", year: 2020, primaryType: "Album", coverUrl: "native:albums/likes.png", lastSynced: DATE,
        },
    });
    for (const n of [1, 2, 3]) {
        await prisma.track.create({
            data: {
                id: track(n), albumId: `${PREFIX}album`, title: `Song ${n}`, trackNo: n, duration: 100 + n, filePath: `${PREFIX}${n}.flac`,
                mime: "FLAC", fileSize: 1000 + n, fileModified: DATE, updatedAt: DATE,
            },
        });
    }
});

afterAll(async () => {
    await wipe();
    await prisma.$disconnect();
    await Promise.all(queues.map((q) => closeQueue(q)));
    await closeClient(redisClient);
});

const like = (key: string, id: string) => request(app).put(`/api/library/tracks/${id}/like`).set("X-API-Key", key);
const unlike = (key: string, id: string) => request(app).delete(`/api/library/tracks/${id}/like`).set("X-API-Key", key);
const liked = (key: string, query = "") => request(app).get(`/api/library/liked${query}`).set("X-API-Key", key);
const likedIds = (key: string) => request(app).get("/api/library/liked/ids").set("X-API-Key", key);
const starred = async (key: string) => {
    const res = await request(app).get("/rest/getStarred2.view").query({ apiKey: key, f: "json", v: "1.16.1", c: "test" });
    const songs = res.body["subsonic-response"].starred2.song ?? [];
    return songs.map((song: { id: string }) => song.id);
};

describe("likes through /api", () => {
    it("needs a signed-in request", async () => {
        expect((await request(app).put(`/api/library/tracks/${track(1)}/like`)).status).toBe(401);
        expect((await request(app).delete(`/api/library/tracks/${track(1)}/like`)).status).toBe(401);
        expect((await request(app).get("/api/library/liked")).status).toBe(401);
        expect((await request(app).get("/api/library/liked/ids")).status).toBe(401);
        expect(await prisma.likedTrack.count({ where: { trackId: { startsWith: PREFIX } } })).toBe(0);
    });

    it("likes a track once: a second like changes nothing and keeps the first moment", async () => {
        const { id, key } = await listener("once");

        const first = await like(key, track(1));
        expect(first.status).toBe(200);
        expect(first.body).toEqual({ trackId: track(1), liked: true, likedAt: expect.any(String) });

        const again = await like(key, track(1));
        expect(again.status).toBe(200);
        expect(again.body.likedAt).toBe(first.body.likedAt);
        expect(await prisma.likedTrack.count({ where: { userId: id } })).toBe(1);
    });

    it("refuses a track that does not exist, and stores nothing", async () => {
        const { id, key } = await listener("missing");
        const res = await like(key, `${PREFIX}no-such-track`);
        expect(res.status).toBe(404);
        expect(await prisma.likedTrack.count({ where: { userId: id } })).toBe(0);
    });

    it("takes a like away, and answers the same when there was none", async () => {
        const { id, key } = await listener("unlike");
        await like(key, track(1));
        await like(key, track(2));

        const res = await unlike(key, track(1));
        expect(res.status).toBe(200);
        expect(res.body).toEqual({ trackId: track(1), liked: false, likedAt: null });
        expect((await prisma.likedTrack.findMany({ where: { userId: id } })).map((row) => row.trackId)).toEqual([track(2)]);

        expect((await unlike(key, track(1))).status).toBe(200);
        expect((await unlike(key, `${PREFIX}no-such-track`)).status).toBe(200);
        expect(await prisma.likedTrack.count({ where: { userId: id } })).toBe(1);
    });

    it("lists liked tracks newest first, a page at a time, in the shape of the track list", async () => {
        const { id, key } = await listener("list");
        // Three likes a minute apart, so the order does not depend on how fast the test ran.
        for (const n of [1, 2, 3]) {
            await prisma.likedTrack.create({ data: { userId: id, trackId: track(n), likedAt: new Date(DATE.getTime() + n * 60_000) } });
        }

        const all = await liked(key);
        expect(all.status).toBe(200);
        expect(all.body).toMatchObject({ total: 3, offset: 0, limit: 100 });
        expect(all.body.tracks.map((t: { id: string }) => t.id)).toEqual([track(3), track(2), track(1)]);
        expect(all.body.tracks[0]).toMatchObject({
            id: track(3),
            title: "Song 3",
            trackNo: 3,
            duration: 103,
            likedAt: new Date(DATE.getTime() + 3 * 60_000).toISOString(),
            album: { id: `${PREFIX}album`, title: "Likes Album", coverArt: "native:albums/likes.png", artist: { id: `${PREFIX}artist`, name: "Likes Artist" } },
        });
        // The path of the file on the server is nobody's business.
        expect(all.body.tracks[0]).not.toHaveProperty("filePath");

        const second = await liked(key, "?limit=1&offset=1");
        expect(second.body).toMatchObject({ total: 3, offset: 1, limit: 1 });
        expect(second.body.tracks.map((t: { id: string }) => t.id)).toEqual([track(2)]);

        const ids = await likedIds(key);
        expect(ids.status).toBe(200);
        expect(ids.body).toEqual({ ids: [track(3), track(2), track(1)], total: 3 });
    });

    it("keeps each account's likes to itself", async () => {
        const one = await listener("one");
        const other = await listener("other");
        await like(one.key, track(1));
        await like(other.key, track(2));

        expect((await likedIds(one.key)).body.ids).toEqual([track(1)]);
        expect((await liked(other.key)).body.tracks.map((t: { id: string }) => t.id)).toEqual([track(2)]);

        // Taking away "my" like of a track the other one likes leaves theirs alone.
        await unlike(one.key, track(2));
        expect((await likedIds(other.key)).body.ids).toEqual([track(2)]);
    });

    it("is the same thing as a Subsonic star, in both directions", async () => {
        const { key } = await listener("subsonic");

        await like(key, track(1));
        expect(await starred(key)).toEqual([track(1)]);

        const star = await request(app).get("/rest/star.view").query({ apiKey: key, f: "json", v: "1.16.1", c: "test", id: track(2) });
        expect(star.body["subsonic-response"].status).toBe("ok");
        expect((await likedIds(key)).body.ids.sort()).toEqual([track(1), track(2)]);

        await request(app).get("/rest/unstar.view").query({ apiKey: key, f: "json", v: "1.16.1", c: "test", id: track(1) });
        expect((await likedIds(key)).body.ids).toEqual([track(2)]);

        await unlike(key, track(2));
        expect(await starred(key)).toEqual([]);
    });

    it("drops the like when the track is removed from the library", async () => {
        const { key } = await listener("removed");
        await like(key, track(1));
        await like(key, track(2));
        await prisma.track.delete({ where: { id: track(1) } });
        expect((await likedIds(key)).body).toEqual({ ids: [track(2)], total: 1 });
        expect((await liked(key)).body.total).toBe(1);
    });
});
