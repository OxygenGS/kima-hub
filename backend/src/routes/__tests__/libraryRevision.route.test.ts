// The library's revision, as an installed app uses it: the same token while nothing changed, another
// one after anything a list could show differently. Real database, real routes and middleware.

import express from "express";
import request from "supertest";
import bcrypt from "bcrypt";
import { prisma } from "../../utils/db";
import { createApiKey } from "../../services/users/apiKeyStore";
import { raiseLibraryRevision } from "../../services/libraryRevision";
import { closeEngineConnections } from "../../__tests__/helpers/engineConnections";
import libraryRoutes from "../library";
import enrichmentRoutes from "../enrichment";

jest.setTimeout(60_000);

const PREFIX = "zz-revision-";

const app = express();
app.use(express.json());
app.use("/api/library", libraryRoutes);
app.use("/api/enrichment", enrichmentRoutes);

let listener: { "X-API-Key": string };
let admin: { "X-API-Key": string };

async function account(name: string, role: "user" | "admin") {
    const user = await prisma.user.create({
        data: { username: `${PREFIX}${name}`, passwordHash: await bcrypt.hash("irrelevant", 4), role },
    });
    return { "X-API-Key": (await createApiKey(user.id, "Script")).key };
}

async function album(name: string) {
    const artist = await prisma.artist.create({
        data: { mbid: `${PREFIX}${name}-artist`, name: `${PREFIX}${name}`, normalizedName: `${PREFIX}${name}`, identityKey: `${PREFIX}${name}` },
    });
    return prisma.album.create({
        data: { rgMbid: `${PREFIX}${name}-album`, title: `${PREFIX}${name}`, artistId: artist.id, primaryType: "Album" },
    });
}

async function wipe() {
    await prisma.album.deleteMany({ where: { rgMbid: { startsWith: PREFIX } } });
    await prisma.artist.deleteMany({ where: { mbid: { startsWith: PREFIX } } });
    await prisma.user.deleteMany({ where: { username: { startsWith: PREFIX } } });
}

const revision = async () => {
    const res = await request(app).get("/api/library/revision").set(listener);
    expect(res.status).toBe(200);
    return res.body.revision as string;
};

beforeAll(async () => {
    await wipe();
    listener = await account("listener", "user");
    admin = await account("admin", "admin");
});
afterAll(async () => {
    await wipe();
    await closeEngineConnections();
});

describe("GET /api/library/revision", () => {
    it("needs a sign-in", async () => {
        const res = await request(app).get("/api/library/revision");

        expect(res.status).toBe(401);
    });

    it("gives the same short token as long as nothing changed", async () => {
        const first = await revision();

        expect(first).toMatch(/^[0-9a-f]{16}$/);
        expect(await revision()).toBe(first);
    });

    it("changes when something is added and again when it is removed, without anyone saying so", async () => {
        const before = await revision();

        const added = await album("comes-and-goes");
        const withAlbum = await revision();
        expect(withAlbum).not.toBe(before);

        await prisma.album.delete({ where: { id: added.id } });
        await prisma.artist.delete({ where: { id: added.artistId } });
        expect(await revision()).not.toBe(withAlbum);
    });

    it("changes when a scan or an edit says the lists changed", async () => {
        const before = await revision();

        await raiseLibraryRevision("a test");

        expect(await revision()).not.toBe(before);
    });

    it("changes when an administrator edits an album's name, and not when the edit is refused", async () => {
        const edited = await album("renamed");
        const before = await revision();

        const refused = await request(app)
            .put(`/api/enrichment/albums/${edited.id}/metadata`)
            .set(listener)
            .send({ title: "Not allowed" });
        expect(refused.status).toBe(403);
        expect(await revision()).toBe(before);

        const done = await request(app)
            .put(`/api/enrichment/albums/${edited.id}/metadata`)
            .set(admin)
            .send({ title: "A better name" });
        expect(done.status).toBe(200);

        // The raise happens once the answer has left; give it a moment.
        let after = before;
        for (let attempt = 0; attempt < 50 && after === before; attempt++) {
            await new Promise((resolve) => setTimeout(resolve, 20));
            after = await revision();
        }
        expect(after).not.toBe(before);
    });
});
