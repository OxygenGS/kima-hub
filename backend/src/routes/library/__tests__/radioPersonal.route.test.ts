/**
 * Radio stations built from plays read only the caller's plays, and only from
 * owned-library tracks: another user's listening must not shape (or leak into)
 * my "favorites", and Discover suggestions are not library radio.
 */

jest.mock("../../../middleware/auth", () => ({
    requireAdmin: (_req: any, _res: any, next: any) => next(),
}));
jest.mock("../../../utils/logger", () => ({
    logger: { error: jest.fn(), warn: jest.fn(), info: jest.fn(), debug: jest.fn() },
}));
jest.mock("../../../services/lrclib", () => ({ lrclibService: {} }));
jest.mock("../../../services/rateLimiter", () => ({ rateLimiter: {} }));

import express from "express";
import request from "supertest";
import router from "../tracks";
import { prisma } from "../../../utils/db";
import { redisClient } from "../../../utils/redis";
import { closeClient } from "../../../utils/closeRedisClient";

const P = "radp";
const ME = `${P}_me`;
const OTHER = `${P}_other`;

function makeApp() {
    const app = express();
    app.use((req, _res, next) => {
        (req as any).user = { id: ME, username: ME, role: "user" };
        next();
    });
    app.use("/", router);
    return app;
}

async function seedTrack(id: string, albumId: string) {
    await prisma.track.create({
        data: {
            id, albumId, title: id, trackNo: 1, duration: 180,
            filePath: `/tmp/${id}.flac`, fileModified: new Date(), fileSize: 1000,
        },
    });
}

async function cleanup() {
    await prisma.play.deleteMany({ where: { userId: { in: [ME, OTHER] } } });
    await prisma.track.deleteMany({ where: { id: { startsWith: P } } });
    await prisma.album.deleteMany({ where: { id: { startsWith: P } } });
    await prisma.artist.deleteMany({ where: { id: { startsWith: P } } });
    await prisma.user.deleteMany({ where: { id: { in: [ME, OTHER] } } });
}

beforeAll(async () => {
    await cleanup();
    for (const id of [ME, OTHER]) {
        await prisma.user.create({ data: { id, username: id, passwordHash: "x", role: "user", tokenVersion: 0 } });
    }
    await prisma.artist.create({ data: { id: `${P}_art`, name: "Radio Artist", identityKey: `${P}_art` } });
    await prisma.album.create({
        data: { id: `${P}_lib`, rgMbid: `${P}_rg1`, artistId: `${P}_art`, title: "Owned", primaryType: "Album", identityKey: `${P}_k1` },
    });
    await prisma.album.create({
        data: {
            id: `${P}_disc`, rgMbid: `${P}_rg2`, artistId: `${P}_art`, title: "Suggested",
            primaryType: "Album", location: "DISCOVER", identityKey: `${P}_k2`,
        },
    });
    await seedTrack(`${P}_mine`, `${P}_lib`);
    await seedTrack(`${P}_theirs`, `${P}_lib`);
    await seedTrack(`${P}_discover`, `${P}_disc`);
    await prisma.play.create({ data: { userId: ME, trackId: `${P}_mine` } });
    for (let i = 0; i < 3; i++) {
        await prisma.play.create({ data: { userId: OTHER, trackId: `${P}_theirs` } });
        await prisma.play.create({ data: { userId: ME, trackId: `${P}_discover` } });
    }
});

afterAll(async () => {
    await cleanup();
    await closeClient(redisClient);
});

const ids = (body: any) => (body.tracks as Array<{ id: string }>).map((t) => t.id).filter((id) => id.startsWith(P));

it("builds favorites from my plays of library tracks only", async () => {
    const res = await request(makeApp()).get("/radio?type=favorites").expect(200);

    expect(ids(res.body)).toEqual([`${P}_mine`]);
});

it("treats a track only someone else played as new to me in discovery radio", async () => {
    const res = await request(makeApp()).get("/radio?type=discovery&limit=100").expect(200);

    const found = ids(res.body);
    expect(found).toContain(`${P}_theirs`);
    expect(found).not.toContain(`${P}_discover`);
});

it("keeps Discover suggestions out of the all-library station", async () => {
    const res = await request(makeApp()).get("/radio?type=all&limit=100").expect(200);

    expect(ids(res.body)).not.toContain(`${P}_discover`);
});
