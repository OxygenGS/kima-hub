// A small, fixed library for the client contract tests: every id, name and date is chosen here, so the
// answers the routes give for it are the same on every run and can be kept as files.

import fs from "fs";
import path from "path";
import bcrypt from "bcrypt";
import { prisma } from "../../utils/db";

export const CONTRACT_PASSWORD = "contract password";
export const CONTRACT_DATE = new Date("2026-01-01T12:00:00.000Z");

export const IDS = {
    user: "contract-user",
    artist: "contract-artist-1",
    artistWithoutMbid: "contract-artist-2",
    album: "contract-album-1",
    ep: "contract-album-2",
    single: "contract-album-3",
    track: "contract-track-1",
    playlist: "contract-playlist-1",
} as const;

/** The one track with a real file behind it. Paths are relative to the music root, as the scanner stores them. */
export const PLAYABLE_FILE = "Aurora Fields/First Light/01 - Daybreak.wav";
export const COVER_FILE = "albums/contract-album-1.png";

/** One second of silence: 8 kHz, mono, 16 bit. Small, valid, and the same bytes every time. */
export function silentWav(seconds = 1): Buffer {
    const sampleRate = 8000;
    const dataSize = sampleRate * 2 * seconds;
    const header = Buffer.alloc(44);
    header.write("RIFF", 0);
    header.writeUInt32LE(36 + dataSize, 4);
    header.write("WAVE", 8);
    header.write("fmt ", 12);
    header.writeUInt32LE(16, 16);
    header.writeUInt16LE(1, 20); // PCM
    header.writeUInt16LE(1, 22); // mono
    header.writeUInt32LE(sampleRate, 24);
    header.writeUInt32LE(sampleRate * 2, 28);
    header.writeUInt16LE(2, 32);
    header.writeUInt16LE(16, 34);
    header.write("data", 36);
    header.writeUInt32LE(dataSize, 40);
    return Buffer.concat([header, Buffer.alloc(dataSize)]);
}

/** A 1x1 PNG. */
export const TINY_PNG = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
    "base64",
);

/** Removes everything a list answer could pick up, so only the library below is in it. */
export async function wipeContractLibrary() {
    await prisma.playlist.deleteMany({});
    await prisma.artist.deleteMany({});
    await prisma.user.deleteMany({ where: { username: { startsWith: "contract-" } } });
}

export async function seedContractLibrary(musicRoot: string, coversRoot: string) {
    await wipeContractLibrary();

    const wav = silentWav();
    const audioPath = path.join(musicRoot, PLAYABLE_FILE);
    fs.mkdirSync(path.dirname(audioPath), { recursive: true });
    fs.writeFileSync(audioPath, wav);
    const coverPath = path.join(coversRoot, COVER_FILE);
    fs.mkdirSync(path.dirname(coverPath), { recursive: true });
    fs.writeFileSync(coverPath, TINY_PNG);

    await prisma.user.create({
        data: {
            id: IDS.user,
            username: "contract-listener",
            passwordHash: await bcrypt.hash(CONTRACT_PASSWORD, 4),
            canDownloadTracks: true,
            createdAt: CONTRACT_DATE,
        },
    });

    await prisma.artist.create({
        data: {
            id: IDS.artist,
            mbid: "11111111-1111-4111-8111-111111111111",
            name: "Aurora Fields",
            identityKey: "contract:aurora fields",
            sortName: "aurora fields",
            normalizedName: "aurora fields",
            summary: "A band that exists only in the contract tests.",
            genres: ["ambient", "post-rock"],
            lastSynced: CONTRACT_DATE,
            libraryAlbumCount: 2,
            totalTrackCount: 4,
        },
    });
    // No MusicBrainz id, and a name outside ASCII: both are normal in a real library.
    await prisma.artist.create({
        data: {
            id: IDS.artistWithoutMbid,
            mbid: null,
            name: "Émile & the Quiet",
            identityKey: "contract:emile & the quiet",
            sortName: "emile & the quiet",
            normalizedName: "emile & the quiet",
            lastSynced: CONTRACT_DATE,
            libraryAlbumCount: 1,
            totalTrackCount: 1,
        },
    });

    await prisma.album.create({
        data: {
            id: IDS.album,
            rgMbid: "22222222-2222-4222-8222-222222222221",
            artistId: IDS.artist,
            title: "First Light",
            identityKey: "first light",
            sortName: "first light",
            year: 2019,
            originalYear: 2019,
            coverUrl: `native:${COVER_FILE}`,
            primaryType: "Album",
            label: "Contract Records",
            genres: ["ambient"],
            lastSynced: CONTRACT_DATE,
        },
    });
    await prisma.album.create({
        data: {
            id: IDS.ep,
            rgMbid: "22222222-2222-4222-8222-222222222222",
            artistId: IDS.artist,
            title: "Low Tide",
            displayTitle: "Low Tide (EP)",
            identityKey: "low tide",
            sortName: "low tide",
            year: null,
            primaryType: "EP",
            hasUserOverrides: true,
            lastSynced: CONTRACT_DATE,
        },
    });
    await prisma.album.create({
        data: {
            id: IDS.single,
            rgMbid: "22222222-2222-4222-8222-222222222223",
            artistId: IDS.artistWithoutMbid,
            title: "Stille Nacht",
            identityKey: "stille nacht",
            sortName: "stille nacht",
            year: 2024,
            primaryType: "Single",
            lastSynced: CONTRACT_DATE,
        },
    });

    const track = (data: {
        id: string;
        albumId: string;
        title: string;
        trackNo: number;
        duration: number;
        filePath: string;
        mime?: string;
        fileSize?: number;
        discNumber?: number;
        discSubtitle?: string;
        displayTitle?: string;
        loudness?: number;
        missingSince?: Date;
        isrc?: string;
    }) =>
        prisma.track.create({
            data: {
                mime: "audio/flac",
                fileSize: 1_000_000 + data.trackNo,
                fileModified: CONTRACT_DATE,
                updatedAt: CONTRACT_DATE,
                hasUserOverrides: data.displayTitle !== undefined,
                ...data,
            },
        });

    await track({
        id: IDS.track,
        albumId: IDS.album,
        title: "Daybreak",
        trackNo: 1,
        discNumber: 1,
        duration: 1,
        filePath: PLAYABLE_FILE,
        mime: "audio/wav",
        fileSize: wav.length,
        loudness: -14.2,
        isrc: "QZCON2600001",
    });
    await track({
        id: "contract-track-2",
        albumId: IDS.album,
        title: "Fields",
        displayTitle: "Fields (Morning Version)",
        trackNo: 2,
        discNumber: 1,
        duration: 245,
        filePath: "Aurora Fields/First Light/02 - Fields.flac",
    });
    await track({
        id: "contract-track-3",
        albumId: IDS.album,
        title: "Afterglow",
        trackNo: 1,
        discNumber: 2,
        discSubtitle: "Live",
        duration: 301,
        filePath: "Aurora Fields/First Light/2-01 - Afterglow.flac",
        // Known to the library, but its file is gone: listed, not playable.
        missingSince: CONTRACT_DATE,
    });
    await track({
        id: "contract-track-4",
        albumId: IDS.ep,
        title: "Low Tide",
        trackNo: 1,
        duration: 198,
        filePath: "Aurora Fields/Low Tide/01 - Low Tide.mp3",
        mime: "audio/mpeg",
    });
    await track({
        id: "contract-track-5",
        albumId: IDS.single,
        title: "Stille Nacht",
        trackNo: 1,
        duration: 172,
        filePath: "Emile & the Quiet/Stille Nacht/01 - Stille Nacht.opus",
        mime: "audio/opus",
    });

    await prisma.playlist.create({
        data: {
            id: IDS.playlist,
            userId: IDS.user,
            name: "Morning",
            createdAt: CONTRACT_DATE,
            updatedAt: CONTRACT_DATE,
            items: {
                create: [
                    { id: "contract-item-1", trackId: IDS.track, sort: 0, rank: "a0" },
                    { id: "contract-item-2", trackId: "contract-track-4", sort: 1, rank: "a1" },
                ],
            },
        },
    });
}
