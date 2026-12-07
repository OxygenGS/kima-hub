// A key remembers what kind of client uses it, as that client reports it, so the device list can say
// "Kima Hub app 0.2.0" next to the name. Real database, real routes and middleware.

import express from "express";
import request from "supertest";
import { prisma } from "../../utils/db";
import { createApiKey, parseClientHeader } from "../../services/users/apiKeyStore";
import { closeEngineConnections } from "../../__tests__/helpers/engineConnections";
import apiKeysRoutes from "../apiKeys";

jest.setTimeout(60_000);

const PREFIX = "zz-keyclient-";

const app = express();
app.use(express.json());
app.use("/api/api-keys", apiKeysRoutes);

let users = 0;
async function device(name = "Honor Magic V5") {
    users++;
    const user = await prisma.user.create({ data: { username: `${PREFIX}${users}`, passwordHash: "x" } });
    const created = await createApiKey(user.id, name);
    return { userId: user.id, id: created.id, key: created.key };
}

/** The write rides along on the "last used" update, which the request does not wait for. */
async function recorded(id: string, expected: { clientType: string | null; clientVersion: string | null }) {
    const until = Date.now() + 5_000;
    let row = null;
    while (Date.now() < until) {
        row = await prisma.apiKey.findUnique({ where: { id }, select: { clientType: true, clientVersion: true } });
        if (row?.clientType === expected.clientType && row?.clientVersion === expected.clientVersion) return row;
        await new Promise((resolve) => setTimeout(resolve, 25));
    }
    return row;
}

const wipe = () => prisma.user.deleteMany({ where: { username: { startsWith: PREFIX } } });

beforeEach(wipe);
afterAll(async () => {
    await wipe();
    await closeEngineConnections();
});

describe("X-Kima-Client", () => {
    it("is read as a type and a version, and as nothing when it is anything else", () => {
        expect(parseClientHeader("android; 0.2.0; 2")).toEqual({ clientType: "android", clientVersion: "0.2.0" });
        expect(parseClientHeader("Desktop;1.4.0-beta.1")).toEqual({ clientType: "desktop", clientVersion: "1.4.0-beta.1" });
        for (const value of [undefined, 12, "", "android", "android;", "; 1.0", "and roid; 1.0", "android; <script>", "android; 1 0", "a".repeat(201), ["android; 1.0"]]) {
            expect(parseClientHeader(value)).toBeNull();
        }
        expect(parseClientHeader(`${"a".repeat(33)}; 1.0`)).toBeNull();
        expect(parseClientHeader(`android; ${"1".repeat(33)}`)).toBeNull();
    });

    it("is stored on the key the request is signed in with, and shown in the list and on the key itself", async () => {
        const mine = await device();
        const res = await request(app).get("/api/api-keys/current").set("X-API-Key", mine.key).set("X-Kima-Client", "android; 0.2.0; 2");
        expect(res.status).toBe(200);
        expect(await recorded(mine.id, { clientType: "android", clientVersion: "0.2.0" })).toEqual({ clientType: "android", clientVersion: "0.2.0" });

        const list = await request(app).get("/api/api-keys").set("X-API-Key", mine.key);
        expect(list.body.apiKeys).toEqual([
            expect.objectContaining({ id: mine.id, name: "Honor Magic V5", clientType: "android", clientVersion: "0.2.0" }),
        ]);
        const current = await request(app).get("/api/api-keys/current").set("X-API-Key", mine.key);
        expect(current.body).toMatchObject({ id: mine.id, clientType: "android", clientVersion: "0.2.0" });
        expect(JSON.stringify(list.body)).not.toContain(mine.key);
    });

    it("leaves a key that never said anything empty, and ignores a header that is not one", async () => {
        const quiet = await device("Symfonium");
        await request(app).get("/api/api-keys/current").set("X-API-Key", quiet.key).set("X-Kima-Client", "<b>android</b>; 1");
        // Give a wrong write the time to land before looking.
        await new Promise((resolve) => setTimeout(resolve, 300));
        const row = await prisma.apiKey.findUnique({ where: { id: quiet.id } });
        expect(row).toMatchObject({ clientType: null, clientVersion: null });

        const current = await request(app).get("/api/api-keys/current").set("X-API-Key", quiet.key);
        expect(current.body).toMatchObject({ id: quiet.id, clientType: null, clientVersion: null });
    });

    it("never writes on another key than the one that signed the request", async () => {
        const mine = await device();
        const other = await device("Tablet");
        await request(app).get("/api/api-keys/current").set("X-API-Key", mine.key).set("X-Kima-Client", "android; 0.2.0; 2");
        await recorded(mine.id, { clientType: "android", clientVersion: "0.2.0" });
        expect(await prisma.apiKey.findUnique({ where: { id: other.id } })).toMatchObject({ clientType: null, clientVersion: null });
    });
});
