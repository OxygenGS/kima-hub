/**
 * Subsonic updatePlaylist adds and removes songs on a real playlist. The
 * rows are read back from the database, since the rank column is the order.
 */

import express from "express";
import request from "supertest";
import { prisma } from "../../../utils/db";
import { addTracks } from "../../../services/playlistService";
import { playlistRouter } from "../playlists";

const PREFIX = "subsonic-update-playlist-test";

async function cleanup() {
    await prisma.user.deleteMany({ where: { username: { startsWith: PREFIX } } });
    await prisma.artist.deleteMany({ where: { name: { startsWith: PREFIX } } });
}

async function fixture(trackCount: number) {
    const tag = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const user = await prisma.user.create({
        data: { username: `${PREFIX}-${tag}`, passwordHash: "x", role: "user" },
    });
    const artist = await prisma.artist.create({
        data: { name: `${PREFIX}-${tag}-artist`, identityKey: `${PREFIX}-${tag}` },
    });
    const album = await prisma.album.create({
        data: {
            artistId: artist.id,
            rgMbid: `${PREFIX}-${tag}-mbid`,
            title: `${PREFIX}-${tag}-album`,
            primaryType: "Album",
        },
    });
    const tracks = [];
    for (let i = 0; i < trackCount; i += 1) {
        tracks.push(
            await prisma.track.create({
                data: {
                    albumId: album.id,
                    title: `${PREFIX}-${tag}-track-${i}`,
                    trackNo: i + 1,
                    duration: 100,
                    filePath: `/tmp/${PREFIX}-${tag}-${i}.flac`,
                    fileModified: new Date(),
                    fileSize: 1000,
                },
            }),
        );
    }
    const playlist = await prisma.playlist.create({
        data: { userId: user.id, name: `${PREFIX}-${tag}-pl` },
    });
    return { user, tracks, playlist };
}

function makeApp(userId: string) {
    const app = express();
    app.use((req, _res, next) => {
        (req as any).user = { id: userId };
        next();
    });
    app.use("/rest", playlistRouter);
    return app;
}

function updateUrl(playlistId: string, params: { remove?: number[]; add?: string[] }) {
    const query = new URLSearchParams({ f: "json", playlistId });
    for (const index of params.remove ?? []) query.append("songIndexToRemove", String(index));
    for (const id of params.add ?? []) query.append("songIdToAdd", id);
    return `/rest/updatePlaylist.view?${query.toString()}`;
}

async function itemsInOrder(playlistId: string) {
    return prisma.playlistItem.findMany({ where: { playlistId }, orderBy: { rank: "asc" } });
}

describe("subsonic updatePlaylist on a real playlist", () => {
    beforeAll(cleanup);
    afterAll(async () => {
        await cleanup();
        await prisma.$disconnect();
    });

    it("removes a song by index and appends new ones in request order", async () => {
        const { user, tracks, playlist } = await fixture(5);
        const [a, b, c, d, e] = tracks;
        await addTracks(playlist.id, [a.id, b.id, c.id]);

        const res = await request(makeApp(user.id)).get(
            updateUrl(playlist.id, { remove: [1], add: [d.id, e.id] }),
        );

        expect(res.status).toBe(200);
        expect(res.body["subsonic-response"].status).toBe("ok");
        const items = await itemsInOrder(playlist.id);
        expect(items.map((item) => item.trackId)).toEqual([a.id, c.id, d.id, e.id]);
        expect(new Set(items.map((item) => item.rank)).size).toBe(items.length);
    });

    it("keeps every song and gives each its own rank when several adds arrive at once", async () => {
        const { user, tracks, playlist } = await fixture(13);
        await addTracks(playlist.id, [tracks[0].id]);
        const batches = [
            tracks.slice(1, 4),
            tracks.slice(4, 7),
            tracks.slice(7, 10),
            tracks.slice(10, 13),
        ];
        const app = makeApp(user.id);

        const responses = await Promise.all(
            batches.map((batch) =>
                request(app).get(updateUrl(playlist.id, { add: batch.map((t) => t.id) })),
            ),
        );

        for (const res of responses) {
            expect(res.status).toBe(200);
            expect(res.body["subsonic-response"].status).toBe("ok");
        }
        const items = await itemsInOrder(playlist.id);
        expect(items.map((item) => item.trackId).sort()).toEqual(
            tracks.map((t) => t.id).sort(),
        );
        expect(new Set(items.map((item) => item.rank)).size).toBe(items.length);
    });

    it("refuses track edits on a smart playlist but still renames it", async () => {
        const { user, tracks, playlist } = await fixture(2);
        await addTracks(playlist.id, [tracks[0].id]);
        await prisma.playlist.update({
            where: { id: playlist.id },
            data: { smartRules: { version: 1, match: "all", conditions: [{ kind: "liked", value: true }] } },
        });
        const app = makeApp(user.id);

        const add = await request(app).get(updateUrl(playlist.id, { add: [tracks[1].id] }));
        expect(add.body["subsonic-response"].status).toBe("failed");
        const create = await request(app).get(
            `/rest/createPlaylist.view?f=json&playlistId=${playlist.id}&songId=${tracks[1].id}`,
        );
        expect(create.body["subsonic-response"].status).toBe("failed");
        expect((await itemsInOrder(playlist.id)).map((item) => item.trackId)).toEqual([tracks[0].id]);

        const rename = await request(app).get(`/rest/updatePlaylist.view?f=json&playlistId=${playlist.id}&name=Renamed`);
        expect(rename.body["subsonic-response"].status).toBe("ok");
        expect((await prisma.playlist.findUniqueOrThrow({ where: { id: playlist.id } })).name).toBe("Renamed");
    });

    it("refuses a song already in the playlist instead of silently dropping it", async () => {
        const { user, tracks, playlist } = await fixture(3);
        const [a, b, c] = tracks;
        await addTracks(playlist.id, [a.id, b.id]);
        const app = makeApp(user.id);

        const dup = await request(app).get(updateUrl(playlist.id, { add: [c.id, a.id] }));
        expect(dup.body["subsonic-response"].status).toBe("failed");
        // Nothing of the request is written, not even the valid add.
        expect((await itemsInOrder(playlist.id)).map((i) => i.trackId)).toEqual([a.id, b.id]);

        // Removing a song and adding it back in the same request is allowed.
        const readd = await request(app).get(updateUrl(playlist.id, { remove: [0], add: [a.id] }));
        expect(readd.body["subsonic-response"].status).toBe("ok");
        expect((await itemsInOrder(playlist.id)).map((i) => i.trackId)).toEqual([b.id, a.id]);
    });

    it("refuses unknown song ids without writing anything", async () => {
        const { user, tracks, playlist } = await fixture(2);
        await addTracks(playlist.id, [tracks[0].id]);
        const app = makeApp(user.id);

        const res = await request(app).get(updateUrl(playlist.id, { add: [tracks[1].id, "no-such-track"] }));
        expect(res.body["subsonic-response"].status).toBe("failed");
        expect(res.body["subsonic-response"].error.code).toBe(70);
        expect((await itemsInOrder(playlist.id)).map((i) => i.trackId)).toEqual([tracks[0].id]);
    });

    it("createPlaylist leaves no empty playlist behind for a bad song id, and refuses repeats", async () => {
        const { user, tracks } = await fixture(2);
        const app = makeApp(user.id);
        const before = await prisma.playlist.count({ where: { userId: user.id } });

        const bad = await request(app).get(`/rest/createPlaylist.view?f=json&name=New&songId=${tracks[0].id}&songId=missing-id`);
        expect(bad.body["subsonic-response"].status).toBe("failed");
        const dup = await request(app).get(`/rest/createPlaylist.view?f=json&name=New&songId=${tracks[0].id}&songId=${tracks[0].id}`);
        expect(dup.body["subsonic-response"].status).toBe("failed");
        expect(await prisma.playlist.count({ where: { userId: user.id } })).toBe(before);

        const ok = await request(app).get(`/rest/createPlaylist.view?f=json&name=New&songId=${tracks[1].id}&songId=${tracks[0].id}`);
        const body = ok.body["subsonic-response"];
        expect(body.status).toBe("ok");
        expect(body.playlist.entry.map((e: any) => e.id)).toEqual([tracks[1].id, tracks[0].id]);
        expect(typeof body.playlist.created).toBe("string");
        expect(typeof body.playlist.changed).toBe("string");
    });
});
