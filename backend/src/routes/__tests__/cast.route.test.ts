/** The cast API: anyone signed in casts and controls their own session; only admins add or remove speakers. */
const mockList = jest.fn();
const mockFind = jest.fn();
const mockAdd = jest.fn();
const mockRemove = jest.fn();
jest.mock("../../services/cast/castDevices", () => ({
    listCastDevices: (...a: unknown[]) => mockList(...a),
    findCastDevice: (...a: unknown[]) => mockFind(...a),
    addCastDevice: (...a: unknown[]) => mockAdd(...a),
    removeCastDevice: (...a: unknown[]) => mockRemove(...a),
}));
const mockStart = jest.fn();
const mockControl = jest.fn();
const mockStop = jest.fn();
jest.mock("../../services/cast/castSessions", () => ({
    ...jest.requireActual("../../services/cast/castSessions"),
    startCast: (...a: unknown[]) => mockStart(...a),
    controlCast: (...a: unknown[]) => mockControl(...a),
    stopCast: (...a: unknown[]) => mockStop(...a),
    castStatus: () => ({ active: false, state: "ENDED" }),
}));
jest.mock("../../middleware/auth", () => ({
    requireAuth: (req: any, res: any, next: any) => {
        if (!req.headers["x-test-user"]) return res.status(401).end();
        req.user = { id: req.headers["x-test-user"], role: req.headers["x-test-role"] ?? "user" };
        next();
    },
    requireAdmin: (req: any, res: any, next: any) => (req.user?.role === "admin" ? next() : res.status(403).end()),
}));

import express from "express";
import request from "supertest";
import castRoutes from "../cast";

const app = express();
app.use(express.json());
app.use("/api/cast", castRoutes);

const speaker = { id: "d1", name: "Soundbar", host: "192.168.1.50", port: 8009, source: "added", model: null };

beforeEach(() => jest.clearAllMocks());

it("requires sign-in", async () => {
    await request(app).get("/api/cast/devices").expect(401);
    await request(app).post("/api/cast/play").send({}).expect(401);
});

it("lists devices and re-discovers on request", async () => {
    mockList.mockResolvedValue([speaker]);
    const res = await request(app).get("/api/cast/devices?refresh=1").set("x-test-user", "u1").expect(200);
    expect(res.body.devices).toEqual([speaker]);
    expect(mockList).toHaveBeenCalledWith(true, expect.any(Array));
});

it("lets only admins add and remove speakers", async () => {
    await request(app).post("/api/cast/devices").set("x-test-user", "u1").send({ host: "192.168.1.50" }).expect(403);
    await request(app).delete("/api/cast/devices/d1").set("x-test-user", "u1").expect(403);
    expect(mockAdd).not.toHaveBeenCalled();

    mockAdd.mockResolvedValue(speaker);
    await request(app).post("/api/cast/devices").set({ "x-test-user": "a", "x-test-role": "admin" }).send({ host: "192.168.1.50" }).expect(201);
    mockAdd.mockRejectedValue(new Error("Only speakers on your own network can be added"));
    const refused = await request(app).post("/api/cast/devices").set({ "x-test-user": "a", "x-test-role": "admin" }).send({ host: "8.8.8.8" }).expect(400);
    expect(refused.body.error).toBe("Only speakers on your own network can be added");
});

it("starts a cast for the signed-in person with a normalised media address", async () => {
    mockFind.mockResolvedValue(speaker);
    mockStart.mockResolvedValue({ active: true, state: "PLAYING" });
    await request(app).post("/api/cast/play").set("x-test-user", "u1")
        .send({ deviceId: "d1", trackIds: ["t1", "t2"], startIndex: 1, position: 30, mediaBase: "https://music.example/" }).expect(200);
    expect(mockStart).toHaveBeenCalledWith({ userId: "u1", device: speaker, trackIds: ["t1", "t2"], startIndex: 1, startSeconds: 30, mediaBase: "https://music.example" });
});

it("refuses a bad media address and hides socket errors", async () => {
    mockFind.mockResolvedValue(speaker);
    await request(app).post("/api/cast/play").set("x-test-user", "u1")
        .send({ deviceId: "d1", trackIds: ["t1"], mediaBase: "javascript:alert(1)" }).expect(400);
    mockStart.mockRejectedValue(new Error("connect ECONNREFUSED 192.168.1.50:8009"));
    const res = await request(app).post("/api/cast/play").set("x-test-user", "u1")
        .send({ deviceId: "d1", trackIds: ["t1"], mediaBase: "https://music.example" }).expect(502);
    expect(res.body.error).toBe("Could not reach Soundbar. Check that it is on and on the same network as Kima.");
});

it("validates control actions and scopes them to the caller", async () => {
    await request(app).post("/api/cast/control").set("x-test-user", "u1").send({ action: "explode" }).expect(400);
    mockControl.mockResolvedValue({ active: true, state: "PAUSED" });
    await request(app).post("/api/cast/control").set("x-test-user", "u1").send({ action: "pause" }).expect(200);
    expect(mockControl).toHaveBeenCalledWith("u1", "pause", undefined);
});

it("prefers CAST_MEDIA_URL over the browser's address", async () => {
    mockFind.mockResolvedValue(speaker);
    mockStart.mockResolvedValue({ active: true, state: "PLAYING" });
    process.env.CAST_MEDIA_URL = "http://192.168.1.10:3030/";
    try {
        await request(app).post("/api/cast/play").set("x-test-user", "u1")
            .send({ deviceId: "d1", trackIds: ["t1"], mediaBase: "https://music.example" }).expect(200);
        expect(mockStart.mock.calls[0][0].mediaBase).toBe("http://192.168.1.10:3030");
    } finally {
        delete process.env.CAST_MEDIA_URL;
    }
});

it("passes the requester's and forwarded addresses and the opened address as home-network hints", async () => {
    mockList.mockResolvedValue([]);
    await request(app).get("/api/cast/devices?near=192.168.1.10").set({ "x-test-user": "u1", "x-forwarded-for": "192.168.1.23, 172.17.0.1" }).expect(200);
    const hints = mockList.mock.calls[0][1] as string[];
    expect(hints).toEqual(expect.arrayContaining(["192.168.1.23", "172.17.0.1", "192.168.1.10"]));
});
