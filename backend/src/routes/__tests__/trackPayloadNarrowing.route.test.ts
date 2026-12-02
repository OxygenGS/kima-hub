/**
 * List and detail responses carry only the track columns clients read. A full
 * Track row includes the AcoustID fingerprint (~3.5 kB) and the server-side file
 * path; neither may reach a response. Real database, real routes.
 */
jest.mock("../../services/lidarr", () => ({
    lidarrService: { getMissingTracksByAlbumMbid: jest.fn().mockResolvedValue([]) },
}));
jest.mock("../../services/deezer", () => ({
    deezerService: { getTrackPreview: jest.fn().mockResolvedValue(null) },
}));

import express from "express";
import request from "supertest";
import bcrypt from "bcrypt";
import { prisma } from "../../utils/db";
import { generateToken, requireAuthOrToken } from "../../middleware/auth";
import albumsRouter from "../library/albums";
import tracksRouter from "../library/tracks";
import playlistsRouter from "../playlists";
import { subsonicRouter } from "../subsonic/index";
import { redisClient } from "../../utils/redis";
import { closeClient } from "../../utils/closeRedisClient";

jest.setTimeout(30_000);

const P = "narrowpay";
const FINGERPRINT = "FPSECRET" + "x".repeat(3000);
const PATH_MARK = "secret-server-path";
const PASSWORD = "narrow-payload-password";

async function cleanup() {
    await prisma.playlist.deleteMany({ where: { id: { startsWith: P } } });
    await prisma.play.deleteMany({ where: { userId: { startsWith: P } } });
    await prisma.likedTrack.deleteMany({ where: { userId: { startsWith: P } } });
    await prisma.ownedAlbum.deleteMany({ where: { artistId: { startsWith: P } } });
    await prisma.track.deleteMany({ where: { id: { startsWith: P } } });
    await prisma.album.deleteMany({ where: { id: { startsWith: P } } });
    await prisma.artist.deleteMany({ where: { id: { startsWith: P } } });
    await prisma.user.deleteMany({ where: { id: { startsWith: P } } });
}

let token: string;
const trackIds = [1, 2, 3, 4, 5].map((n) => `${P}t${n}`);

beforeAll(async () => {
    await cleanup();
    const user = await prisma.user.create({
        data: { id: P + "user", username: P + "user", passwordHash: await bcrypt.hash(PASSWORD, 4), role: "user" },
    });
    token = generateToken(user);
    await prisma.artist.create({ data: { id: P + "artist", name: "Narrow Artist", identityKey: P + "artist" } });
    await prisma.album.create({
        data: { id: P + "album", artistId: P + "artist", rgMbid: P + "rg", title: "Narrow Album",
                primaryType: "Album", location: "LIBRARY", coverUrl: "native:albums/narrow.jpg" },
    });
    // A suggestion the user nevertheless owns (an OwnedAlbum row on its release group).
    await prisma.album.create({
        data: { id: P + "disc", artistId: P + "artist", rgMbid: P + "rg-disc", title: "Owned Suggestion",
                identityKey: P + "disc", primaryType: "Album", location: "DISCOVER" },
    });
    await prisma.ownedAlbum.create({ data: { artistId: P + "artist", rgMbid: P + "rg-disc", source: "test" } });
    for (const [i, id] of trackIds.entries()) {
        await prisma.track.create({
            data: {
                id, albumId: P + "album", title: `Song ${i + 1}`, trackNo: i + 1, duration: 100 + i,
                filePath: `${PATH_MARK}/${id}.flac`, fileModified: new Date("2026-01-01T00:00:00Z"), fileSize: 1000,
                acoustidFingerprint: FINGERPRINT, bpm: 120, energy: 0.5, moodTags: [], essentiaGenres: [],
            },
        });
    }
    await prisma.track.create({
        data: {
            id: P + "td", albumId: P + "disc", title: "Suggested", trackNo: 1, duration: 90,
            filePath: `${PATH_MARK}/td.flac`, fileModified: new Date(), fileSize: 1,
            acoustidFingerprint: FINGERPRINT, moodTags: [], essentiaGenres: [],
        },
    });
    // Ranks out of insertion order, with a pending track between items 2 and 3.
    await prisma.playlist.create({ data: { id: P + "pl", userId: P + "user", name: "Narrow Playlist" } });
    const ranks = ["e", "a", "c", "b", "d"];
    for (const [i, trackId] of trackIds.entries()) {
        await prisma.playlistItem.create({
            data: { id: `${P}pi${i}`, playlistId: P + "pl", trackId, sort: i, rank: ranks[i] },
        });
    }
    await prisma.playlistPendingTrack.create({
        data: { id: P + "pend", playlistId: P + "pl", spotifyArtist: "X", spotifyTitle: "Y", spotifyAlbum: "Z",
                sort: 9, rank: "bm" },
    });
    await prisma.likedTrack.create({ data: { userId: P + "user", trackId: trackIds[0] } });
    await prisma.play.create({ data: { userId: P + "user", trackId: trackIds[1], source: "LIBRARY" } });
});

afterAll(async () => {
    await cleanup();
    await closeClient(redisClient);
});

const app = express();
app.use(express.json());
app.use("/api/library", requireAuthOrToken, albumsRouter);
app.use("/api/library", requireAuthOrToken, tracksRouter);
app.use("/api/playlists", playlistsRouter);
app.use("/rest", subsonicRouter);

const get = (url: string) => request(app).get(url).set("Authorization", "Bearer " + token);
const subsonic = (view: string, query: Record<string, string> = {}) =>
    request(app).get(`/rest/${view}`).query({ u: P + "user", p: PASSWORD, f: "json", ...query });

function expectNoPrivateTrackFields(body: unknown) {
    const text = JSON.stringify(body);
    expect(text).not.toContain("FPSECRET");
    expect(text).not.toContain("acoustidFingerprint");
    expect(text).not.toContain(PATH_MARK);
    expect(text).not.toContain("filePath");
}

describe("track payloads never carry the fingerprint or the file path", () => {
    it("album detail", async () => {
        const res = await get(`/api/library/albums/${P}album`).expect(200);
        expect(res.body.tracks).toHaveLength(5);
        expect(res.body.tracks[0]).toMatchObject({
            id: trackIds[0], title: "Song 1", trackNo: 1, duration: 100, isAvailable: true,
            audioFeatures: expect.objectContaining({ bpm: 120, energy: 0.5 }),
        });
        expectNoPrivateTrackFields(res.body);
    });

    it("track list and shuffle", async () => {
        const list = await get(`/api/library/tracks?albumId=${P}album`).expect(200);
        expect(list.body.tracks.map((t: { id: string }) => t.id)).toEqual(trackIds);
        expect(list.body.tracks[0].album).toMatchObject({ id: P + "album", coverArt: "native:albums/narrow.jpg" });
        expectNoPrivateTrackFields(list.body);

        const shuffle = await get("/api/library/tracks/shuffle?limit=100").expect(200);
        expect(shuffle.body.tracks.length).toBeGreaterThan(0);
        expectNoPrivateTrackFields(shuffle.body);
    });

    it("recently listened answers from the play's artist only", async () => {
        const res = await get("/api/library/recently-listened?limit=10").expect(200);
        expect(res.body.items).toEqual([
            expect.objectContaining({ id: P + "artist", name: "Narrow Artist", type: "artist" }),
        ]);
        expectNoPrivateTrackFields(res.body);
    });

    it("playlist detail sends items and pending tracks once each, rank-ordered", async () => {
        const res = await get(`/api/playlists/${P}pl`).expect(200);
        expect(res.body.mergedItems).toBeUndefined();
        expect(res.body.items.map((i: { rank: string }) => i.rank)).toEqual(["a", "b", "c", "d", "e"]);
        expect(res.body.items[0]).toMatchObject({
            type: "track", track: { id: trackIds[1], album: { id: P + "album", coverArt: "native:albums/narrow.jpg" } },
        });
        expect(res.body.pendingTracks).toEqual([
            expect.objectContaining({ id: P + "pend", type: "pending", rank: "bm" }),
        ]);
        expect(res.body).toMatchObject({ trackCount: 5, pendingCount: 1 });
        expectNoPrivateTrackFields(res.body);
    });

    it("playlist list keeps the legacy cover items: the first four by rank", async () => {
        const res = await get("/api/playlists").expect(200);
        const mine = res.body.find((pl: { id: string }) => pl.id === P + "pl");
        expect(mine.items).toEqual(["pi1", "pi3", "pi2", "pi4"].map((id) => ({
            id: P + id, track: { album: { coverUrl: "native:albums/narrow.jpg" } },
        })));
        expect(mine.trackCount).toBe(5);

        const studio = await get("/api/playlists/studio?owner=mine").expect(200);
        const card = studio.body.items.find((pl: { id: string }) => pl.id === P + "pl");
        expect(card.items).toEqual(mine.items);
    });

    it("the owned album filter includes a suggestion an OwnedAlbum row claims", async () => {
        const res = await get(`/api/library/albums?filter=owned&artistId=${P}artist`).expect(200);
        expect(res.body.albums.map((a: { id: string }) => a.id).sort()).toEqual([P + "album", P + "disc"]);
        expect(res.body.total).toBe(2);
    });

    it("Subsonic playlists, playlist and starred", async () => {
        const lists = (await subsonic("getPlaylists.view").expect(200)).body["subsonic-response"];
        const pl = lists.playlists.playlist.find((p: { id: string }) => p.id === P + "pl");
        expect(pl).toMatchObject({ songCount: 5, duration: 100 + 101 + 102 + 103 + 104, owner: P + "user" });

        const one = (await subsonic("getPlaylist.view", { id: P + "pl" }).expect(200)).body["subsonic-response"];
        expect(one.playlist.entry.map((e: { id: string }) => e.id)).toEqual(
            [trackIds[1], trackIds[3], trackIds[2], trackIds[4], trackIds[0]],
        );
        expect(one.playlist.entry[0]).toMatchObject({ album: "Narrow Album", artist: "Narrow Artist", size: 1000 });
        expectNoPrivateTrackFields(one);

        const starred = (await subsonic("getStarred2.view").expect(200)).body["subsonic-response"];
        expect(starred.starred2.song.map((s: { id: string }) => s.id)).toEqual([trackIds[0]]);
        expectNoPrivateTrackFields(starred);
    });

    it("Subsonic getPlaylist refuses a private playlist of someone else", async () => {
        const other = await prisma.user.create({
            data: { id: P + "other", username: P + "other", passwordHash: await bcrypt.hash(PASSWORD, 4) },
        });
        const res = await request(app).get("/rest/getPlaylist.view")
            .query({ u: other.username, p: PASSWORD, f: "json", id: P + "pl" });
        expect(res.body["subsonic-response"].error.code).toBe(50);
        expectNoPrivateTrackFields(res.body);
    });
});
