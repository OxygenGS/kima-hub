/**
 * The metadata editor saves only what was changed, and the server stores a cleared
 * field as "no override": an edit to genres alone must not freeze the name, bio or
 * year, an edited genre list replaces the enriched one (so a removed genre is gone),
 * and a cleared name shows the canonical name on the web and over Subsonic alike.
 * Real router, real database.
 */

jest.mock("../../middleware/auth", () => ({
    requireAuth: (req: any, _res: any, next: any) => {
        req.user = { id: "admin-1", role: "admin" };
        next();
    },
    requireAdmin: (_req: any, _res: any, next: any) => next(),
}));
jest.mock("../../utils/redis", () => ({
    redisClient: { get: jest.fn(), setex: jest.fn(), del: jest.fn() },
}));
jest.mock("../../services/enrichment", () => ({ enrichmentService: {} }));
jest.mock("../../workers/unifiedEnrichment", () => ({
    getEnrichmentProgress: jest.fn(),
    runFullEnrichment: jest.fn(),
    reRunArtistsOnly: jest.fn(),
    reRunMoodTagsOnly: jest.fn(),
    resetAllEnrichmentData: jest.fn(),
    triggerEnrichmentNow: jest.fn(),
    startEnrichmentNow: jest.fn(),
}));
jest.mock("../../services/enrichmentState", () => ({ enrichmentStateService: {} }));
jest.mock("../../services/enrichmentFailureService", () => ({ enrichmentFailureService: {} }));
jest.mock("../../services/rateLimiter", () => ({ rateLimiter: {} }));
jest.mock("../../services/imageBackfill", () => ({ repairBrokenCovers: jest.fn() }));

import express from "express";
import request from "supertest";
import router from "../enrichment";
import artistOverviewRouter from "../library/artistOverview";
import { libraryRouter } from "../subsonic/library";
import { artistInfoRouter } from "../subsonic/artistInfo";
import { prisma } from "../../utils/db";
import { normalizeArtistName } from "../../services/artistIdentity";
import { getMergedGenres } from "../../utils/metadataOverrides";

const P = "enrovr";
const ARTIST = `${P}artist`;
const ALBUM = `${P}album`;

const app = express();
app.use(express.json());
app.use((req: any, _res, next) => {
    req.user = { id: `${P}usr`, username: "tester", role: "admin" };
    next();
});
app.use("/enrichment", router);
app.use("/library", artistOverviewRouter);
app.use("/rest", libraryRouter);
app.use("/rest", artistInfoRouter);

async function cleanup() {
    await prisma.album.deleteMany({ where: { id: { startsWith: P } } });
    await prisma.artist.deleteMany({ where: { id: { startsWith: P } } });
}

beforeEach(async () => {
    await cleanup();
    await prisma.artist.create({
        data: {
            id: ARTIST,
            name: "Canonical Name",
            normalizedName: normalizeArtistName("Canonical Name"),
            identityKey: `${P}-artist`,
            summary: "Enriched bio",
            genres: ["rock", "indie"],
        },
    });
    await prisma.album.create({
        data: {
            id: ALBUM,
            rgMbid: `${P}-rg`,
            artistId: ARTIST,
            title: "Canonical Title",
            year: 1999,
            primaryType: "Album",
            identityKey: `${P}-album`,
            genres: ["shoegaze", "dream pop"],
        },
    });
});

afterAll(async () => {
    await cleanup();
    await prisma.$disconnect();
});

async function subsonicArtistName(): Promise<string> {
    const res = await request(app).get(`/rest/getArtist.view?id=${ARTIST}&f=json`);
    expect(res.status).toBe(200);
    return res.body["subsonic-response"].artist.name;
}

describe("editing only the genres of an artist", () => {
    it("leaves name and bio un-overridden, so later enrichment still shows", async () => {
        await request(app)
            .put(`/enrichment/artists/${ARTIST}/metadata`)
            .send({ genres: ["rock"] })
            .expect(200);

        const row = await prisma.artist.findUniqueOrThrow({ where: { id: ARTIST } });
        expect(row.displayName).toBeNull();
        expect(row.userSummary).toBeNull();
        expect(row.userGenres).toEqual(["rock"]);
        expect(row.hasUserOverrides).toBe(true);

        // Enrichment updates the bio afterwards: web and Subsonic both show it.
        await prisma.artist.update({ where: { id: ARTIST }, data: { summary: "Newer bio" } });
        const web = await request(app).get(`/library/artists/${ARTIST}/overview`).expect(200);
        expect(web.body.bio).toBe("Newer bio");
        const info = await request(app).get(`/rest/getArtistInfo2.view?id=${ARTIST}&f=json`).expect(200);
        expect(info.body["subsonic-response"].artistInfo2.biography).toBe("Newer bio");
    });

    it("hides an enriched genre the user removed", async () => {
        await request(app)
            .put(`/enrichment/artists/${ARTIST}/metadata`)
            .send({ genres: ["rock"] })
            .expect(200);

        const web = await request(app).get(`/library/artists/${ARTIST}/overview`).expect(200);
        expect(web.body.genres).toEqual(["rock"]);
        expect(web.body.canonicalGenres).toEqual(["rock", "indie"]);
        const row = await prisma.artist.findUniqueOrThrow({ where: { id: ARTIST } });
        expect(getMergedGenres(row)).toEqual(["rock"]);
    });

    it("falls back to the enriched genres and clears the edited flag when the list is emptied", async () => {
        await request(app).put(`/enrichment/artists/${ARTIST}/metadata`).send({ genres: ["rock"] }).expect(200);
        const res = await request(app)
            .put(`/enrichment/artists/${ARTIST}/metadata`)
            .send({ genres: [] })
            .expect(200);

        expect(res.body.hasUserOverrides).toBe(false);
        const row = await prisma.artist.findUniqueOrThrow({ where: { id: ARTIST } });
        expect(row.hasUserOverrides).toBe(false);
        expect(getMergedGenres(row)).toEqual(["rock", "indie"]);
    });

    it("rejects genres that are not a list of strings", async () => {
        await request(app)
            .put(`/enrichment/artists/${ARTIST}/metadata`)
            .send({ genres: "rock" })
            .expect(400);
    });
});

describe("clearing an artist name or bio", () => {
    it("stores no override, so web and Subsonic both show the canonical name", async () => {
        await request(app).put(`/enrichment/artists/${ARTIST}/metadata`).send({ name: "Custom" }).expect(200);
        expect(await subsonicArtistName()).toBe("Custom");

        await request(app)
            .put(`/enrichment/artists/${ARTIST}/metadata`)
            .send({ name: "   ", bio: "" })
            .expect(200);

        const row = await prisma.artist.findUniqueOrThrow({ where: { id: ARTIST } });
        expect(row.displayName).toBeNull();
        expect(row.userSummary).toBeNull();
        expect(row.hasUserOverrides).toBe(false);

        const web = await request(app).get(`/library/artists/${ARTIST}/overview`).expect(200);
        expect(web.body.displayName).toBeNull();
        expect(web.body.name).toBe("Canonical Name");
        expect(web.body.bio).toBe("Enriched bio");
        expect(await subsonicArtistName()).toBe("Canonical Name");
    });

    it("shows the canonical name over Subsonic for a blank override stored before this fix", async () => {
        await prisma.artist.update({ where: { id: ARTIST }, data: { displayName: "", userSummary: "" } });
        expect(await subsonicArtistName()).toBe("Canonical Name");
        const web = await request(app).get(`/library/artists/${ARTIST}/overview`).expect(200);
        expect(web.body.bio).toBe("Enriched bio");
    });
});

describe("editing only the genres of an album", () => {
    it("leaves title and year un-overridden and replaces the enriched genres", async () => {
        await request(app)
            .put(`/enrichment/albums/${ALBUM}/metadata`)
            .send({ genres: ["dream pop"] })
            .expect(200);

        const row = await prisma.album.findUniqueOrThrow({ where: { id: ALBUM } });
        expect(row.displayTitle).toBeNull();
        expect(row.displayYear).toBeNull();
        expect(row.userGenres).toEqual(["dream pop"]);
        expect(getMergedGenres(row)).toEqual(["dream pop"]);
    });

    it("stores a cleared title as no override", async () => {
        await request(app).put(`/enrichment/albums/${ALBUM}/metadata`).send({ title: "Custom" }).expect(200);
        const res = await request(app)
            .put(`/enrichment/albums/${ALBUM}/metadata`)
            .send({ title: "" })
            .expect(200);

        expect(res.body.displayTitle).toBeNull();
        expect(res.body.hasUserOverrides).toBe(false);
    });
});
