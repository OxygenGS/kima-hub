/**
 * search3 (with a query) and getRandomSongs return complete song entries built
 * by mapSong, ask the search for library music only, and never offer missing
 * files; artists never carry a "native:" image path.
 */
jest.mock("../../../utils/db", () => ({
    prisma: {
        artist: { findMany: jest.fn() },
        album: { findMany: jest.fn() },
        track: { findMany: jest.fn() },
        $queryRaw: jest.fn(),
    },
}));
jest.mock("../../../services/search", () => ({
    searchService: { searchArtists: jest.fn(), searchAlbums: jest.fn(), searchTracks: jest.fn() },
}));

import express from "express";
import request from "supertest";
import { prisma } from "../../../utils/db";
import { searchService } from "../../../services/search";
import { searchRouter } from "../search";
import { mapAlbum, mapArtist } from "../mappers";

const app = express();
app.use("/rest", searchRouter);

const artistRow = { id: "ar1", name: "Artist", displayName: "Shown Artist", heroUrl: "native:artists/ar1.jpg", libraryAlbumCount: 2 };
const albumRow = {
    id: "al1", title: "Album", displayTitle: null, year: 2020, coverUrl: null, userCoverUrl: null, artistId: "ar1",
    lastSynced: new Date("2024-01-02T03:04:05Z"),
    artist: { id: "ar1", name: "Artist", displayName: null, genres: ["rock"], userGenres: null },
    tracks: [{ duration: 100 }, { duration: 50 }],
};
const trackRow = {
    id: "t1", title: "Song", filePath: "a/b/song.wav", trackNo: 4, discNumber: 1, duration: 200, mime: "PCM", fileSize: 999,
    album: { id: "al1", title: "Album", displayTitle: null, year: 2020,
        artist: { id: "ar1", name: "Artist", displayName: null, genres: ["rock"], userGenres: null } },
};

beforeEach(() => {
    jest.resetAllMocks();
    (searchService.searchArtists as jest.Mock).mockResolvedValue([{ id: "ar1" }]);
    (searchService.searchAlbums as jest.Mock).mockResolvedValue([{ id: "al1" }]);
    (searchService.searchTracks as jest.Mock).mockResolvedValue([{ id: "t1" }]);
    (prisma.artist.findMany as jest.Mock).mockResolvedValue([artistRow]);
    (prisma.album.findMany as jest.Mock).mockResolvedValue([albumRow]);
    (prisma.track.findMany as jest.Mock).mockResolvedValue([trackRow]);
});

describe("search3 with a query", () => {
    it("returns complete entries and asks for library music only", async () => {
        const res = await request(app).get("/rest/search3.view?query=song&f=json&songOffset=20");
        const result = res.body["subsonic-response"].searchResult3;
        expect(result.song[0]).toEqual(expect.objectContaining({
            id: "t1", isDir: false, parent: "al1", track: 4, size: 999,
            contentType: "audio/wav", suffix: "wav", genre: "rock",
        }));
        expect(result.album[0]).toEqual(expect.objectContaining({ id: "al1", songCount: 2, duration: 150, created: "2024-01-02T03:04:05.000Z" }));
        expect(result.artist[0]).toEqual(expect.objectContaining({ id: "ar1", name: "Shown Artist", albumCount: 2 }));
        expect(result.artist[0].artistImageUrl).toBeUndefined();
        expect(searchService.searchTracks).toHaveBeenCalledWith(expect.objectContaining({ offset: 20, libraryOnly: true }));
        expect(searchService.searchAlbums).toHaveBeenCalledWith(expect.objectContaining({ libraryOnly: true }));
    });
});

describe("getRandomSongs", () => {
    it("maps rows with mapSong and excludes missing or corrupt files", async () => {
        (prisma.$queryRaw as jest.Mock).mockResolvedValue([{
            id: "t1", title: "Song", trackNo: 1, discNumber: null, duration: 200, mime: "MPEG 1 Layer 3", fileSize: 5,
            filePath: "x/song.mp3", albumId: "al1", albumTitle: "Album", albumDisplayTitle: null, albumYear: 2000,
            artistId: "ar1", artistName: "Artist", artistDisplayName: "Shown", artistGenres: [], artistUserGenres: null,
        }]);
        const res = await request(app).get("/rest/getRandomSongs.view?f=json");
        expect(res.body["subsonic-response"].randomSongs.song[0]).toEqual(expect.objectContaining({
            contentType: "audio/mpeg", suffix: "mp3", isDir: false, parent: "al1", artist: "Shown",
        }));
        const sqlText = JSON.stringify((prisma.$queryRaw as jest.Mock).mock.calls[0]);
        expect(sqlText).toContain("missingSince");
        expect(sqlText).toContain("corrupt");
    });
});

describe("mappers", () => {
    it("keeps an http artist image and drops a native: path", () => {
        expect(mapArtist({ ...artistRow, heroUrl: "https://img.example/a.jpg" })["@_artistImageUrl"]).toBe("https://img.example/a.jpg");
        expect(mapArtist(artistRow)["@_artistImageUrl"]).toBeUndefined();
    });
    it("gives albums a created date", () => {
        expect(mapAlbum(albumRow, "Artist")["@_created"]).toBe("2024-01-02T03:04:05.000Z");
    });
});
