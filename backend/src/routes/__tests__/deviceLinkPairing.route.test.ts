// What the link flow gained for installed apps: the new key's id in the answer, and a pairing number the owner
// can compare with the device in their hand. Real database, real routes; requests shaped as an app sends them.
// The older behaviour (hold until approved, deny, expiry, no cap on wrong codes) is covered in
// deviceLinkApproval.route.test.ts.

import express from "express";
import request from "supertest";
import bcrypt from "bcrypt";
import { prisma } from "../../utils/db";
import { closeEngineConnections } from "../../__tests__/helpers/engineConnections";
import authRoutes from "../auth";
import apiKeysRoutes from "../apiKeys";
import deviceLinkRoutes from "../deviceLink";

jest.setTimeout(60_000);

const PREFIX = "zz-pairing-";
const PASSWORD = "the right password";

const app = express();
app.use(express.json());
app.use("/api/auth", authRoutes);
app.use("/api/api-keys", apiKeysRoutes);
app.use("/api/device-link", deviceLinkRoutes);

let users = 0;
async function signedInUser() {
    users++;
    const username = `${PREFIX}${users}`;
    const user = await prisma.user.create({ data: { username, passwordHash: await bcrypt.hash(PASSWORD, 4) } });
    const { body } = await request(app).post("/api/auth/login").send({ username, password: PASSWORD });
    return { id: user.id, username, token: body.token as string };
}

let codes = 0;
const freshCode = (userId: string) =>
    prisma.deviceLinkCode.create({
        data: { code: `ZP${String(++codes).padStart(4, "0")}`, userId, expiresAt: new Date(Date.now() + 300_000) },
    });

const appVerify = (body: Record<string, unknown>) => request(app).post("/api/device-link/verify").send(body);

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const approve = (token: string, code: string) =>
    request(app).post(`/api/device-link/approve/${code}`).set("Authorization", `Bearer ${token}`);

const status = (token: string, code: string) =>
    request(app).get(`/api/device-link/status/${code}`).set("Authorization", `Bearer ${token}`);

/** Waits until the owner's status page shows a device waiting on `code`. */
async function untilWaiting(token: string, code: string) {
    for (let i = 0; i < 100; i++) {
        const res = await status(token, code);
        if (res.body.status === "waiting") return res;
        await sleep(20);
    }
    throw new Error("no device started waiting");
}

afterAll(async () => {
    await prisma.user.deleteMany({ where: { username: { startsWith: PREFIX } } });
    await closeEngineConnections();
});

describe("the key's id", () => {
    it("comes back with the key, and is the key the device then signs in with", async () => {
        const owner = await signedInUser();
        const { code } = await freshCode(owner.id);

        const held = appVerify({ code, deviceName: "Pixel 8" }).then((res) => res);
        await untilWaiting(owner.token, code);
        await approve(owner.token, code);
        const res = await held;

        expect(res.status).toBe(200);
        // Everything an older app reads is still there.
        expect(res.body).toMatchObject({ success: true, userId: owner.id, username: owner.username });
        expect(typeof res.body.apiKey).toBe("string");

        const current = await request(app).get("/api/api-keys/current").set("X-API-Key", res.body.apiKey);
        expect(current.status).toBe(200);
        expect(current.body).toMatchObject({ id: res.body.apiKeyId, name: "Pixel 8" });
    });

    it("lets the device sign out by removing exactly that key", async () => {
        const owner = await signedInUser();
        const { code } = await freshCode(owner.id);
        const held = appVerify({ code, deviceName: "Pixel 8" }).then((res) => res);
        await untilWaiting(owner.token, code);
        await approve(owner.token, code);
        const { body } = await held;

        const out = await request(app).delete("/api/api-keys/current").set("X-API-Key", body.apiKey);

        expect(out.status).toBe(200);
        expect(await prisma.apiKey.findUnique({ where: { id: body.apiKeyId } })).toBeNull();
        expect((await request(app).get("/api/auth/me").set("X-API-Key", body.apiKey)).status).toBe(401);
    });
});

describe("a pairing number", () => {
    it("is shown to the code's owner while the device waits, next to the device's name", async () => {
        const owner = await signedInUser();
        const { code } = await freshCode(owner.id);

        const held = appVerify({ code, deviceName: "Pixel 8", pairingNumber: "4821" }).then((res) => res);
        const waiting = await untilWaiting(owner.token, code);

        expect(waiting.body).toMatchObject({ status: "waiting", deviceName: "Pixel 8", pairingNumber: "4821" });

        await approve(owner.token, code);
        expect((await held).status).toBe(200);
    });

    it("is not stored: the key keeps the plain device name and the used code shows no number", async () => {
        const owner = await signedInUser();
        const { code } = await freshCode(owner.id);
        const held = appVerify({ code, deviceName: "Pixel 8", pairingNumber: "4821" }).then((res) => res);
        await untilWaiting(owner.token, code);
        await approve(owner.token, code);
        const { body } = await held;

        const key = await prisma.apiKey.findUnique({ where: { id: body.apiKeyId } });
        expect(key?.name).toBe("Pixel 8");
        const used = await status(owner.token, code);
        expect(used.body).toMatchObject({ status: "used", deviceName: "Pixel 8" });
        expect(used.body.pairingNumber).toBeUndefined();
        expect(JSON.stringify(await prisma.deviceLinkCode.findMany({ where: { userId: owner.id } }))).not.toContain("4821");
    });

    it("is simply absent for an app that sends none", async () => {
        const owner = await signedInUser();
        const { code } = await freshCode(owner.id);

        const held = appVerify({ code, deviceName: "an iphone" }).then((res) => res);
        const waiting = await untilWaiting(owner.token, code);

        expect(waiting.body.status).toBe("waiting");
        expect("pairingNumber" in waiting.body).toBe(false);

        await approve(owner.token, code);
        expect((await held).status).toBe(200);
    });

    it.each([["12"], ["1234567"], ["12a4"], [4821], [""], [{ n: 1 }]])(
        "that is not 4 to 6 digits (%p) is a bad request, answered at once, and nobody is asked to approve it",
        async (pairingNumber) => {
            const owner = await signedInUser();
            const { code } = await freshCode(owner.id);
            const started = Date.now();

            const res = await appVerify({ code, deviceName: "Pixel 8", pairingNumber });

            expect(res.status).toBe(400);
            expect(Date.now() - started).toBeLessThan(2000);
            expect((await status(owner.token, code)).body.status).toBe("pending");
            expect(await prisma.apiKey.count({ where: { userId: owner.id } })).toBe(0);
        },
    );
});
