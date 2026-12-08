// A play reported later, by an app that was offline when the track was heard: it lands at the time it
// happened, and the same report sent twice counts once. Real database, real route.

jest.mock("../../services/listenBrainz", () => ({
    listenBrainzService: { submitListens: jest.fn().mockResolvedValue(false) },
}));

import express from "express";
import request from "supertest";
import { prisma } from "../../utils/db";
import { createApiKey } from "../../services/users/apiKeyStore";
import { closeEngineConnections } from "../../__tests__/helpers/engineConnections";
import playsRoutes, { reportedPlayTime } from "../plays";

jest.setTimeout(60_000);

const PREFIX = "zz-playslater-";
const HOUR = 60 * 60 * 1000;

const app = express();
app.use(express.json());
app.use("/api/plays", playsRoutes);

let device: { "X-API-Key": string };
let userId: string;
let trackId: string;

async function wipe() {
    await prisma.album.deleteMany({ where: { rgMbid: { startsWith: PREFIX } } });
    await prisma.artist.deleteMany({ where: { mbid: { startsWith: PREFIX } } });
    await prisma.user.deleteMany({ where: { username: { startsWith: PREFIX } } });
}

beforeAll(async () => {
    await wipe();
    const user = await prisma.user.create({ data: { username: `${PREFIX}listener`, passwordHash: "x" } });
    userId = user.id;
    device = { "X-API-Key": (await createApiKey(user.id, "Phone", "app")).key };
    const artist = await prisma.artist.create({
        data: { mbid: `${PREFIX}artist`, name: `${PREFIX}artist`, normalizedName: `${PREFIX}artist`, identityKey: `${PREFIX}artist` },
    });
    const album = await prisma.album.create({
        data: { rgMbid: `${PREFIX}album`, title: `${PREFIX}album`, artistId: artist.id, primaryType: "Album" },
    });
    const track = await prisma.track.create({
        data: {
            albumId: album.id, title: "Three minutes", trackNo: 1, duration: 180,
            filePath: `${PREFIX}three-minutes.flac`, fileModified: new Date(), fileSize: 1,
        },
    });
    trackId = track.id;
});
beforeEach(() => prisma.play.deleteMany({ where: { userId } }));
afterAll(async () => {
    await wipe();
    await closeEngineConnections();
});

const report = (body: Record<string, unknown>) => request(app).post("/api/plays").set(device).send({ trackId, secondsListened: 120, ...body });
const plays = () => prisma.play.findMany({ where: { userId }, orderBy: { playedAt: "asc" } });

describe("POST /api/plays with the time it was heard", () => {
    it("records the play at that time", async () => {
        const heard = new Date(Date.now() - 20 * HOUR);

        const res = await report({ playedAt: heard.toISOString() });

        expect(res.status).toBe(200);
        expect(res.body.recorded).toBe(true);
        expect((await plays()).map((play) => play.playedAt.toISOString())).toEqual([heard.toISOString()]);
    });

    it("counts the same report once, however often it is sent", async () => {
        const heard = new Date(Date.now() - 20 * HOUR).toISOString();

        const first = await report({ playedAt: heard });
        const again = await report({ playedAt: heard });
        const andAgain = await report({ playedAt: heard });

        expect(first.body.recorded).toBe(true);
        expect(again.body).toEqual({ recorded: false, reason: "duplicate" });
        expect(andAgain.body).toEqual({ recorded: false, reason: "duplicate" });
        expect(await plays()).toHaveLength(1);
    });

    it("counts two listens of the same track at different times as two, in whatever order they arrive", async () => {
        const morning = new Date(Date.now() - 30 * HOUR).toISOString();
        const evening = new Date(Date.now() - 20 * HOUR).toISOString();

        expect((await report({ playedAt: evening })).body.recorded).toBe(true);
        expect((await report({ playedAt: morning })).body.recorded).toBe(true);
        expect((await report({})).body.recorded).toBe(true);

        expect(await plays()).toHaveLength(3);
    });

    it("still decides itself whether enough was heard", async () => {
        const res = await report({ secondsListened: 20, playedAt: new Date(Date.now() - HOUR).toISOString() });

        expect(res.body).toEqual({ recorded: false, reason: "not-enough-listened" });
        expect(await plays()).toHaveLength(0);
    });

    it("takes a time in the future for a wrong clock, and records the play now", async () => {
        const before = Date.now();

        const res = await report({ playedAt: new Date(Date.now() + 3 * HOUR).toISOString() });

        expect(res.body.recorded).toBe(true);
        const [play] = await plays();
        expect(play.playedAt.getTime()).toBeGreaterThanOrEqual(before - 1000);
        expect(play.playedAt.getTime()).toBeLessThanOrEqual(Date.now() + 1000);
    });

    it("refuses a time that is not one, and one more than a year ago", async () => {
        for (const playedAt of ["yesterday", "2026-13-45T00:00:00Z", 1765000000, new Date(Date.now() - 400 * 24 * HOUR).toISOString()]) {
            const res = await report({ playedAt });
            expect(res.status).toBe(400);
        }
        expect(await plays()).toHaveLength(0);
    });

    it("works as before without a time", async () => {
        const res = await report({});

        expect(res.body.recorded).toBe(true);
        expect((await report({})).body).toEqual({ recorded: false, reason: "duplicate" });
    });
});

describe("the time a late report is given", () => {
    const now = Date.parse("2026-12-08T12:00:00Z");

    it("is the reported one when it is in the past year", () => {
        expect(reportedPlayTime("2026-12-07T08:30:00Z", now)).toEqual(new Date("2026-12-07T08:30:00Z"));
        expect(reportedPlayTime("2026-12-07T09:30:00+01:00", now)).toEqual(new Date("2026-12-07T08:30:00Z"));
    });

    it("is now when none was reported, when the clock runs ahead, and never later than now", () => {
        expect(reportedPlayTime(undefined, now)).toBeUndefined();
        expect(reportedPlayTime("2026-12-08T15:00:00Z", now)).toBeUndefined();
        expect(reportedPlayTime("2026-12-08T12:03:00Z", now)).toEqual(new Date(now));
    });

    it("is refused when it is more than a year ago", () => {
        expect(reportedPlayTime("2025-11-01T00:00:00Z", now)).toBeNull();
    });
});
