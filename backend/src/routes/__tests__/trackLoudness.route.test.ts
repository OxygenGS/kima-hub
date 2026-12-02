/** Real database/authenticated loudness lookup for browser volume leveling. */
import express from "express";
import request from "supertest";
import { prisma } from "../../utils/db";
import { generateToken, requireAuthOrToken } from "../../middleware/auth";
import tracksRouter from "../library/tracks";
import { redisClient } from "../../utils/redis";
import { closeClient } from "../../utils/closeRedisClient";

const P = "cloudness";
const modified = new Date("2026-01-01T00:00:00Z");

async function cleanup() {
    await prisma.track.deleteMany({ where: { id: { startsWith: P } } });
    await prisma.album.deleteMany({ where: { id: { startsWith: P } } });
    await prisma.artist.deleteMany({ where: { id: { startsWith: P } } });
    await prisma.user.deleteMany({ where: { id: { startsWith: P } } });
}
let token: string;
beforeAll(async () => {
    await cleanup();
    const user = await prisma.user.create({ data: { id: P + "user", username: P + "user", passwordHash: "x", role: "user" } });
    token = generateToken(user);
    await prisma.artist.create({ data: { id: P + "artist", name: "Loudness fixture", identityKey: P + "artist" } });
    await prisma.album.create({ data: { id: P + "album", artistId: P + "artist", rgMbid: P + "rg", title: "Loudness fixture", primaryType: "Album", location: "LIBRARY" } });
    await prisma.album.create({ data: { id: P + "discover", artistId: P + "artist", rgMbid: P + "rg2", title: "Suggested fixture", identityKey: P + "discover", primaryType: "Album", location: "DISCOVER" } });
    const fixtures: Array<[string, number | null, Record<string, unknown>]> = [
        ["loud", -8.5, {}], ["quiet", -21, {}], ["unmeasured", null, {}],
        ["missing", -9, { missingSince: new Date() }], ["corrupt", -9, { corrupt: true }],
        ["discover", -9, { albumId: P + "discover" }],
    ];
    for (const [i, [suffix, loudness, extra]] of fixtures.entries()) {
        await prisma.track.create({ data: {
            id: P + suffix, filePath: "ci-loudness/" + suffix + ".flac", fileModified: modified, fileSize: 1000,
            albumId: P + "album", title: suffix, trackNo: i + 1, duration: 120, loudness,
            moodTags: [], essentiaGenres: [], ...extra,
        } });
    }
});

afterAll(async () => {
    await cleanup();
    await closeClient(redisClient);
});

const app = express();
app.use(express.json());
app.use("/api/library", requireAuthOrToken, tracksRouter);

const lookup = (ids: string) =>
    request(app).get("/api/library/tracks/loudness").query({ ids }).set("Authorization", "Bearer " + token);

describe("authenticated track loudness lookup", () => {
    it("returns only readable library tracks, in request order, without file identity", async () => {
        const ids = ["quiet", "missing", "loud", "corrupt", "discover", "unmeasured", "absent", "loud"].map(s => P + s).join(",");
        const res = await lookup(ids);
        expect(res.status).toBe(200);
        expect(res.headers["cache-control"]).toBe("private, no-store");
        expect(res.body).toEqual({ tracks: [
            { id: P + "quiet", loudness: -21 },
            { id: P + "loud", loudness: -8.5 },
            { id: P + "unmeasured", loudness: null },
        ] });
        expect(JSON.stringify(res.body)).not.toContain("ci-loudness/");
    });

    it("requires authentication and 1 to 50 ids", async () => {
        expect((await request(app).get("/api/library/tracks/loudness").query({ ids: P + "loud" })).status).toBe(401);
        expect((await request(app).get("/api/library/tracks/loudness").set("Authorization", "Bearer " + token)).status).toBe(400);
        expect((await lookup(" , ,")).status).toBe(400);
        expect((await lookup(Array.from({ length: 51 }, (_, i) => P + i).join(","))).status).toBe(400);
        expect((await lookup(Array.from({ length: 50 }, (_, i) => P + i).join(","))).status).toBe(200);
    });

    it("does not treat the lookup path as a track id", async () => {
        const res = await lookup(P + "loud");
        expect(res.body.tracks).toEqual([{ id: P + "loud", loudness: -8.5 }]);
    });
});
