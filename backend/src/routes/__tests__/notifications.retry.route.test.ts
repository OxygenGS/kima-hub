/**
 * Retrying a failed download starts a real download, so it needs the same
 * persisted permission as the original request; and a retry that cannot run
 * must leave the failed entry in history.
 */

jest.mock("../../middleware/auth", () => ({
    requireAuth: (req: any, _res: any, next: any) => {
        req.user = { id: "nrt_user", role: "user" };
        next();
    },
}));

import express from "express";
import request from "supertest";
import notificationRoutes from "../notifications";
import { prisma } from "../../utils/db";
import { closeEngineConnections } from "../../__tests__/helpers/engineConnections";

const USER = "nrt_user";

function makeApp() {
    const app = express();
    app.use(express.json());
    app.use("/notifications", notificationRoutes);
    return app;
}

async function setPermissions(canRequestAlbums: boolean, canDownloadTracks: boolean) {
    await prisma.user.update({ where: { id: USER }, data: { canRequestAlbums, canDownloadTracks } });
}

beforeAll(async () => {
    await prisma.user.deleteMany({ where: { id: USER } });
    await prisma.user.create({ data: { id: USER, username: USER, passwordHash: "x", role: "user", tokenVersion: 0 } });
});

afterEach(async () => {
    await prisma.downloadJob.deleteMany({ where: { userId: USER } });
});

afterAll(async () => {
    await prisma.user.deleteMany({ where: { id: USER } });
    await closeEngineConnections();
});

it("refuses an album retry once album requests are revoked, starting nothing", async () => {
    await setPermissions(false, true);
    const job = await prisma.downloadJob.create({
        data: { userId: USER, subject: "Artist - Album", type: "album", targetMbid: "nrt-mbid", status: "failed" },
    });

    const res = await request(makeApp()).post(`/notifications/downloads/${job.id}/retry`);

    expect(res.status).toBe(403);
    expect(res.body.permission).toBe("canRequestAlbums");
    expect(await prisma.downloadJob.count({ where: { userId: USER } })).toBe(1);
    expect((await prisma.downloadJob.findUnique({ where: { id: job.id } }))?.cleared).toBe(false);
});

it("refuses a pending-track retry once track downloads are revoked", async () => {
    await setPermissions(true, false);
    const job = await prisma.downloadJob.create({
        data: {
            userId: USER, subject: "A - T", type: "track", status: "failed",
            metadata: { downloadType: "pending-track-retry", playlistId: "p", pendingTrackId: "t" },
        },
    });

    const res = await request(makeApp()).post(`/notifications/downloads/${job.id}/retry`);

    expect(res.status).toBe(403);
    expect(res.body.permission).toBe("canDownloadTracks");
});

it("keeps the failed entry when the pending track's playlist is gone", async () => {
    await setPermissions(true, true);
    const job = await prisma.downloadJob.create({
        data: {
            userId: USER, subject: "A - T", type: "track", status: "failed",
            metadata: { downloadType: "pending-track-retry", playlistId: "nrt-missing", pendingTrackId: "t" },
        },
    });

    const res = await request(makeApp()).post(`/notifications/downloads/${job.id}/retry`);

    expect(res.status).toBe(404);
    expect((await prisma.downloadJob.findUnique({ where: { id: job.id } }))?.cleared).toBe(false);
});
