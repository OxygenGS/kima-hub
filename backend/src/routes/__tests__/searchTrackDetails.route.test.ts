// A track in the search answer carries what a result row shows: its real number on the album, its
// disc and the album's cover. Real database and the real route; no external service is asked.

jest.mock("../../middleware/auth", () => ({
    requireAuth: (req: any, _res: any, next: any) => {
        req.user = { id: "search-details-user", role: "user" };
        next();
    },
}));

import express from "express";
import request from "supertest";
import { randomUUID } from "crypto";
import { prisma } from "../../utils/db";
import { redisClient } from "../../utils/redis";
import { closeClient } from "../../utils/closeRedisClient";
import searchRoutes from "../search";

jest.setTimeout(30_000);

// A word nothing else contains, so the answer holds only what is made here and no cached answer exists.
const word = `zq${randomUUID().replace(/-/g, "").slice(0, 12)}`;
const artistId = `search-details-artist-${word}`;
const albumId = `search-details-album-${word}`;
const trackId = `search-details-track-${word}`;

const app = express();
app.use("/api/search", searchRoutes);

beforeAll(async () => {
    await prisma.artist.create({ data: { id: artistId, name: "Details Artist", identityKey: artistId } });
    await prisma.album.create({
        data: {
            id: albumId, artistId, rgMbid: `rg-${word}`, title: `Album ${word}`, displayTitle: "Shown Album Title",
            primaryType: "Album", coverUrl: "native:albums/details.png", year: 2021,
        },
    });
    await prisma.track.create({
        data: {
            id: trackId, albumId, title: `Song ${word}`, displayTitle: "Shown Song Title", trackNo: 7, displayTrackNo: 9,
            discNumber: 2, discSubtitle: "Live", duration: 211, filePath: `/tmp/${word}.flac`, fileModified: new Date(), fileSize: 1234,
        },
    });
});

afterAll(async () => {
    await prisma.artist.deleteMany({ where: { id: artistId } });
    await prisma.$disconnect();
    await closeClient(redisClient);
});

describe("GET /api/search", () => {
    it("gives a track its real number, disc and cover, next to everything it gave before", async () => {
        const res = await request(app).get("/api/search").query({ q: word, type: "all" });
        expect(res.status).toBe(200);

        const track = res.body.tracks.find((t: { id: string }) => t.id === trackId);
        expect(track).toEqual({
            id: trackId,
            title: `Song ${word}`,
            displayTitle: "Shown Song Title",
            albumId,
            duration: 211,
            trackNo: 7,
            displayTrackNo: 9,
            discNumber: 2,
            discSubtitle: "Live",
            album: {
                id: albumId,
                title: `Album ${word}`,
                displayTitle: "Shown Album Title",
                artistId,
                coverUrl: "native:albums/details.png",
                coverArt: "native:albums/details.png",
                artist: { id: artistId, name: "Details Artist", mbid: "" },
            },
        });

        const album = res.body.albums.find((a: { id: string }) => a.id === albumId);
        expect(album).toMatchObject({ id: albumId, coverUrl: "native:albums/details.png", coverArt: "native:albums/details.png", year: 2021 });
    });

    it("answers the same for a search of tracks only", async () => {
        const res = await request(app).get("/api/search").query({ q: word, type: "tracks" });
        expect(res.status).toBe(200);
        expect(res.body.tracks.find((t: { id: string }) => t.id === trackId)).toMatchObject({ trackNo: 7, discNumber: 2, album: { coverArt: "native:albums/details.png" } });
    });

    it("still answers with empty lists for an empty question", async () => {
        const res = await request(app).get("/api/search").query({ q: "  " });
        expect(res.body).toEqual({ artists: [], albums: [], tracks: [], audiobooks: [], podcasts: [], episodes: [] });
    });
});
