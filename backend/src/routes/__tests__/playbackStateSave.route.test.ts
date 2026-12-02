/**
 * POST /api/playback-state: a save the database refuses answers 500 with a
 * generic body, never the driver's message. Real database. The refusal comes
 * from a user id with no row, which breaks the playback state's foreign key.
 */

jest.mock("../../utils/logger", () => ({
    logger: { warn: jest.fn(), info: jest.fn(), error: jest.fn(), debug: jest.fn() },
}));
jest.mock("../../middleware/auth", () => ({
    requireAuth: (req: any, _res: any, next: any) => {
        req.user = { id: req.headers["x-user"] };
        next();
    },
}));

import express from "express";
import request from "supertest";
import { prisma } from "../../utils/db";
import { logger } from "../../utils/logger";
import playbackStateRouter from "../playbackState";

const PREFIX = "playback-state-save-test";

const app = express();
app.use(express.json());
app.use("/api/playback-state", playbackStateRouter);

async function cleanup() {
    await prisma.user.deleteMany({ where: { username: { startsWith: PREFIX } } });
}

beforeAll(cleanup);
afterAll(async () => {
    await cleanup();
    await prisma.$disconnect();
});
beforeEach(() => jest.clearAllMocks());

describe("POST /api/playback-state", () => {
    it("saves the state for a real user", async () => {
        const user = await prisma.user.create({
            data: { username: `${PREFIX}-ok`, passwordHash: "x", role: "user" },
        });

        const res = await request(app)
            .post("/api/playback-state")
            .set("x-user", user.id)
            .send({ playbackType: "track" });

        expect(res.status).toBe(200);
        const saved = await prisma.playbackState.findUnique({ where: { userId: user.id } });
        expect(saved?.playbackType).toBe("track");
    });

    it("answers 500 with only the generic message when the database refuses the save", async () => {
        const res = await request(app)
            .post("/api/playback-state")
            .set("x-user", "cplaybackstatenosuchuser0001")
            .send({ playbackType: "track" });

        expect(res.status).toBe(500);
        expect(res.body).toEqual({ error: "Failed to save playback state" });
        expect(logger.error).toHaveBeenCalledWith(
            "Save playback state error:",
            expect.any(Error),
        );
    });
});

describe("playback-state sync without re-sending the queue", () => {
    const queue = (n: number) => Array.from({ length: n }, (_, i) => ({
        id: `t${i}`, title: `Track ${i}`, duration: 180,
        artist: { id: "a", name: "Artist" }, album: { id: "b", title: "Album", coverArt: null },
    }));

    async function user(suffix: string) {
        return prisma.user.create({
            data: { username: `${PREFIX}-${suffix}`, passwordHash: "x", role: "user" },
        });
    }

    it("keeps the full echo and full GET for clients that do not ask for less", async () => {
        const u = await user("echo");
        const res = await request(app).post("/api/playback-state").set("x-user", u.id)
            .send({ playbackType: "track", trackId: "t1", queue: queue(3), currentIndex: 1 }).expect(200);
        expect(res.body.queue).toHaveLength(3);
        const full = await request(app).get("/api/playback-state").set("x-user", u.id).expect(200);
        expect(full.body.queue).toHaveLength(3);
        expect(full.body.updatedAt).toBe(res.body.updatedAt);
    });

    it("answers a compact save with the small fields only", async () => {
        const u = await user("compact");
        const res = await request(app).post("/api/playback-state?compact=1").set("x-user", u.id)
            .send({ playbackType: "track", trackId: "t1", queue: queue(3), currentIndex: 1 }).expect(200);
        expect(res.body.queue).toBeUndefined();
        expect(res.body).toMatchObject({ playbackType: "track", trackId: "t1", currentIndex: 1, isShuffle: false });
        expect(typeof res.body.updatedAt).toBe("string");
    });

    it("answers a poll with only the timestamp while nothing changed", async () => {
        const u = await user("since");
        const saved = await request(app).post("/api/playback-state?compact=1").set("x-user", u.id)
            .send({ playbackType: "track", trackId: "t1", queue: queue(50), currentIndex: 0 }).expect(200);
        const same = await request(app).get("/api/playback-state")
            .query({ since: saved.body.updatedAt }).set("x-user", u.id).expect(200);
        expect(same.body).toEqual({ unchanged: true, updatedAt: saved.body.updatedAt });

        const older = new Date(new Date(saved.body.updatedAt).getTime() - 1000).toISOString();
        const changed = await request(app).get("/api/playback-state")
            .query({ since: older }).set("x-user", u.id).expect(200);
        expect(changed.body.queue).toHaveLength(50);

        await request(app).get("/api/playback-state").query({ since: "not-a-date" }).set("x-user", u.id).expect(400);
    });

    it("answers 304 to a matching If-None-Match, and the ETag is per user", async () => {
        const u = await user("etag");
        await request(app).post("/api/playback-state").set("x-user", u.id)
            .send({ playbackType: "track", trackId: "t1", queue: queue(2) }).expect(200);
        const first = await request(app).get("/api/playback-state").set("x-user", u.id).expect(200);
        const tag = first.headers.etag;
        expect(tag).toContain(u.id);
        expect(first.headers["cache-control"]).toBe("private, no-cache");
        await request(app).get("/api/playback-state").set("x-user", u.id).set("If-None-Match", tag).expect(304);
        await request(app).post("/api/playback-state").set("x-user", u.id)
            .send({ playbackType: "track", isShuffle: true }).expect(200);
        const after = await request(app).get("/api/playback-state").set("x-user", u.id)
            .set("If-None-Match", tag).expect(200);
        expect(after.body.isShuffle).toBe(true);
    });

    it("rejects a write based on a state another device has since replaced (409)", async () => {
        const u = await user("stale");
        const first = await request(app).post("/api/playback-state?compact=1").set("x-user", u.id)
            .send({ playbackType: "track", trackId: "t0", queue: queue(5), currentIndex: 0 }).expect(200);
        // Another device writes without knowing about this one.
        await new Promise((r) => setTimeout(r, 5));
        const other = await request(app).post("/api/playback-state?compact=1").set("x-user", u.id)
            .send({ playbackType: "track", trackId: "t3", queue: queue(4), currentIndex: 3 }).expect(200);

        const stale = await request(app).post("/api/playback-state?compact=1").set("x-user", u.id)
            .send({ playbackType: "track", trackId: "t1", currentIndex: 1, baseUpdatedAt: first.body.updatedAt });
        expect(stale.status).toBe(409);
        expect(stale.body.updatedAt).toBe(other.body.updatedAt);
        const kept = await prisma.playbackState.findUnique({ where: { userId: u.id } });
        expect(kept?.trackId).toBe("t3");

        // Based on the current state, the same write lands.
        const fresh = await request(app).post("/api/playback-state?compact=1").set("x-user", u.id)
            .send({ playbackType: "track", trackId: "t1", currentIndex: 1, baseUpdatedAt: other.body.updatedAt })
            .expect(200);
        expect(fresh.body).toMatchObject({ trackId: "t1", currentIndex: 1 });
        expect(fresh.body.updatedAt).not.toBe(other.body.updatedAt);
        const stored = await prisma.playbackState.findUnique({ where: { userId: u.id } });
        expect(stored?.queue).toHaveLength(4);

        await request(app).post("/api/playback-state").set("x-user", u.id)
            .send({ playbackType: "track", baseUpdatedAt: "yesterday-ish" }).expect(400);
    });

    it("starts the state again when the row was cleared before a based write", async () => {
        const u = await user("cleared");
        const first = await request(app).post("/api/playback-state?compact=1").set("x-user", u.id)
            .send({ playbackType: "track", trackId: "t0", queue: queue(2) }).expect(200);
        await request(app).delete("/api/playback-state").set("x-user", u.id).expect(200);
        await request(app).post("/api/playback-state?compact=1").set("x-user", u.id)
            .send({ playbackType: "track", trackId: "t1", queue: queue(2), currentIndex: 1, baseUpdatedAt: first.body.updatedAt })
            .expect(200);
        expect((await prisma.playbackState.findUnique({ where: { userId: u.id } }))?.trackId).toBe("t1");
    });

    it("clamps a partial update's index to the stored queue", async () => {
        const u = await user("clamp");
        await request(app).post("/api/playback-state").set("x-user", u.id)
            .send({ playbackType: "track", trackId: "t0", queue: queue(3), currentIndex: 0 }).expect(200);
        const res = await request(app).post("/api/playback-state?compact=1").set("x-user", u.id)
            .send({ playbackType: "track", currentIndex: 99 }).expect(200);
        expect(res.body.currentIndex).toBe(2);
        const stored = await prisma.playbackState.findUnique({ where: { userId: u.id } });
        expect(stored?.currentIndex).toBe(2);
        expect(stored?.queue).toHaveLength(3);
    });
});
