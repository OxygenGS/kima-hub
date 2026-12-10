/**
 * A cleanup (the daily integrity check, another scan's last step) removes
 * artists that have no album. A scan makes the artist first and the album a
 * moment later; when the cleanup lands in between, the file is processed once
 * more instead of being left out until the next scan. Real database.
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
import { removeArtistsWithoutAlbums } from "../orphanArtists";

jest.setTimeout(60_000);

const NAMES = ["ScanRace Artist"];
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
    await prisma.$executeRawUnsafe(`DELETE FROM "Track" WHERE "filePath" LIKE '%ScanRace%'`);
    await prisma.album.deleteMany({ where: { artistId: { in: ids } } });
    await prisma.artist.deleteMany({ where: { id: { in: ids } } });
}

beforeEach(async () => {
    await wipe();
    musicDir = fs.mkdtempSync(path.join(os.tmpdir(), "scanrace-"));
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

it("adds the track when its artist is removed between artist and album", async () => {
    // The scanner looks for a local artist image after resolving the artist and
    // before making the album: the moment a cleanup can take the artist.
    (findLocalArtistImage as jest.Mock).mockImplementationOnce(async () => {
        await removeArtistsWithoutAlbums(prisma);
        return null;
    });

    const result = await scan([
        place("ScanRace Artist/Album/01.flac", { album: "ScanRace Album", albumartist: "ScanRace Artist", title: "One" }),
    ]);

    expect(result.errors).toEqual([]);
    expect(result.tracksAdded).toBe(1);
    const artist = await prisma.artist.findFirstOrThrow({ where: { name: "ScanRace Artist" } });
    const album = await prisma.album.findFirstOrThrow({ where: { artistId: artist.id } });
    expect(await prisma.track.count({ where: { albumId: album.id } })).toBe(1);
});
