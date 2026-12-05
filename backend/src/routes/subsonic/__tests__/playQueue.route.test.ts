/**
 * savePlayQueue / savePlayQueueByIndex keep the current song when some ids are
 * unknown (dropped from the stored queue), and getPlayQueue hands out album ids
 * as coverArt. Prisma is mocked.
 */
jest.mock("../../../utils/db", () => {
    const { Prisma } = jest.requireActual("@prisma/client");
    return {
        prisma: {
            track: { findMany: jest.fn() },
            playbackState: { upsert: jest.fn(), findUnique: jest.fn() },
        },
        Prisma,
    };
});

import express from "express";
import request from "supertest";
import { queueRouter } from "../queue";
import { prisma } from "../../../utils/db";

function makeApp() {
    const app = express();
    app.use((req: any, _res, next) => {
        req.user = { id: "u1", username: "tester", role: "user" };
        next();
    });
    app.use("/rest", queueRouter);
    return app;
}

function knownTracks(ids: string[]) {
    return ids.map((id) => ({
        id,
        title: `T ${id}`,
        duration: 100,
        album: { id: `al-${id}`, title: "A", coverUrl: "native:albums/x.jpg", artist: { id: "ar", name: "Ar", displayName: null } },
    }));
}

describe("play queue", () => {
    const app = makeApp();
    beforeEach(() => {
        (prisma.track.findMany as jest.Mock).mockImplementation(async () => knownTracks(["a", "b", "c"]));
        (prisma.playbackState.upsert as jest.Mock).mockResolvedValue({});
    });

    it("savePlayQueue stores the index of `current` in the queue it keeps", async () => {
        await request(app).get("/rest/savePlayQueue.view?id=gone&id=a&id=b&id=c&current=b");
        const call = (prisma.playbackState.upsert as jest.Mock).mock.calls[0][0];
        expect(call.update.queue.map((i: any) => i.id)).toEqual(["a", "b", "c"]);
        expect(call.update.currentIndex).toBe(1);
        expect(call.update.trackId).toBe("b");
    });

    it("savePlayQueueByIndex maps the index past dropped ids", async () => {
        await request(app).get("/rest/savePlayQueueByIndex.view?id=gone&id=a&id=gone2&id=b&id=c&currentIndex=3");
        const call = (prisma.playbackState.upsert as jest.Mock).mock.calls[0][0];
        expect(call.update.currentIndex).toBe(1);
        expect(call.update.trackId).toBe("b");
    });

    it("getPlayQueue uses the album id as coverArt, never a stored cover URL", async () => {
        (prisma.playbackState.findUnique as jest.Mock).mockResolvedValue({
            queue: [{ id: "a", title: "T", album: { id: "al-a", title: "A", coverArt: "native:albums/x.jpg" } }],
            currentIndex: 0,
            position: 0,
            updatedAt: new Date(),
        });
        const res = await request(app).get("/rest/getPlayQueue.view?f=json");
        expect(res.body["subsonic-response"].playQueue.entry[0].coverArt).toBe("al-a");
    });
});
