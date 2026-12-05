/**
 * Two scanner decisions on a real database and temp directory:
 * - Ownership follows the resolved album's location: no file of a DISCOVER
 *   album (first or later) records an OwnedAlbum; a LIBRARY album does.
 * - Only a file whose audio cannot be read is marked corrupt; another failure
 *   while processing (here an artwork lookup) leaves the track playable.
 */

jest.mock("../../utils/logger", () => ({
    logger: { warn: jest.fn(), debug: jest.fn(), error: jest.fn(), info: jest.fn() },
}));
jest.mock("../../services/featureDetection", () => ({
    featureDetection: {
        getFeatures: jest.fn().mockResolvedValue({
            musicCNN: false,
            vibeEmbeddings: false,
            audiobookshelfEnabled: false,
            fpcalc: false,
        }),
    },
}));
jest.mock("../../services/acoustidService", () => ({
    acoustidService: { lookup: jest.fn().mockResolvedValue(null) },
}));
jest.mock("../../services/fpcalc", () => ({
    fpcalcService: {
        isAvailable: jest.fn().mockResolvedValue(false),
        fingerprintFile: jest.fn().mockResolvedValue(null),
    },
}));
jest.mock("../../services/coverArtExtractor", () => ({
    CoverArtExtractor: jest.fn().mockImplementation(() => ({})),
}));
jest.mock("../../services/artwork", () => ({
    findAlbumArtwork: jest.fn().mockResolvedValue(null),
}));
jest.mock("../../services/artistCountsService", () => ({
    backfillAllArtistCounts: jest.fn().mockResolvedValue(undefined),
}));
jest.mock("../../services/imageStorage", () => ({
    findLocalArtistImage: jest.fn().mockResolvedValue(null),
}));

import fs from "fs";
import os from "os";
import path from "path";
import { parseFile } from "music-metadata";
import { prisma } from "../../utils/db";
import { findLocalArtistImage } from "../imageStorage";
import { MusicScannerService } from "../musicScanner";

jest.setTimeout(60_000);

const NAMES = ["OwnCorrupt Discoverer", "OwnCorrupt Librarian", "OwnCorrupt Player"];
let musicDir: string;

function place(rel: string, common: Record<string, unknown>) {
    const file = path.join(musicDir, rel);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, "dummy audio bytes");
    return [file, { common: { track: { no: 1 }, disk: { no: 1 }, ...common }, format: { duration: 200, codec: "flac" }, native: {} }] as const;
}

async function wipe() {
    const artists = await prisma.artist.findMany({ where: { name: { in: NAMES } }, select: { id: true } });
    const ids = artists.map((a) => a.id);
    await prisma.ownedAlbum.deleteMany({ where: { artistId: { in: ids } } });
    await prisma.$executeRawUnsafe(`DELETE FROM "Track" WHERE "filePath" LIKE '%OwnCorrupt%'`);
    await prisma.album.deleteMany({ where: { artistId: { in: ids } } });
    await prisma.artist.deleteMany({ where: { id: { in: ids } } });
}

beforeEach(async () => {
    await wipe();
    musicDir = fs.mkdtempSync(path.join(os.tmpdir(), "owncorrupt-"));
});

afterEach(() => fs.rmSync(musicDir, { recursive: true, force: true }));

afterAll(async () => {
    await wipe();
    await prisma.$disconnect();
});

async function scan(entries: Array<readonly [string, unknown]>, failing: Set<string> = new Set()) {
    const byFile = new Map(entries);
    (parseFile as jest.Mock).mockReset();
    (parseFile as jest.Mock).mockImplementation(async (file: string) => {
        if (failing.has(file)) throw new Error("Unexpected end of stream");
        return byFile.get(file);
    });
    return new MusicScannerService().scanLibrary(musicDir);
}

describe("ownership follows the album's location", () => {
    it("records no OwnedAlbum for any file of a DISCOVER album", async () => {
        const tags = { album: "OwnCorrupt Disc Album", albumartist: "OwnCorrupt Discoverer" };
        // The first file creates the album; the later ones arrive in a second
        // scan, so they resolve it as an existing row (a lookup hit).
        const first = place("discovery/OwnCorrupt Discoverer/Album/01.flac", { ...tags, title: "One" });
        await scan([first]);
        await scan([
            first,
            place("discovery/OwnCorrupt Discoverer/Album/02.flac", { ...tags, title: "Two", track: { no: 2 } }),
            place("discovery/OwnCorrupt Discoverer/Album/03.flac", { ...tags, title: "Three", track: { no: 3 } }),
        ]);
        const artist = await prisma.artist.findFirstOrThrow({ where: { name: "OwnCorrupt Discoverer" } });
        const albums = await prisma.album.findMany({ where: { artistId: artist.id } });
        expect(albums.map((a) => a.location)).toEqual(["DISCOVER"]);
        expect(await prisma.track.count({ where: { albumId: albums[0].id } })).toBe(3);
        expect(await prisma.ownedAlbum.count({ where: { artistId: artist.id } })).toBe(0);
    });

    it("records an OwnedAlbum for a LIBRARY album", async () => {
        const tags = { album: "OwnCorrupt Lib Album", albumartist: "OwnCorrupt Librarian" };
        await scan([
            place("OwnCorrupt Librarian/Album/01.flac", { ...tags, title: "One" }),
            place("OwnCorrupt Librarian/Album/02.flac", { ...tags, title: "Two", track: { no: 2 } }),
        ]);
        const artist = await prisma.artist.findFirstOrThrow({ where: { name: "OwnCorrupt Librarian" } });
        const album = await prisma.album.findFirstOrThrow({ where: { artistId: artist.id } });
        expect(album.location).toBe("LIBRARY");
        expect(await prisma.ownedAlbum.count({ where: { artistId: artist.id, rgMbid: album.rgMbid } })).toBe(1);
    });
});

describe("what marks a track corrupt", () => {
    const rel = path.join("OwnCorrupt Player", "Album", "01.flac");
    const tags = { album: "OwnCorrupt Play Album", albumartist: "OwnCorrupt Player", title: "One" };

    async function firstScanThenTouch() {
        const entry = place(rel, tags);
        await scan([entry]);
        const later = new Date(Date.now() + 60_000);
        fs.utimesSync(entry[0], later, later);
        return entry;
    }

    it("a processing failure that is not the file's fault leaves the track playable", async () => {
        const entry = await firstScanThenTouch();
        (findLocalArtistImage as jest.Mock).mockRejectedValueOnce(new Error("database hiccup"));
        const result = await scan([entry]);
        expect(result.errors.length).toBe(1);
        expect(result.tracksCorrupt).toBe(0);
        const track = await prisma.track.findUniqueOrThrow({ where: { filePath: rel } });
        expect(track.corrupt).toBe(false);
    });

    it("an unreadable file is marked corrupt", async () => {
        const entry = await firstScanThenTouch();
        const result = await scan([entry], new Set([entry[0]]));
        expect(result.tracksCorrupt).toBe(1);
        const track = await prisma.track.findUniqueOrThrow({ where: { filePath: rel } });
        expect(track.corrupt).toBe(true);
    });
});
