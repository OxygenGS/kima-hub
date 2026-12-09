// What the client contract tests need beyond the music library: podcasts, audiobooks with a stand-in for
// the Audiobookshelf server they come from, notifications, a Discover Weekly, and a handful of tracks the
// analyser has heard. Every id, name and date is chosen here, as in ./contractLibrary.ts.

import fs from "fs";
import http from "http";
import path from "path";
import type { AddressInfo } from "net";
import { startOfWeek } from "date-fns";
import { prisma } from "../../utils/db";
import { encryptField } from "../../utils/encryption";
import { invalidateSystemSettingsCache } from "../../utils/systemSettings";
import { audiobookshelfService } from "../../services/audiobookshelf";
import { buildMatching } from "../../services/matching/state";
import { CONTRACT_DATE, IDS } from "./contractLibrary";
import { seedEmbedding } from "./embeddingFixtures";

export const PHASE5 = {
    podcast: "contract-podcast-1",
    podcastWithoutLocalCover: "contract-podcast-2",
    episode: "contract-episode-1",
    feedUrl: "https://feeds.example.org/quiet-hours.xml",
    newFeedUrl: "https://feeds.example.org/night-shift.xml",
    itunesId: "1000000001",
    book: "contract-book-1",
    secondBook: "contract-book-2",
    series: "Northern Tales",
    absKey: "contract-audiobookshelf-key",
    releaseMbid: "44444444-4444-4444-8444-444444444442",
} as const;

/** A 1x1 JPEG. */
export const TINY_JPEG = Buffer.from(
    "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAFA3PEY8MlBGQUZaVVBfeMiCeG5uePWvuZHI////////////////////////////////////////////////////" +
        "wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAAAP/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AP//Z",
    "base64",
);

/** Silent MPEG audio: frames of 417 bytes (layer 3, 128 kbit/s, 44.1 kHz), each a header and nothing else. */
export function silentMp3(frames = 8): Buffer {
    const frame = Buffer.alloc(417);
    frame.writeUInt32BE(0xfffb9000, 0);
    return Buffer.concat(Array.from({ length: frames }, () => frame));
}

/**
 * Two followed shows. The first has three episodes, a picture the server holds, and a newest episode whose
 * audio the server holds and in which the listener stopped after ten minutes. The second has only its
 * publisher's picture.
 */
export async function seedPodcasts(cacheRoot: string) {
    await wipePodcasts();

    const audio = silentMp3();
    const audioPath = path.join(cacheRoot, "podcast-audio", `${PHASE5.episode}.mp3`);
    const showCover = path.join(cacheRoot, "covers", "podcasts", `${PHASE5.podcast}.jpg`);
    const episodeCover = path.join(cacheRoot, "covers", "podcasts", "episodes", `${PHASE5.episode}.jpg`);
    for (const [file, bytes] of [[audioPath, audio], [showCover, TINY_JPEG], [episodeCover, TINY_JPEG]] as const) {
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, bytes);
    }

    await prisma.podcast.create({
        data: {
            id: PHASE5.podcast,
            feedUrl: PHASE5.feedUrl,
            title: "The Quiet Hours",
            author: "Mara Lind",
            description: "<p>Conversations recorded after midnight.</p>",
            imageUrl: "https://img.example.org/quiet-hours.jpg",
            localCoverPath: showCover,
            itunesId: PHASE5.itunesId,
            language: "en",
            episodeCount: 3,
            lastRefreshed: CONTRACT_DATE,
            createdAt: CONTRACT_DATE,
        },
    });
    await prisma.podcast.create({
        data: {
            id: PHASE5.podcastWithoutLocalCover,
            feedUrl: "https://feeds.example.org/field-notes.xml",
            title: "Field Notes",
            author: null,
            description: null,
            imageUrl: "https://img.example.org/field-notes.jpg",
            episodeCount: 0,
            lastRefreshed: CONTRACT_DATE,
            createdAt: CONTRACT_DATE,
        },
    });

    await prisma.podcastEpisode.createMany({
        data: [
            {
                id: PHASE5.episode,
                podcastId: PHASE5.podcast,
                guid: "quiet-hours-3",
                title: "What the Night Shift Knows",
                description: "<p>A nurse, a baker and a lighthouse keeper.</p>",
                audioUrl: "https://media.example.org/quiet-hours/3.mp3",
                duration: 1800,
                publishedAt: new Date("2025-12-20T06:00:00.000Z"),
                episodeNumber: 3,
                season: 1,
                imageUrl: "https://img.example.org/quiet-hours-3.jpg",
                localCoverPath: episodeCover,
                fileSize: audio.length,
                mimeType: "audio/mpeg",
            },
            {
                id: "contract-episode-2",
                podcastId: PHASE5.podcast,
                guid: "quiet-hours-2",
                title: "The Last Train",
                description: null,
                audioUrl: "https://media.example.org/quiet-hours/2.mp3",
                duration: 2460,
                publishedAt: new Date("2025-12-13T06:00:00.000Z"),
                episodeNumber: 2,
                season: 1,
                mimeType: "audio/mpeg",
            },
            {
                // An old feed entry: no number, no season, no length.
                id: "contract-episode-3",
                podcastId: PHASE5.podcast,
                guid: "quiet-hours-1",
                title: "Trailer",
                description: "What this show is about.",
                audioUrl: "https://media.example.org/quiet-hours/1.mp3",
                duration: 0,
                publishedAt: new Date("2025-12-06T06:00:00.000Z"),
                mimeType: "audio/mpeg",
            },
        ],
    });

    await prisma.podcastSubscription.createMany({
        data: [
            { userId: IDS.user, podcastId: PHASE5.podcast, subscribedAt: new Date("2025-12-22T12:00:00.000Z") },
            { userId: IDS.user, podcastId: PHASE5.podcastWithoutLocalCover, subscribedAt: new Date("2025-12-21T12:00:00.000Z") },
        ],
    });
    await prisma.podcastProgress.create({
        data: { userId: IDS.user, episodeId: PHASE5.episode, currentTime: 600, duration: 1800, lastPlayedAt: CONTRACT_DATE },
    });
    // The record the server keeps of an episode it fetched; without it the file would count as half-written.
    await prisma.podcastDownload.create({
        data: { userId: IDS.user, episodeId: PHASE5.episode, localPath: audioPath, fileSizeMb: audio.length / (1024 * 1024) },
    });
}

export async function wipePodcasts() {
    await prisma.podcast.deleteMany({ where: { feedUrl: { startsWith: "https://feeds.example.org/" } } });
}

export interface FakeAudiobookshelf {
    url: string;
    /** Every place written to it, in order. */
    progress: { id: string; body: Record<string, unknown> }[];
    close(): Promise<void>;
}

/**
 * The few answers of an Audiobookshelf server that the audiobook routes ask for, on this machine: a
 * book with its two audio files, those files (with `Range`), and a place to write progress. Every request
 * must carry the API key, as with the real one.
 */
export async function startFakeAudiobookshelf(): Promise<FakeAudiobookshelf> {
    const audio = silentMp3();
    const progress: FakeAudiobookshelf["progress"] = [];

    const server = http.createServer((req, res) => {
        const json = (status: number, body: unknown) => {
            res.writeHead(status, { "Content-Type": "application/json" });
            res.end(JSON.stringify(body));
        };
        if (req.headers.authorization !== `Bearer ${PHASE5.absKey}`) return json(401, { error: "Unauthorized" });
        const url = new URL(req.url ?? "/", "http://audiobookshelf.invalid");

        const item = url.pathname.match(/^\/api\/items\/([^/]+)$/);
        if (req.method === "GET" && item && item[1] === PHASE5.book) {
            return json(200, {
                id: PHASE5.book,
                libraryId: "contract-abs-library",
                media: {
                    duration: 7200.5,
                    metadata: { title: "The Long Winter", authorName: "Ingrid Solheim" },
                    tracks: [
                        { index: 1, startOffset: 0, duration: 3600, contentUrl: `/api/items/${PHASE5.book}/file/1` },
                        { index: 2, startOffset: 3600, duration: 3600.5, contentUrl: `/api/items/${PHASE5.book}/file/2` },
                    ],
                },
            });
        }

        if (req.method === "GET" && /^\/api\/items\/[^/]+\/file\/\d+$/.test(url.pathname)) {
            const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range ?? "");
            if (!range) {
                res.writeHead(200, { "Content-Type": "audio/mpeg", "Accept-Ranges": "bytes", "Content-Length": audio.length });
                return res.end(audio);
            }
            const start = Number(range[1]);
            const end = range[2] ? Math.min(Number(range[2]), audio.length - 1) : audio.length - 1;
            if (start >= audio.length) {
                res.writeHead(416, { "Content-Range": `bytes */${audio.length}` });
                return res.end();
            }
            res.writeHead(206, {
                "Content-Type": "audio/mpeg",
                "Accept-Ranges": "bytes",
                "Content-Range": `bytes ${start}-${end}/${audio.length}`,
                "Content-Length": end - start + 1,
            });
            return res.end(audio.subarray(start, end + 1));
        }

        const place = url.pathname.match(/^\/api\/me\/progress\/([^/]+)$/);
        if (req.method === "PATCH" && place) {
            const chunks: Buffer[] = [];
            req.on("data", (chunk: Buffer) => chunks.push(chunk));
            req.on("end", () => {
                progress.push({ id: place[1], body: JSON.parse(Buffer.concat(chunks).toString("utf8")) });
                json(200, {});
            });
            return;
        }

        json(404, { error: "Not found" });
    });

    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const { port } = server.address() as AddressInfo;
    return {
        url: `http://127.0.0.1:${port}`,
        progress,
        close: () =>
            new Promise<void>((resolve) => {
                server.closeAllConnections();
                server.close(() => resolve());
            }),
    };
}

/**
 * The contract's examples are of a server with no Lidarr and no Audiobookshelf. Another test file may have
 * left either switched on in this database; this switches both off and returns what puts them back.
 */
export async function withoutIntegrations(): Promise<() => Promise<void>> {
    const before = await prisma.systemSettings.findUnique({
        where: { id: "default" },
        select: { lidarrEnabled: true, audiobookshelfEnabled: true },
    });
    const set = async (data: { lidarrEnabled: boolean; audiobookshelfEnabled: boolean }) => {
        await prisma.systemSettings.updateMany({ where: { id: "default" }, data });
        invalidateSystemSettingsCache();
        audiobookshelfService.reinitialize();
    };
    await set({ lidarrEnabled: false, audiobookshelfEnabled: false });
    return async () => {
        if (before) await set(before);
    };
}

const AUDIOBOOKSHELF_FIELDS = { audiobookshelfEnabled: true, audiobookshelfUrl: true, audiobookshelfApiKey: true } as const;

/**
 * Points Kima at an Audiobookshelf the way the settings page does, and returns what puts the settings
 * back as they were, so that whatever runs afterwards finds audiobooks as it would have.
 */
export async function useAudiobookshelf(url: string): Promise<() => Promise<void>> {
    const before = await prisma.systemSettings.findUnique({ where: { id: "default" }, select: AUDIOBOOKSHELF_FIELDS });
    const data = { audiobookshelfEnabled: true, audiobookshelfUrl: url, audiobookshelfApiKey: encryptField(PHASE5.absKey) };
    await prisma.systemSettings.upsert({ where: { id: "default" }, create: { id: "default", ...data }, update: data });
    const reload = () => {
        invalidateSystemSettingsCache();
        audiobookshelfService.reinitialize();
    };
    reload();

    return async () => {
        if (before) await prisma.systemSettings.update({ where: { id: "default" }, data: before });
        else await prisma.systemSettings.deleteMany({ where: { id: "default" } });
        reload();
    };
}

/**
 * Two books of one series, as the copy Kima keeps of an Audiobookshelf library. The first has two audio
 * files, three chapters, a picture the server holds, and a listener half an hour into it; the second is a
 * book Kima has only seen in the list: no files counted, no chapters, no picture.
 */
export async function seedAudiobooks(musicRoot: string) {
    await wipeAudiobooks();

    const cover = path.join(musicRoot, "cover-cache", "audiobooks", `${PHASE5.book}.jpg`);
    fs.mkdirSync(path.dirname(cover), { recursive: true });
    fs.writeFileSync(cover, TINY_JPEG);

    await prisma.audiobook.create({
        data: {
            id: PHASE5.book,
            title: "The Long Winter",
            sortName: "long winter",
            author: "Ingrid Solheim",
            narrator: "Tomas Berg",
            description: "A village waits for the thaw.",
            series: PHASE5.series,
            seriesSequence: "1",
            duration: 7200.5,
            numTracks: 2,
            genres: ["Fiction"],
            localCoverPath: cover,
            coverUrl: `items/${PHASE5.book}/cover`,
            audioUrl: PHASE5.book,
            libraryId: "contract-abs-library",
            // Read from Audiobookshelf a moment ago: the detail is answered from this copy.
            lastSyncedAt: new Date(),
            tracksJson: [
                { index: 1, startOffset: 0, duration: 3600 },
                { index: 2, startOffset: 3600, duration: 3600.5 },
            ],
            sectionsJson: [
                { index: 1, title: "The First Snow", start: 0 },
                { index: 2, title: "The Frozen Road", start: 1800 },
                { index: 3, title: "Thaw", start: 3600 },
            ],
        },
    });
    await prisma.audiobook.create({
        data: {
            id: PHASE5.secondBook,
            title: "A Short Summer",
            sortName: "short summer",
            author: null,
            series: PHASE5.series,
            seriesSequence: "2",
            duration: 5400,
            genres: [],
            audioUrl: PHASE5.secondBook,
            libraryId: "contract-abs-library",
            lastSyncedAt: new Date(),
            sectionsJson: [],
        },
    });
    await prisma.audiobookProgress.create({
        data: {
            userId: IDS.user,
            audiobookshelfId: PHASE5.book,
            title: "The Long Winter",
            author: "Ingrid Solheim",
            coverUrl: `items/${PHASE5.book}/cover`,
            currentTime: 1830,
            duration: 7200.5,
            lastPlayedAt: CONTRACT_DATE,
        },
    });
}

export async function wipeAudiobooks() {
    await prisma.audiobook.deleteMany({ where: { id: { startsWith: "contract-book-" } } });
    await prisma.audiobookProgress.deleteMany({ where: { audiobookshelfId: { startsWith: "contract-book-" } } });
}

/** Three notifications, newest first: a finished download, a playlist that is ready and was read, a bare error. */
export async function seedNotifications() {
    await prisma.notification.deleteMany({ where: { userId: IDS.user } });
    await prisma.notification.createMany({
        data: [
            {
                id: "contract-notification-1",
                userId: IDS.user,
                type: "download_complete",
                title: "Download Complete",
                message: "Aurora Fields - First Light has been downloaded and added to your library",
                metadata: { albumId: IDS.album, artistId: IDS.artist },
                createdAt: new Date("2026-01-01T12:00:03.000Z"),
            },
            {
                id: "contract-notification-2",
                userId: IDS.user,
                type: "playlist_ready",
                title: "Playlist Ready",
                message: "Morning is ready",
                metadata: { playlistId: IDS.playlist },
                read: true,
                createdAt: new Date("2026-01-01T12:00:02.000Z"),
            },
            {
                id: "contract-notification-3",
                userId: IDS.user,
                type: "error",
                title: "Could not save the queue",
                createdAt: new Date("2026-01-01T12:00:01.000Z"),
            },
        ],
    });
}

/**
 * This week's Discover Weekly with one entry of each kind: an album that arrived and is in the library
 * (and that the listener asked to keep), one that was chosen but has not arrived, and one the server
 * could not get.
 */
export async function seedDiscoverWeekly() {
    const weekStart = startOfWeek(new Date(), { weekStartsOn: 1 });
    await prisma.discoveryBatch.create({
        data: { userId: IDS.user, weekStart, targetSongCount: 10, status: "completed", totalAlbums: 3, completedAlbums: 1, failedAlbums: 1, finalSongCount: 1 },
    });
    await prisma.discoveryAlbum.create({
        data: {
            id: "contract-discovery-1",
            userId: IDS.user,
            rgMbid: "22222222-2222-4222-8222-222222222221",
            artistName: "Aurora Fields",
            albumTitle: "First Light",
            weekStartDate: weekStart,
            downloadedAt: new Date(weekStart.getTime() + 60_000),
            status: "LIKED",
            likedAt: CONTRACT_DATE,
            similarity: 0.82,
            tier: "high",
            tracks: { create: [{ trackId: "contract-track-2", fileName: "02 - Fields.flac", filePath: "Aurora Fields/First Light/02 - Fields.flac" }] },
        },
    });
    await prisma.discoveryAlbum.create({
        data: {
            id: "contract-discovery-2",
            userId: IDS.user,
            rgMbid: "33333333-3333-4333-8333-333333333331",
            artistName: "Harbour Lights",
            albumTitle: "Salt and Wire",
            weekStartDate: weekStart,
            downloadedAt: new Date(weekStart.getTime() + 120_000),
            status: "ACTIVE",
            similarity: 0.71,
            tier: "medium",
        },
    });
    await prisma.unavailableAlbum.create({
        data: {
            id: "contract-unavailable-1",
            userId: IDS.user,
            artistName: "Northern Static",
            albumTitle: "Pale Signal",
            albumMbid: "33333333-3333-4333-8333-333333333332",
            similarity: 0.64,
            tier: "explore",
            weekStartDate: weekStart,
            previewUrl: "https://cdn.example.org/previews/pale-signal.mp3",
        },
    });
}

/** Ids as the server makes them: the journey route takes no others. */
export const soundTrack = (n: number) => `ccontractsound${String(n).padStart(10, "0")}`;
const SOUND_ARTIST = "ccontractsoundartist00000";
const SOUND_ALBUM = "ccontractsoundalbum000000";
export const HEARD_TRACKS = 8;
/** A track the analyser has not heard yet. */
export const UNHEARD_TRACK = soundTrack(HEARD_TRACKS + 1);

/**
 * The sound of the n-th heard track: a quarter turn from the first to the last, in equal steps. A number
 * between two tracks is a sound between theirs.
 */
export function soundVector(n: number): string {
    const angle = ((n - 1) / (HEARD_TRACKS - 1)) * (Math.PI / 2);
    const vector = Array(512).fill(0);
    vector[0] = Math.cos(angle);
    vector[1] = Math.sin(angle);
    return `[${vector.join(",")}]`;
}

/**
 * Eight tracks the analyser has heard, whose sounds lie in a row from the first to the eighth, and a
 * ninth it has not heard. Then the similarity step, as the server runs it after an analysis.
 */
export async function seedSoundLibrary() {
    await prisma.artist.create({
        data: {
            id: SOUND_ARTIST,
            mbid: "11111111-1111-4111-8111-111111111114",
            name: "Meridian",
            identityKey: "contract:meridian",
            sortName: "meridian",
            normalizedName: "meridian",
            genres: ["ambient"],
            lastSynced: CONTRACT_DATE,
            libraryAlbumCount: 1,
            totalTrackCount: HEARD_TRACKS + 1,
        },
    });
    await prisma.album.create({
        data: {
            id: SOUND_ALBUM,
            rgMbid: "22222222-2222-4222-8222-222222222225",
            artistId: SOUND_ARTIST,
            title: "From Dusk to Dawn",
            identityKey: "from dusk to dawn",
            sortName: "from dusk to dawn",
            year: 2021,
            originalYear: 2021,
            primaryType: "Album",
            lastSynced: CONTRACT_DATE,
        },
    });
    const numbers = Array.from({ length: HEARD_TRACKS + 1 }, (_, index) => index + 1);
    await prisma.track.createMany({
        data: numbers.map((number) => ({
            id: soundTrack(number),
            albumId: SOUND_ALBUM,
            title: `Hour ${number}`,
            trackNo: number,
            discNumber: 1,
            duration: 240 + number,
            filePath: `Meridian/From Dusk to Dawn/${String(number).padStart(2, "0")} - Hour ${number}.flac`,
            mime: "FLAC",
            fileSize: 3_000_000 + number,
            fileModified: CONTRACT_DATE,
            updatedAt: CONTRACT_DATE,
        })),
    });
    for (const number of numbers.slice(0, HEARD_TRACKS)) await seedEmbedding(soundTrack(number), soundVector(number));
    await buildMatching();
}

/** The similarity step keeps one row for the whole library; the tracks go with the library. */
export async function wipeSoundLibrary() {
    await prisma.matchingState.deleteMany({});
}
