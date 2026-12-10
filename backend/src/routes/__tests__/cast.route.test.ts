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
const mockStatus = jest.fn(() => ({ active: false, state: "ENDED" }));
jest.mock("../../services/cast/castSessions", () => ({
    ...jest.requireActual("../../services/cast/castSessions"),
    startCast: (...a: unknown[]) => mockStart(...a),
    controlCast: (...a: unknown[]) => mockControl(...a),
    stopCast: (...a: unknown[]) => mockStop(...a),
    castStatus: () => mockStatus(),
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

describe("refusals say why with a code, next to the sentence the web app shows (S25)", () => {
    const body = { deviceId: "d1", trackIds: ["t1"], mediaBase: "https://music.example" };
    const play = (send: object) => request(app).post("/api/cast/play").set("x-test-user", "u1").send(send);
    const control = (send: object) => request(app).post("/api/cast/control").set("x-test-user", "u1").send(send);

    it("names a wrong request, a wrong media address and an unknown speaker", async () => {
        expect((await play({ deviceId: "d1" }).expect(400)).body).toEqual({ error: "Invalid cast request", code: "CAST_INVALID_REQUEST" });
        expect((await play({ ...body, mediaBase: "file:///etc" }).expect(400)).body).toEqual({ error: "Invalid media address", code: "CAST_INVALID_MEDIA_ADDRESS" });
        mockFind.mockResolvedValue(null);
        expect((await play(body).expect(404)).body).toEqual({ error: "This speaker is no longer available", code: "CAST_DEVICE_NOT_FOUND" });
        expect(mockStart).not.toHaveBeenCalled();
    });

    it("tells apart the three ways a cast does not start, all of them a 502 as before", async () => {
        mockFind.mockResolvedValue(speaker);
        mockStart.mockRejectedValue(new Error("None of these songs can be cast"));
        expect((await play(body).expect(502)).body).toEqual({ error: "None of these songs can be cast", code: "CAST_NOTHING_CASTABLE" });
        mockStart.mockRejectedValue(new Error("The speaker refused the request (LOAD_FAILED)"));
        expect((await play(body).expect(502)).body).toEqual({ error: "The speaker refused the request (LOAD_FAILED)", code: "CAST_SPEAKER_REFUSED" });
        mockStart.mockRejectedValue(new Error("Timed out connecting to the speaker"));
        expect((await play(body).expect(502)).body).toEqual({ error: "Timed out connecting to the speaker", code: "CAST_UNREACHABLE" });
        mockStart.mockRejectedValue(new Error("read ECONNRESET"));
        expect((await play(body).expect(502)).body.code).toBe("CAST_UNREACHABLE");
    });

    it("tells a command for no session apart from one the speaker did not carry out", async () => {
        mockControl.mockRejectedValue(new Error("Nothing is being cast"));
        expect((await control({ action: "pause" }).expect(409)).body).toEqual({
            error: "Nothing is being cast",
            code: "CAST_NOT_ACTIVE",
            status: { active: false, state: "ENDED" },
        });
        mockStatus.mockReturnValueOnce({ active: true, state: "PLAYING" });
        mockControl.mockRejectedValue(new Error("The speaker did not answer PAUSE"));
        expect((await control({ action: "pause" }).expect(409)).body).toEqual({
            error: "The speaker did not answer PAUSE",
            code: "CAST_COMMAND_FAILED",
            status: { active: true, state: "PLAYING" },
        });
    });
});

describe("a seek without a place and a volume without a level are wrong requests (S26)", () => {
    const control = (send: object) => request(app).post("/api/cast/control").set("x-test-user", "u1").send(send);

    it("refuses them with 400 and does not ask the speaker", async () => {
        expect((await control({ action: "seek" }).expect(400)).body).toEqual({ error: "Invalid position", code: "CAST_INVALID_REQUEST" });
        expect((await control({ action: "seek", value: -5 }).expect(400)).body).toEqual({ error: "Invalid position", code: "CAST_INVALID_REQUEST" });
        expect((await control({ action: "volume" }).expect(400)).body).toEqual({ error: "Invalid volume", code: "CAST_INVALID_REQUEST" });
        expect((await control({ action: "seek", value: "12" }).expect(400)).body.code).toBe("CAST_INVALID_REQUEST");
        expect(mockControl).not.toHaveBeenCalled();
    });

    it("passes on what the web player sends: a place in seconds, a level from 0 to 1, and the four buttons without a value", async () => {
        mockControl.mockResolvedValue({ active: true, state: "PLAYING" });
        await control({ action: "seek", value: 0 }).expect(200);
        await control({ action: "seek", value: 187 }).expect(200);
        await control({ action: "volume", value: 0 }).expect(200);
        await control({ action: "volume", value: 0.35 }).expect(200);
        for (const action of ["play", "pause", "next", "previous"]) await control({ action }).expect(200);
        expect(mockControl.mock.calls).toEqual([
            ["u1", "seek", 0], ["u1", "seek", 187], ["u1", "volume", 0], ["u1", "volume", 0.35],
            ["u1", "play", undefined], ["u1", "pause", undefined], ["u1", "next", undefined], ["u1", "previous", undefined],
        ]);
    });
});
