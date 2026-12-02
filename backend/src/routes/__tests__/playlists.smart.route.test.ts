/**
 * Smart playlists through the real routes and a real database: rule
 * evaluation, library eligibility, owner-scoped play history, read-only item
 * edits, ownership, conversion and duplication.
 */

jest.mock("../../middleware/auth", () => ({
    requireMusicPermission: () => (_req: any, _res: any, next: any) => next(),
    requireAuthOrToken: (req: any, res: any, next: any) => {
        const id = req.headers["x-test-user"];
        if (!id) return res.status(401).json({ error: "Unauthorized" });
        req.user = { id, username: `u-${id}`, role: "user" };
        next();
    },
    requireAuth: (_req: any, _res: any, next: any) => next(),
    requireAdmin: (_req: any, _res: any, next: any) => next(),
}));

import express from "express";
import request from "supertest";
import { prisma } from "../../utils/db";
import playlistRoutes from "../playlists";
import { resetManualRefreshSlots, refreshSmartPlaylist } from "../../services/smartPlaylists";

const TAG = "zz-smart-playlists";
const app = express();
app.use(express.json());
app.use("/playlists", playlistRoutes);

let userA: string;
let userB: string;
const T: Record<string, string> = {};
let albumNew: string;

const DAY = 24 * 60 * 60 * 1000;
const as = (user: string) => ({
    get: (url: string) => request(app).get(url).set("x-test-user", user),
    post: (url: string, body?: unknown) => request(app).post(url).set("x-test-user", user).send(body as object),
    put: (url: string, body?: unknown) => request(app).put(url).set("x-test-user", user).send(body as object),
    patch: (url: string, body?: unknown) => request(app).patch(url).set("x-test-user", user).send(body as object),
    del: (url: string, body?: unknown) => request(app).delete(url).set("x-test-user", user).send(body as object),
});
const rules = (conditions: unknown[], extra: Record<string, unknown> = {}) => ({
    version: 1, match: "all", sort: "title", limit: 100, conditions, ...extra,
});
const previewIds = async (user: string, r: unknown) => {
    const res = await as(user).post("/playlists/smart/preview", { rules: r }).expect(200);
    return (res.body.sample as Array<{ id: string }>).map((t) => t.id);
};
const ids = (...names: string[]) => names.map((n) => T[n]);

beforeAll(async () => {
    userA = (await prisma.user.create({ data: { username: `${TAG}-a`, passwordHash: "x" } })).id;
    userB = (await prisma.user.create({ data: { username: `${TAG}-b`, passwordHash: "x" } })).id;
    const artist = await prisma.artist.create({
        data: { name: "Neon Artist", normalizedName: `${TAG}-artist`, identityKey: `${TAG}-artist`, genres: ["Synthwave", "Electronic"] },
    });
    const jazzArtist = await prisma.artist.create({
        data: { name: "Jazz Artist", normalizedName: `${TAG}-jazz`, identityKey: `${TAG}-jazz` },
    });
    albumNew = (await prisma.album.create({
        data: { rgMbid: `${TAG}-new`, identityKey: `${TAG}-new`, artistId: artist.id, title: "New", primaryType: "Album", location: "LIBRARY", year: 2020 },
    })).id;
    const albumOld = (await prisma.album.create({
        data: {
            rgMbid: `${TAG}-old`, identityKey: `${TAG}-old`, artistId: jazzArtist.id, title: "Old", primaryType: "Album", location: "LIBRARY",
            year: 2010, displayYear: 1985, genres: ["Cool Jazz"], lastSynced: new Date(Date.now() - 400 * DAY),
        },
    })).id;
    const albumDiscover = (await prisma.album.create({
        data: { rgMbid: `${TAG}-disc`, identityKey: `${TAG}-disc`, artistId: artist.id, title: "Suggested", primaryType: "Album", location: "DISCOVER" },
    })).id;
    let n = 0;
    const track = async (name: string, albumId: string, data: Record<string, unknown> = {}) => {
        n += 1;
        T[name] = (await prisma.track.create({
            data: {
                albumId, title: name, trackNo: n, duration: 200, filePath: `/${TAG}/${name}.flac`,
                fileModified: new Date(), fileSize: 1, ...data,
            },
        })).id;
    };
    await track("alpha", albumNew, { bpm: 120, energy: 0.9, key: "Gb", keyScale: "minor", moodParty: 0.8 });
    await track("bravo", albumNew, { bpm: 90, energy: 0.3, key: "C", keyScale: "major", duration: 400 });
    await track("charlie-missing", albumNew, { bpm: 120, missingSince: new Date() });
    await track("delta-corrupt", albumNew, { bpm: 120, corrupt: true });
    await track("echo-discover", albumDiscover, { bpm: 120 });
    await track("foxtrot-jazz", albumOld, { bpm: 140, energy: 0.5 });

    // A: alpha three times recently, bravo once long ago. B: foxtrot five times.
    const play = (userId: string, trackId: string, ago: number) =>
        prisma.play.create({ data: { userId, trackId, playedAt: new Date(Date.now() - ago), heard: true } });
    await play(userA, T.alpha, 1 * DAY);
    await play(userA, T.alpha, 2 * DAY);
    await play(userA, T.alpha, 3 * DAY);
    await play(userA, T.bravo, 100 * DAY);
    for (let i = 0; i < 5; i++) await play(userB, T["foxtrot-jazz"], (i + 1) * DAY);
    // Plays of ineligible tracks never surface either.
    await play(userA, T["charlie-missing"], DAY);
    await prisma.likedTrack.create({ data: { userId: userA, trackId: T.bravo } });
    await prisma.likedTrack.create({ data: { userId: userB, trackId: T.alpha } });
});

afterAll(async () => {
    await prisma.playlist.deleteMany({ where: { userId: { in: [userA, userB] } } });
    await prisma.user.deleteMany({ where: { id: { in: [userA, userB] } } });
    await prisma.artist.deleteMany({ where: { normalizedName: { startsWith: TAG } } });
});

beforeEach(() => resetManualRefreshSlots());

describe("rule evaluation (preview)", () => {
    it("only returns playable library tracks: missing, corrupt and DISCOVER are excluded", async () => {
        const res = await as(userA).post("/playlists/smart/preview", { rules: rules([{ kind: "bpm", min: 100 }]) }).expect(200);
        expect(res.body.sample.map((t: { id: string }) => t.id)).toEqual(ids("alpha", "foxtrot-jazz"));
        expect(res.body).toMatchObject({ count: 2, matched: 2 });
        expect(res.body.sample[0]).toEqual({
            id: T.alpha, title: "alpha", duration: 200,
            artist: { id: expect.any(String), name: "Neon Artist" },
            album: { id: albumNew, title: "New", coverArt: null },
        });
    });

    it("matches genres from artist and album lists, case-insensitively, and negates them", async () => {
        expect(await previewIds(userA, rules([{ kind: "genre", op: "contains", value: "synth" }]))).toEqual(ids("alpha", "bravo"));
        expect(await previewIds(userA, rules([{ kind: "genre", op: "contains", value: "JAZZ" }]))).toEqual(ids("foxtrot-jazz"));
        expect(await previewIds(userA, rules([{ kind: "genre", op: "not-contains", value: "synth" }]))).toEqual(ids("foxtrot-jazz"));
        expect(await previewIds(userA, rules([{ kind: "genre", op: "contains", value: "%" }]))).toEqual([]);
    });

    it("composes all/any", async () => {
        const conds = [{ kind: "bpm", min: 100 }, { kind: "energy", max: 0.6 }];
        expect(await previewIds(userA, rules(conds))).toEqual(ids("foxtrot-jazz"));
        expect(await previewIds(userA, rules(conds, { match: "any" }))).toEqual(ids("alpha", "bravo", "foxtrot-jazz"));
    });

    it("filters by key (either spelling), mood, duration, effective year and library age", async () => {
        expect(await previewIds(userA, rules([{ kind: "key", key: "F#", scale: "minor" }]))).toEqual(ids("alpha"));
        expect(await previewIds(userA, rules([{ kind: "mood", mood: "party", min: 0.5 }]))).toEqual(ids("alpha"));
        expect(await previewIds(userA, rules([{ kind: "duration", minSeconds: 300 }]))).toEqual(ids("bravo"));
        expect(await previewIds(userA, rules([{ kind: "year", max: 1990 }]))).toEqual(ids("foxtrot-jazz"));
        expect(await previewIds(userA, rules([{ kind: "addedWithinDays", days: 30 }]))).toEqual(ids("alpha", "bravo"));
    });

    it("scopes likes and play history to the playlist owner", async () => {
        expect(await previewIds(userA, rules([{ kind: "liked", value: true }]))).toEqual(ids("bravo"));
        expect(await previewIds(userB, rules([{ kind: "liked", value: true }]))).toEqual(ids("alpha"));
        expect(await previewIds(userA, rules([{ kind: "playCount", min: 1 }]))).toEqual(ids("alpha", "bravo"));
        expect(await previewIds(userB, rules([{ kind: "playCount", min: 1 }]))).toEqual(ids("foxtrot-jazz"));
        expect(await previewIds(userA, rules([{ kind: "lastPlayed", op: "never" }]))).toEqual(ids("foxtrot-jazz"));
        expect(await previewIds(userA, rules([{ kind: "lastPlayed", op: "within-days", days: 30 }]))).toEqual(ids("alpha"));
        expect(await previewIds(userA, rules([{ kind: "lastPlayed", op: "not-within-days", days: 30 }]))).toEqual(ids("bravo", "foxtrot-jazz"));
    });

    it("applies sort and limit, reporting the uncapped match count", async () => {
        const all = [{ kind: "duration", minSeconds: 1 }];
        expect(await previewIds(userA, rules(all, { sort: "most-played" }))).toEqual(ids("alpha", "bravo", "foxtrot-jazz"));
        expect(await previewIds(userA, rules(all, { sort: "least-played" }))).toEqual(ids("foxtrot-jazz", "bravo", "alpha"));
        expect(await previewIds(userA, rules(all, { sort: "bpm-desc" }))).toEqual(ids("foxtrot-jazz", "alpha", "bravo"));
        expect(await previewIds(userA, rules(all, { sort: "bpm-asc" }))).toEqual(ids("bravo", "alpha", "foxtrot-jazz"));
        expect(await previewIds(userA, rules(all, { sort: "energy-desc" }))).toEqual(ids("alpha", "foxtrot-jazz", "bravo"));
        const capped = await as(userA).post("/playlists/smart/preview", { rules: rules(all, { limit: 1, sort: "most-played" }) }).expect(200);
        expect(capped.body).toMatchObject({ count: 1, matched: 3 });
        expect(capped.body.sample.map((t: { id: string }) => t.id)).toEqual(ids("alpha"));
        const random = await previewIds(userA, rules(all, { sort: "random" }));
        expect([...random].sort()).toEqual(ids("alpha", "bravo", "foxtrot-jazz").sort());
    });

    it("rejects invalid rules with 400 and an error code", async () => {
        const res = await as(userA).post("/playlists/smart/preview", { rules: rules([{ kind: "energy", min: 2 }]) }).expect(400);
        expect(res.body.code).toBe("INVALID_SMART_RULES");
        await request(app).post("/playlists/smart/preview").send({ rules: rules([{ kind: "liked", value: true }]) }).expect(401);
    });
});

describe("smart playlist lifecycle", () => {
    let playlistId: string;

    it("creates a smart playlist and fills it synchronously", async () => {
        const res = await as(userA).post("/playlists/smart", {
            name: "  Played lately  ", rules: rules([{ kind: "playCount", min: 1 }], { sort: "most-played" }),
        }).expect(201);
        playlistId = res.body.id;
        expect(res.body).toMatchObject({ name: "Played lately", isPublic: false, isSmart: true, trackCount: 2, userId: userA });
        expect(res.body.smartRefreshedAt).toEqual(expect.any(String));
        const items = await prisma.playlistItem.findMany({ where: { playlistId }, orderBy: { rank: "asc" } });
        expect(items.map((i) => i.trackId)).toEqual(ids("alpha", "bravo"));
        expect(items.map((i) => i.sort)).toEqual([0, 1]);
    });

    it("rejects creation with invalid rules or name", async () => {
        const bad = await as(userA).post("/playlists/smart", { name: "x", rules: { version: 1, match: "all", conditions: [] } }).expect(400);
        expect(bad.body.code).toBe("INVALID_SMART_RULES");
        await as(userA).post("/playlists/smart", { name: "", rules: rules([{ kind: "liked", value: true }]) }).expect(400);
    });

    it("shows isSmart and rules to the owner; others only see isSmart once it is public", async () => {
        const own = await as(userA).get(`/playlists/${playlistId}`).expect(200);
        expect(own.body).toMatchObject({ isSmart: true, isOwner: true, trackCount: 2 });
        expect(own.body.smartRules).toMatchObject({ version: 1, sort: "most-played" });
        expect(own.body.smartRefreshedAt).toEqual(expect.any(String));

        await as(userB).get(`/playlists/${playlistId}`).expect(403);
        await prisma.playlist.update({ where: { id: playlistId }, data: { isPublic: true } });
        const shared = await as(userB).get(`/playlists/${playlistId}`).expect(200);
        expect(shared.body.isSmart).toBe(true);
        expect(shared.body).not.toHaveProperty("smartRules");
        // The owner's play history decides the content, never the reader's.
        expect(shared.body.items.map((i: { trackId: string }) => i.trackId)).toEqual(ids("alpha", "bravo"));
    });

    it("keeps the legacy list shape and flags smart playlists in the studio list", async () => {
        const legacy = await as(userA).get("/playlists").expect(200);
        const row = legacy.body.find((p: { id: string }) => p.id === playlistId);
        expect(row).toBeDefined();
        expect(row).not.toHaveProperty("smartRules");
        expect(row).not.toHaveProperty("smartRefreshedAt");
        expect(row).not.toHaveProperty("isSmart");

        const studio = await as(userA).get("/playlists/studio?owner=mine").expect(200);
        const card = studio.body.items.find((p: { id: string }) => p.id === playlistId);
        expect(card).toMatchObject({ isSmart: true });
        expect(card).not.toHaveProperty("smartRules");
    });

    it("hides smart playlists from add-to-playlist pickers on request", async () => {
        const picker = await as(userA).get("/playlists?excludeSmart=true").expect(200);
        expect(picker.body.some((p: { id: string }) => p.id === playlistId)).toBe(false);
        const all = await as(userA).get("/playlists?excludeSmart=false").expect(200);
        expect(all.body.some((p: { id: string }) => p.id === playlistId)).toBe(true);
        await as(userA).get("/playlists?excludeSmart=yes").expect(400);
    });

    it("refuses manual item edits with 409 SMART_PLAYLIST_READ_ONLY", async () => {
        const item = await prisma.playlistItem.findFirstOrThrow({ where: { playlistId }, orderBy: { rank: "asc" } });
        const responses = await Promise.all([
            as(userA).post(`/playlists/${playlistId}/items`, { trackId: T["foxtrot-jazz"] }),
            as(userA).post(`/playlists/${playlistId}/items/batch`, { trackIds: [T["foxtrot-jazz"]] }),
            as(userA).del(`/playlists/${playlistId}/items`, { trackIds: [T.alpha] }),
            as(userA).del(`/playlists/${playlistId}/items/${T.alpha}`),
            as(userA).patch(`/playlists/${playlistId}/items/${item.id}/move`, { afterItemId: null }),
        ]);
        for (const res of responses) {
            expect(res.status).toBe(409);
            expect(res.body.code).toBe("SMART_PLAYLIST_READ_ONLY");
        }
        expect(await prisma.playlistItem.count({ where: { playlistId } })).toBe(2);
    });

    it("guards rule edits, refresh and conversion by ownership", async () => {
        const body = { rules: rules([{ kind: "liked", value: true }]) };
        await as(userB).put(`/playlists/${playlistId}/smart`, body).expect(403);
        await as(userB).post(`/playlists/${playlistId}/smart/refresh`).expect(403);
        await as(userB).del(`/playlists/${playlistId}/smart`).expect(403);
        await as(userA).put(`/playlists/missing-playlist/smart`, body).expect(404);
        await as(userA).post(`/playlists/missing-playlist/smart/refresh`).expect(404);
        expect((await prisma.playlist.findUniqueOrThrow({ where: { id: playlistId } })).smartRules).not.toBeNull();
    });

    it("edits rules and rebuilds the items", async () => {
        const res = await as(userA).put(`/playlists/${playlistId}/smart`, {
            rules: rules([{ kind: "lastPlayed", op: "never" }]),
        }).expect(200);
        expect(res.body).toMatchObject({ isSmart: true, trackCount: 1 });
        const items = await prisma.playlistItem.findMany({ where: { playlistId } });
        expect(items.map((i) => i.trackId)).toEqual(ids("foxtrot-jazz"));
        await as(userA).put(`/playlists/${playlistId}/smart`, { rules: { version: 1 } }).expect(400);
    });

    it("refreshes on demand, follows library changes, and rate-limits repeats", async () => {
        // The jazz track goes missing from disk: the next refresh drops it.
        await prisma.track.update({ where: { id: T["foxtrot-jazz"] }, data: { missingSince: new Date() } });
        try {
            const first = await as(userA).post(`/playlists/${playlistId}/smart/refresh`).expect(200);
            expect(first.body).toMatchObject({ trackCount: 0, smartRefreshedAt: expect.any(String) });
            const again = await as(userA).post(`/playlists/${playlistId}/smart/refresh`).expect(429);
            expect(again.body.code).toBe("SMART_REFRESH_RATE_LIMITED");
            expect(Number(again.headers["retry-after"])).toBeGreaterThan(0);
        } finally {
            await prisma.track.update({ where: { id: T["foxtrot-jazz"] }, data: { missingSince: null } });
        }
        await refreshSmartPlaylist(playlistId);
        expect(await prisma.playlistItem.count({ where: { playlistId } })).toBe(1);
    });

    it("duplicates into a regular private copy", async () => {
        const res = await as(userA).post(`/playlists/${playlistId}/duplicate`, {}).expect(201);
        const copy = await as(userA).get(`/playlists/${res.body.id}`).expect(200);
        expect(copy.body).toMatchObject({ isSmart: false, isPublic: false, trackCount: 1, smartRefreshedAt: null });
        expect(copy.body).not.toHaveProperty("smartRules");
    });

    it("converts to a regular playlist, keeping its tracks and allowing edits", async () => {
        await as(userA).del(`/playlists/${playlistId}/smart`).expect(200, { id: playlistId, isSmart: false });
        const detail = await as(userA).get(`/playlists/${playlistId}`).expect(200);
        expect(detail.body).toMatchObject({ isSmart: false, trackCount: 1, smartRefreshedAt: null });
        await as(userA).post(`/playlists/${playlistId}/items`, { trackId: T.alpha }).expect(200);
        await as(userA).post(`/playlists/${playlistId}/smart/refresh`).expect(409);
        await as(userA).put(`/playlists/${playlistId}/smart`, { rules: rules([{ kind: "liked", value: true }]) }).expect(409);
        // A regular playlist is never rebuilt by the background refresh.
        expect(await refreshSmartPlaylist(playlistId)).toBeNull();
        expect(await prisma.playlistItem.count({ where: { playlistId } })).toBe(2);
    });
});
