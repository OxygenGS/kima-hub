// S27: an administrator who approves a link may let a desktop app administer. That is the one way a key
// an app obtained for itself gets the wide scope, so every condition is held here against the real routes,
// the real sign-in and a real database: who approves, with what, for which kind of app, and what happens
// to the key afterwards. The scope itself (what "app" and "full" may do) is in apiKeyScope.route.test.ts.

jest.mock("../../workers/queues", () => ({
    scanQueue: {
        add: jest.fn().mockResolvedValue(undefined),
        getJobCounts: jest.fn().mockResolvedValue({ active: 0, waiting: 0, delayed: 0 }),
    },
}));

import express from "express";
import request from "supertest";
import bcrypt from "bcrypt";
import { prisma } from "../../utils/db";
import { createApiKey } from "../../services/users/apiKeyStore";
import { clearUserCache } from "../../middleware/auth";
import { closeEngineConnections } from "../../__tests__/helpers/engineConnections";
import authRoutes from "../auth";
import apiKeysRoutes from "../apiKeys";
import clientRoutes from "../client";
import deviceLinkRoutes from "../deviceLink";

jest.setTimeout(60_000);

const PREFIX = "zz-adminlink-";
const PASSWORD = "the right password";
const DESKTOP = "desktop; 0.3.0-beta.1; 2";
const ANDROID = "android; 0.5.0; 5";
const NUMBER = "4821";

// As the server parses bodies: JSON only.
const app = express();
app.use(express.json());
app.use("/api/auth", authRoutes);
app.use("/api/api-keys", apiKeysRoutes);
app.use("/api/client", clientRoutes);
app.use("/api/device-link", deviceLinkRoutes);

type Headers = Record<string, string>;

let users = 0;
async function account(role: "user" | "admin") {
    users++;
    return prisma.user.create({
        data: { username: `${PREFIX}${users}`, passwordHash: await bcrypt.hash(PASSWORD, 4), role },
    });
}

/** What a browser holds after the web sign-in. */
async function browserOf(username: string): Promise<Headers> {
    const login = await request(app).post("/api/auth/login").send({ username, password: PASSWORD });
    expect(login.status).toBe(200);
    return { Authorization: `Bearer ${login.body.token}` };
}

const key = (value: string): Headers => ({ "X-API-Key": value });
const scopeOf = async (id: string) => (await prisma.apiKey.findUniqueOrThrow({ where: { id } })).scope;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const setRole = (id: string, role: "user" | "admin") => prisma.user.update({ where: { id }, data: { role } });

const status = (who: Headers, code: string) => request(app).get(`/api/device-link/status/${code}`).set(who);

async function untilWaiting(who: Headers, code: string) {
    for (let i = 0; i < 200; i++) {
        const res = await status(who, code);
        if (res.body.status === "waiting") return res;
        await sleep(20);
    }
    throw new Error("no device started waiting");
}

/**
 * A device asks to link, as an app does: no sign-in, its name, and what it says it is. `client` null
 * sends no `X-Kima-Client` at all; `pairingNumber` null sends none.
 */
async function deviceAsks(owner: Headers, { client = DESKTOP as string | null, pairingNumber = NUMBER as string | null } = {}) {
    const { body: link } = await request(app).post("/api/device-link/generate").set(owner);
    const asking = request(app).post("/api/device-link/verify");
    if (client !== null) asking.set("X-Kima-Client", client);
    const held = asking
        .send({ code: link.code, deviceName: "Study computer", ...(pairingNumber === null ? {} : { pairingNumber }) })
        .then((res) => res);
    const waiting = await untilWaiting(owner, link.code);
    return { code: link.code as string, held, waiting: waiting.body as Record<string, unknown> };
}

const approve = (who: Headers, code: string, body?: object) => {
    const req = request(app).post(`/api/device-link/approve/${code}`).set(who);
    return body === undefined ? req : req.send(body);
};

const GIVE = { adminRights: true, pairingNumber: NUMBER };

const usersList = (who: Headers) => request(app).get("/api/auth/users").set(who);

const wipe = () => prisma.user.deleteMany({ where: { username: { startsWith: PREFIX } } });

beforeEach(async () => {
    await wipe();
    clearUserCache();
});
afterAll(async () => {
    await wipe();
    await closeEngineConnections();
});

describe("an administrator approves a desktop app and switches the rights on", () => {
    it("gives that computer a key that administers, and says so in the answer and in both lists", async () => {
        const admin = await account("admin");
        const browser = await browserOf(admin.username);
        const { code, held, waiting } = await deviceAsks(browser);

        expect(waiting).toMatchObject({ status: "waiting", deviceName: "Study computer", pairingNumber: NUMBER, canGrantAdminRights: true });
        const approved = await approve(browser, code, GIVE);
        const linked = await held;

        expect(approved.status).toBe(200);
        expect(approved.body).toEqual({ success: true, adminRights: true });
        expect(linked.status).toBe(200);
        // The device is told nothing new: the answer of `verify` is the one every app already reads.
        expect(linked.body).toEqual({
            success: true,
            apiKey: expect.any(String),
            apiKeyId: expect.any(String),
            userId: admin.id,
            username: admin.username,
        });
        expect(await scopeOf(linked.body.apiKeyId)).toBe("full");

        const computer = key(linked.body.apiKey);
        expect((await usersList(computer)).status).toBe(200);
        const bootstrap = await request(app).get("/api/client/bootstrap").set(computer);
        expect(bootstrap.body.permissions.admin).toBe(true);
        expect(bootstrap.body.apiKey).toMatchObject({ id: linked.body.apiKeyId, scope: "full" });
        const current = await request(app).get("/api/api-keys/current").set(computer);
        expect(current.body).toMatchObject({ id: linked.body.apiKeyId, scope: "full" });

        const keys = await request(app).get("/api/api-keys").set(browser);
        const inList = { id: linked.body.apiKeyId, name: "Study computer", scope: "full", clientType: "desktop", clientVersion: "0.3.0-beta.1" };
        expect(keys.body.apiKeys).toEqual([expect.objectContaining(inList)]);
        const devices = await request(app).get("/api/device-link/devices").set(browser);
        expect(devices.body).toEqual([expect.objectContaining(inList)]);
    });

    it("shows in the list as a desktop app with the rights before the computer has made a single request", async () => {
        const admin = await account("admin");
        const browser = await browserOf(admin.username);
        const { code, held } = await deviceAsks(browser);
        await approve(browser, code, GIVE);
        const linked = await held;

        const keys = await request(app).get("/api/api-keys").set(browser);

        expect(keys.body.apiKeys).toEqual([
            expect.objectContaining({ id: linked.body.apiKeyId, scope: "full", clientType: "desktop", clientVersion: "0.3.0-beta.1" }),
        ]);
    });

    it("and the key is gone, rights and all, when it is removed from the list", async () => {
        const admin = await account("admin");
        const browser = await browserOf(admin.username);
        const { code, held } = await deviceAsks(browser);
        await approve(browser, code, GIVE);
        const linked = await held;

        const removed = await request(app).delete(`/api/api-keys/${linked.body.apiKeyId}`).set(browser);

        expect(removed.status).toBe(200);
        expect((await usersList(key(linked.body.apiKey))).status).toBe(401);
    });
});

describe("without the explicit choice nothing changes", () => {
    it("an approval without a body links the desktop app as before, and answers exactly as before", async () => {
        const admin = await account("admin");
        const browser = await browserOf(admin.username);
        const { code, held } = await deviceAsks(browser);

        const approved = await approve(browser, code);
        const linked = await held;

        expect(approved.status).toBe(200);
        expect(approved.text).toBe('{"success":true}');
        expect(await scopeOf(linked.body.apiKeyId)).toBe("app");
        const refused = await usersList(key(linked.body.apiKey));
        expect(refused.status).toBe(403);
        expect(refused.body.code).toBe("APP_KEY_NOT_ADMIN");
    });

    it("an empty JSON body and a body with other fields are the same as none", async () => {
        const admin = await account("admin");
        const browser = await browserOf(admin.username);

        for (const body of [{}, { something: "else", admin: true, scope: "full" }]) {
            const { code, held } = await deviceAsks(browser);
            const approved = await approve(browser, code, body);
            expect(approved.text).toBe('{"success":true}');
            expect(await scopeOf((await held).body.apiKeyId)).toBe("app");
        }
    });

    it("the switch left off is a plain link, and the answer says the rights were not given", async () => {
        const admin = await account("admin");
        const browser = await browserOf(admin.username);
        const { code, held } = await deviceAsks(browser);

        const approved = await approve(browser, code, { adminRights: false, pairingNumber: NUMBER });

        expect(approved.body).toEqual({ success: true, adminRights: false });
        expect(await scopeOf((await held).body.apiKeyId)).toBe("app");
    });

    it.each([["true"], [1], ["yes"], [null], [{ on: true }], [[true]]])(
        "a choice that is not true or false (%p) is a bad request, and the device keeps waiting",
        async (adminRights) => {
            const admin = await account("admin");
            const browser = await browserOf(admin.username);
            const { code, held } = await deviceAsks(browser);

            const bad = await approve(browser, code, { adminRights, pairingNumber: NUMBER });

            expect(bad.status).toBe(400);
            expect((await status(browser, code)).body.status).toBe("waiting");
            expect(await prisma.apiKey.count({ where: { userId: admin.id } })).toBe(0);
            await approve(browser, code);
            expect(await scopeOf((await held).body.apiKeyId)).toBe("app");
        },
    );

    it("a form or a text body cannot ask for it: the server reads the choice from JSON only", async () => {
        const admin = await account("admin");
        const browser = await browserOf(admin.username);

        const form = await deviceAsks(browser);
        const asForm = await request(app).post(`/api/device-link/approve/${form.code}`).set(browser).type("form").send(GIVE);
        expect(asForm.text).toBe('{"success":true}');
        expect(await scopeOf((await form.held).body.apiKeyId)).toBe("app");

        const text = await deviceAsks(browser);
        const asText = await request(app)
            .post(`/api/device-link/approve/${text.code}`)
            .set(browser)
            .set("Content-Type", "text/plain")
            .send(JSON.stringify(GIVE));
        expect(asText.text).toBe('{"success":true}');
        expect(await scopeOf((await text.held).body.apiKeyId)).toBe("app");
    });

    it("in the address it is not read either", async () => {
        const admin = await account("admin");
        const browser = await browserOf(admin.username);
        const { code, held } = await deviceAsks(browser);

        const approved = await request(app).post(`/api/device-link/approve/${code}?adminRights=true&pairingNumber=${NUMBER}`).set(browser);

        expect(approved.text).toBe('{"success":true}');
        expect(await scopeOf((await held).body.apiKeyId)).toBe("app");
    });
});

describe("who may give the rights", () => {
    it("not a standard user: the device is linked without them, and the answer says so", async () => {
        const listener = await account("user");
        const browser = await browserOf(listener.username);
        const { code, held, waiting } = await deviceAsks(browser);

        expect("canGrantAdminRights" in waiting).toBe(false);
        const approved = await approve(browser, code, GIVE);
        const linked = await held;

        expect(approved.status).toBe(200);
        expect(approved.body).toEqual({ success: true, adminRights: false });
        expect(linked.status).toBe(200);
        expect(await scopeOf(linked.body.apiKeyId)).toBe("app");
        // And were the account made an administrator later, the key still would not administer.
        await setRole(listener.id, "admin");
        expect((await usersList(key(linked.body.apiKey))).status).toBe(403);
    });

    it("not an administrator's app key: an app cannot approve itself, or another app, into more than it has", async () => {
        const admin = await account("admin");
        const phone = key((await createApiKey(admin.id, "Phone", "app")).key);
        const { code, held, waiting } = await deviceAsks(phone);

        expect("canGrantAdminRights" in waiting).toBe(false);
        const approved = await approve(phone, code, GIVE);
        const linked = await held;

        expect(approved.body).toEqual({ success: true, adminRights: false });
        expect(await scopeOf(linked.body.apiKeyId)).toBe("app");
        expect((await usersList(key(linked.body.apiKey))).status).toBe(403);
    });

    it("not a linked desktop app without the rights, for itself: its own key approves no stronger one", async () => {
        const admin = await account("admin");
        const browser = await browserOf(admin.username);
        const first = await deviceAsks(browser);
        await approve(browser, first.code);
        const plain = { ...key((await first.held).body.apiKey), "X-Kima-Client": DESKTOP };

        const second = await deviceAsks(plain);
        const approved = await approve(plain, second.code, GIVE);

        expect(approved.body).toEqual({ success: true, adminRights: false });
        expect(await scopeOf((await second.held).body.apiKeyId)).toBe("app");
    });

    it("an administrator's hand-made key may, as it may already make keys that administer", async () => {
        const admin = await account("admin");
        const script = key((await createApiKey(admin.id, "Script")).key);
        const { code, held, waiting } = await deviceAsks(script);

        expect(waiting.canGrantAdminRights).toBe(true);
        const approved = await approve(script, code, GIVE);

        expect(approved.body).toEqual({ success: true, adminRights: true });
        expect(await scopeOf((await held).body.apiKeyId)).toBe("full");
    });

    it("nobody for another account's code, administrator or not", async () => {
        const owner = await account("user");
        const admin = await account("admin");
        const ownerBrowser = await browserOf(owner.username);
        const { code, held } = await deviceAsks(ownerBrowser);

        const tried = await approve(await browserOf(admin.username), code, GIVE);

        expect(tried.status).toBe(404);
        expect((await status(ownerBrowser, code)).body.status).toBe("waiting");
        await approve(ownerBrowser, code, GIVE);
        expect(await scopeOf((await held).body.apiKeyId)).toBe("app");
    });

    it("nobody without a sign-in", async () => {
        const admin = await account("admin");
        const browser = await browserOf(admin.username);
        const { code, held } = await deviceAsks(browser);

        expect((await request(app).post(`/api/device-link/approve/${code}`).send(GIVE)).status).toBe(401);

        expect((await status(browser, code)).body.status).toBe("waiting");
        await approve(browser, code);
        expect(await scopeOf((await held).body.apiKeyId)).toBe("app");
    });

    it("not someone who was an administrator when they signed in and is none now", async () => {
        const admin = await account("admin");
        const browser = await browserOf(admin.username);
        // The sign-in remembers the account for half a minute; the choice must not be decided on that.
        expect((await usersList(browser)).status).toBe(200);
        const { code, held } = await deviceAsks(browser);
        await setRole(admin.id, "user");

        const approved = await approve(browser, code, GIVE);

        expect(approved.body).toEqual({ success: true, adminRights: false });
        expect(await scopeOf((await held).body.apiKeyId)).toBe("app");
    });

    it("and an account demoted between the approval and the key gets a key without them", async () => {
        const admin = await account("admin");
        const browser = await browserOf(admin.username);
        const { code, held } = await deviceAsks(browser);
        // The device's request claims the code right after the approval; the demotion lands just before that.
        const claim = prisma.deviceLinkCode.updateMany.bind(prisma.deviceLinkCode);
        const spy = jest.spyOn(prisma.deviceLinkCode, "updateMany").mockImplementationOnce((async (args: Parameters<typeof claim>[0]) => {
            await setRole(admin.id, "user");
            return claim(args);
        }) as unknown as typeof prisma.deviceLinkCode.updateMany);

        const approved = await approve(browser, code, GIVE);
        const linked = await held;
        spy.mockRestore();

        // The approval was right when it was given.
        expect(approved.body).toEqual({ success: true, adminRights: true });
        expect(linked.status).toBe(200);
        expect(await scopeOf(linked.body.apiKeyId)).toBe("app");
    });
});

describe("which device may get the rights", () => {
    it.each([
        ["the Android app", ANDROID],
        ["an app of a kind the server does not know", "tv; 1.0; 5"],
        ["a name that only starts like the desktop app's", "desktop-x; 1.0; 5"],
        ["a header that is not a client identity", "desktop"],
        ["no client header at all", null],
    ])("not %s: it is linked as an app, whatever the administrator sends", async (_what, client) => {
        const admin = await account("admin");
        const browser = await browserOf(admin.username);
        const { code, held, waiting } = await deviceAsks(browser, { client });

        expect("canGrantAdminRights" in waiting).toBe(false);
        const approved = await approve(browser, code, GIVE);
        const linked = await held;

        expect(approved.body).toEqual({ success: true, adminRights: false });
        expect(linked.status).toBe(200);
        expect(await scopeOf(linked.body.apiKeyId)).toBe("app");
        expect((await usersList(key(linked.body.apiKey))).status).toBe(403);
    });

    it("the status of a waiting phone is what it was before: no new field in it", async () => {
        const admin = await account("admin");
        const browser = await browserOf(admin.username);
        const { code, held, waiting } = await deviceAsks(browser, { client: ANDROID });

        expect(Object.keys(waiting).sort()).toEqual(["deviceName", "expiresAt", "pairingNumber", "status"]);
        await approve(browser, code);
        await held;
    });

    it("not a desktop app that showed no pairing number: there is nothing to tell it from another by", async () => {
        const admin = await account("admin");
        const browser = await browserOf(admin.username);
        const { code, held, waiting } = await deviceAsks(browser, { pairingNumber: null });

        expect("canGrantAdminRights" in waiting).toBe(false);
        const approved = await approve(browser, code, { adminRights: true });

        expect(approved.body).toEqual({ success: true, adminRights: false });
        expect(await scopeOf((await held).body.apiKeyId)).toBe("app");
    });

    it("only the one the administrator saw: without its number the rights are not given", async () => {
        const admin = await account("admin");
        const browser = await browserOf(admin.username);
        const { code, held } = await deviceAsks(browser);

        const approved = await approve(browser, code, { adminRights: true });

        expect(approved.body).toEqual({ success: true, adminRights: false });
        expect(await scopeOf((await held).body.apiKeyId)).toBe("app");
    });

    it("and with another number nothing is approved at all, so a device that took its place gets no key", async () => {
        const admin = await account("admin");
        const browser = await browserOf(admin.username);
        const { code, held } = await deviceAsks(browser, { pairingNumber: "1111" });

        const approved = await approve(browser, code, GIVE);

        expect(approved.status).toBe(409);
        expect(approved.body.code).toBe("WAITING_DEVICE_CHANGED");
        expect((await status(browser, code)).body).toMatchObject({ status: "waiting", pairingNumber: "1111" });
        expect(await prisma.apiKey.count({ where: { userId: admin.id } })).toBe(0);
        // The same holds for a plain approval that names the device it is for.
        expect((await approve(browser, code, { pairingNumber: NUMBER })).status).toBe(409);
        expect((await approve(browser, code, { pairingNumber: "12" })).status).toBe(400);
        expect((await approve(browser, code, { pairingNumber: 1111 })).status).toBe(400);

        const right = await approve(browser, code, { pairingNumber: "1111" });
        expect(right.text).toBe('{"success":true}');
        expect(await scopeOf((await held).body.apiKeyId)).toBe("app");
    });
});

describe("a key that was given the rights", () => {
    async function administeringComputer() {
        const admin = await account("admin");
        const browser = await browserOf(admin.username);
        const { code, held } = await deviceAsks(browser);
        await approve(browser, code, GIVE);
        const linked = await held;
        expect(await scopeOf(linked.body.apiKeyId)).toBe("full");
        return { admin, computer: key(linked.body.apiKey) };
    }

    it("is refused the administration as soon as its account is no administrator, and has it back with the role", async () => {
        const { admin, computer } = await administeringComputer();
        const other = await account("user");
        expect((await usersList(computer)).status).toBe(200);

        await setRole(admin.id, "user");
        const list = await usersList(computer);
        const change = await request(app).patch(`/api/auth/users/${other.id}/permissions`).set(computer).send({ canKeepOffline: false });
        const bootstrap = await request(app).get("/api/client/bootstrap").set(computer);

        expect(list.status).toBe(403);
        expect(list.body).toEqual({ error: "Admin access required" });
        expect(change.status).toBe(403);
        expect((await prisma.user.findUniqueOrThrow({ where: { id: other.id } })).canKeepOffline).toBe(true);
        expect(bootstrap.status).toBe(200);
        expect(bootstrap.body.permissions.admin).toBe(false);

        await setRole(admin.id, "admin");
        expect((await usersList(computer)).status).toBe(200);
    });

    it("stops working when its account is deleted", async () => {
        const { admin, computer } = await administeringComputer();

        await prisma.user.delete({ where: { id: admin.id } });

        expect((await usersList(computer)).status).toBe(401);
    });
});

describe("the other ways an app gets a key stay as they were", () => {
    it("the password fallback gives an app key, also to the desktop app and also when it asks for more", async () => {
        const admin = await account("admin");
        const browser = await browserOf(admin.username);

        const made = await request(app)
            .post("/api/api-keys")
            .set(browser)
            .set("X-Kima-Client", DESKTOP)
            .send({ deviceName: "Study computer", adminRights: true, scope: "full", pairingNumber: NUMBER });

        expect(made.status).toBe(201);
        expect(Object.keys(made.body).sort()).toEqual(["apiKey", "createdAt", "id", "message", "name"]);
        expect(await scopeOf(made.body.id)).toBe("app");
    });

    it("a request for the narrow scope gets it, with or without the new field", async () => {
        const admin = await account("admin");
        const browser = await browserOf(admin.username);

        const narrow = await request(app).post("/api/api-keys").set(browser).send({ deviceName: "Tablet", scope: "app" });
        const loud = await request(app).post("/api/api-keys").set(browser).send({ deviceName: "Tablet", scope: "app", adminRights: true });

        expect(await scopeOf(narrow.body.id)).toBe("app");
        expect(await scopeOf(loud.body.id)).toBe("app");
    });

    it("an app key still cannot make a key that administers", async () => {
        const admin = await account("admin");
        const phone = key((await createApiKey(admin.id, "Phone", "app")).key);

        const made = await request(app).post("/api/api-keys").set(phone).send({ deviceName: "Looks hand-made", adminRights: true, scope: "full" });

        expect(made.status).toBe(201);
        expect(await scopeOf(made.body.id)).toBe("app");
        expect((await usersList(key(made.body.apiKey))).status).toBe(403);
    });

    it("a key made by hand in the web app is full, as before", async () => {
        const admin = await account("admin");

        const made = await request(app).post("/api/api-keys").set(await browserOf(admin.username)).send({ deviceName: "My script" });

        expect(await scopeOf(made.body.id)).toBe("full");
    });
});
