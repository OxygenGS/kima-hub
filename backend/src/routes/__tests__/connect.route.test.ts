/** The Connect API only exposes authenticated owner's players and accepts safe commands. */
const mockList = jest.fn();
const mockPulse = jest.fn();
const mockSend = jest.fn();
const mockGetReceipt = jest.fn();
const mockAckReceipt = jest.fn();
jest.mock("../../services/connectDevices", () => ({
    listConnectDevices: (...args: unknown[]) => mockList(...args),
    heartbeatConnectDevice: (...args: unknown[]) => mockPulse(...args),
    sendConnectCommand: (...args: unknown[]) => mockSend(...args),
    getConnectCommandReceipt: (...args: unknown[]) => mockGetReceipt(...args),
    acknowledgeConnectCommand: (...args: unknown[]) => mockAckReceipt(...args),
    ConnectDeviceLimitError: class ConnectDeviceLimitError extends Error {},
}));
jest.mock("../../middleware/auth", () => ({
    requireAuth: (req: any, res: any, next: any) => {
        if (!req.headers["x-test-user"]) return res.status(401).end();
        req.user = { id: req.headers["x-test-user"] };
        next();
    },
}));

const mockCreateHandoff = jest.fn();
const mockIncomingHandoff = jest.fn();
const mockOutgoingHandoff = jest.fn();
const mockTransitionHandoff = jest.fn();
const mockHeartbeatHandoffs = jest.fn();
jest.mock("../../services/connectHandoff", () => ({
    MAX_HANDOFF_TRACKS: 50,
    createConnectHandoff: (...args: unknown[]) => mockCreateHandoff(...args),
    getIncomingConnectHandoff: (...args: unknown[]) => mockIncomingHandoff(...args),
    getOutgoingConnectHandoff: (...args: unknown[]) => mockOutgoingHandoff(...args),
    transitionConnectHandoff: (...args: unknown[]) => mockTransitionHandoff(...args),
    getHeartbeatHandoffs: (...args: unknown[]) => mockHeartbeatHandoffs(...args),
    HandoffUnavailableError: class HandoffUnavailableError extends Error {},
    HandoffBusyError: class HandoffBusyError extends Error {},
    HandoffStateError: class HandoffStateError extends Error {},
}));

import express from "express";
import request from "supertest";
import connectRoutes from "../connect";

const app = express();
app.use(express.json());
app.use("/api/connect", connectRoutes);

const A = "aa47d96f-37dd-4fd4-a550-74e10e2f7241";
const B = "bb47d96f-37dd-4fd4-a550-74e10e2f7242";

beforeEach(() => {
    jest.clearAllMocks();
    mockList.mockResolvedValue([]);
    mockPulse.mockResolvedValue({ command: null, ttlSeconds: 45 });
    mockSend.mockResolvedValue({ id: "cmd1", type: "pause", createdAt: Date.now() });
    mockGetReceipt.mockResolvedValue(null);
    mockAckReceipt.mockResolvedValue(null);
    mockCreateHandoff.mockResolvedValue({ id: A, expiresAt: Date.now() + 120_000 });
    mockIncomingHandoff.mockResolvedValue(null);
    mockOutgoingHandoff.mockResolvedValue(null);
    mockTransitionHandoff.mockResolvedValue("started");
    mockHeartbeatHandoffs.mockResolvedValue({ incoming: null, outgoing: null });
});

describe("Kima Connect API", () => {
    it("rejects anonymous presence, listing and remote commands", async () => {
        expect((await request(app).get("/api/connect/devices")).status).toBe(401);
        expect((await request(app).post("/api/connect/heartbeat").send({
            id: A, name: "Kima desktop", status: "playing", trackTitle: null,
        })).status).toBe(401);
        expect((await request(app).post("/api/connect/devices/" + B + "/command").send({ type: "pause" })).status).toBe(401);
        expect(mockList).not.toHaveBeenCalled();
        expect(mockSend).not.toHaveBeenCalled();
    });

    it("lists devices only through caller's account", async () => {
        await request(app).get("/api/connect/devices").set("x-test-user", "alice").expect(200);
        await request(app).get("/api/connect/devices").set("x-test-user", "bob").expect(200);
        expect(mockList).toHaveBeenNthCalledWith(1, "alice");
        expect(mockList).toHaveBeenNthCalledWith(2, "bob");
    });

    it("rejects fake device identifiers, invalid status and unexpected payload fields", async () => {
        for (const bad of [
            { id: "not-a-uuid", name: "Phone", status: "idle", trackTitle: null },
            { id: A, name: "Phone", status: "running", trackTitle: null },
            { id: A, name: "Phone", status: "idle", trackTitle: null, userId: "bob" },
        ]) {
            await request(app).post("/api/connect/heartbeat").set("x-test-user", "alice").send(bad).expect(400);
        }
        expect(mockPulse).not.toHaveBeenCalled();
        await request(app).post("/api/connect/heartbeat").set("x-test-user", "alice").send({
            id: A, name: "Phone", status: "playing", trackTitle: "Song",
        }).expect(200);
        expect(mockPulse).toHaveBeenCalledWith("alice", expect.objectContaining({ id: A }));
    });

    it("folds this device's incoming and outgoing transfer into the heartbeat answer", async () => {
        const incoming = { id: B, status: "pending", targetDeviceId: A, sourceDeviceId: B };
        mockHeartbeatHandoffs.mockResolvedValueOnce({ incoming, outgoing: null });
        const res = await request(app).post("/api/connect/heartbeat").set("x-test-user", "alice").send({
            id: A, name: "Phone", status: "idle", trackTitle: null,
        }).expect(200);
        expect(res.body).toEqual({ command: null, ttlSeconds: 45, handoffs: { incoming, outgoing: null } });
        expect(mockHeartbeatHandoffs).toHaveBeenCalledWith("alice", A);
        expect(res.headers["cache-control"]).toBe("private, no-store");
        // The separate endpoints remain for older clients.
        await request(app).get("/api/connect/handoffs/incoming/" + A).set("x-test-user", "alice").expect(200);
        await request(app).get("/api/connect/handoffs/outgoing/" + A).set("x-test-user", "alice").expect(200);
        expect(mockIncomingHandoff).toHaveBeenCalledWith("alice", A);
        expect(mockOutgoingHandoff).toHaveBeenCalledWith("alice", A);
    });

    it("rejects unknown commands, cross-account targets and stale players", async () => {
        await request(app).post("/api/connect/devices/" + B + "/command").set("x-test-user", "alice")
            .send({ type: "deleteFiles" }).expect(400);
        await request(app).post("/api/connect/devices/invalid/command").set("x-test-user", "alice")
            .send({ type: "pause" }).expect(400);
        expect(mockSend).not.toHaveBeenCalled();
        mockSend.mockResolvedValueOnce(null);
        await request(app).post("/api/connect/devices/" + B + "/command").set("x-test-user", "bob")
            .send({ type: "pause" }).expect(404);
        expect(mockSend).toHaveBeenCalledWith("bob", B, "pause");
    });

    it("returns 202 for queued commands; does not claim the browser already executed them", async () => {
        const res = await request(app).post("/api/connect/devices/" + B + "/command")
            .set("x-test-user", "alice").send({ type: "next" }).expect(202);
        expect(res.body).toEqual({ queued: true, commandId: "cmd1" });
        expect(mockSend).toHaveBeenCalledWith("alice", B, "next");
        expect(res.headers["cache-control"]).toBe("private, no-store");
    });
});

describe("Connect command receipt API", () => {
    it("requires authentication to read or acknowledge remote commands", async () => {
        await request(app).get("/api/connect/commands/" + A).expect(401);
        await request(app).post("/api/connect/commands/" + A + "/ack")
            .send({ deviceId: B, outcome: "handled" }).expect(401);
        expect(mockGetReceipt).not.toHaveBeenCalled();
        expect(mockAckReceipt).not.toHaveBeenCalled();
    });

    it("validates command UUID, target device and result without trusting body user IDs", async () => {
        await request(app).get("/api/connect/commands/not-a-uuid")
            .set("x-test-user", "alice").expect(400);
        for (const bad of [
            { deviceId: "not-a-uuid", outcome: "handled" },
            { deviceId: B, outcome: "played" },
            { deviceId: B, outcome: "handled", userId: "bob" },
        ]) {
            await request(app).post("/api/connect/commands/" + A + "/ack")
                .set("x-test-user", "alice").send(bad).expect(400);
        }
        expect(mockAckReceipt).not.toHaveBeenCalled();
    });

    it("returns only the authenticated owner's receipt and never caches it", async () => {
        const receipt = { id: A, deviceId: B, type: "pause", createdAt: 100, status: "queued" };
        mockGetReceipt.mockResolvedValueOnce(null).mockResolvedValueOnce(receipt);
        await request(app).get("/api/connect/commands/" + A)
            .set("x-test-user", "bob").expect(404);
        const got = await request(app).get("/api/connect/commands/" + A)
            .set("x-test-user", "alice").expect(200);
        expect(got.body.command).toEqual(receipt);
        expect(got.headers["cache-control"]).toBe("private, no-store");
        expect(mockGetReceipt).toHaveBeenNthCalledWith(1, "bob", A);
        expect(mockGetReceipt).toHaveBeenNthCalledWith(2, "alice", A);
    });

    it("accepts only an existing target-scoped acknowledgement", async () => {
        mockAckReceipt.mockResolvedValueOnce(null).mockResolvedValueOnce({
            id: A, deviceId: B, type: "next", createdAt: 100, status: "ignored",
        });
        await request(app).post("/api/connect/commands/" + A + "/ack")
            .set("x-test-user", "bob").send({ deviceId: B, outcome: "ignored" }).expect(404);
        const confirmed = await request(app).post("/api/connect/commands/" + A + "/ack")
            .set("x-test-user", "alice").send({ deviceId: B, outcome: "ignored" }).expect(200);
        expect(confirmed.body.command.status).toBe("ignored");
        expect(confirmed.headers["cache-control"]).toBe("private, no-store");
        expect(mockAckReceipt).toHaveBeenNthCalledWith(1, "bob", A, B, "ignored");
        expect(mockAckReceipt).toHaveBeenNthCalledWith(2, "alice", A, B, "ignored");
    });
});

describe("Connect handoff API authorization and consent", () => {
    const valid = {
        sourceDeviceId: A, targetDeviceId: B,
        trackIds: ["cml123", "cml456"], currentIndex: 1, positionSeconds: 30,
    };

    it("requires login for offer, incoming, outgoing and acknowledgement", async () => {
        await request(app).post("/api/connect/handoffs").send(valid).expect(401);
        await request(app).get("/api/connect/handoffs/incoming/" + B).expect(401);
        await request(app).get("/api/connect/handoffs/outgoing/" + A).expect(401);
        await request(app).post("/api/connect/handoffs/" + A + "/started").send({ deviceId: B }).expect(401);
        expect(mockCreateHandoff).not.toHaveBeenCalled();
        expect(mockTransitionHandoff).not.toHaveBeenCalled();
    });

    it("validates queue size, index, IDs, position and rejects forged fields", async () => {
        const invalid = [
            { ...valid, trackIds: [] },
            { ...valid, currentIndex: 2 },
            { ...valid, trackIds: ["../outside"] },
            { ...valid, positionSeconds: -12 },
            { ...valid, positionSeconds: 90_000 },
            { ...valid, userId: "bob" },
        ];
        for (const payload of invalid) {
            await request(app).post("/api/connect/handoffs")
                .set("x-test-user", "alice").send(payload).expect(400);
        }
        expect(mockCreateHandoff).not.toHaveBeenCalled();
    });

    it("derives owner exclusively from auth and returns a bounded offer", async () => {
        const result = await request(app).post("/api/connect/handoffs")
            .set("x-test-user", "alice").send(valid).expect(201);
        expect(mockCreateHandoff).toHaveBeenCalledWith("alice", valid);
        expect(result.body.id).toBe(A);
        expect(result.headers["cache-control"]).toBe("private, no-store");
        await request(app).get("/api/connect/handoffs/incoming/" + B)
            .set("x-test-user", "bob").expect(200);
        await request(app).get("/api/connect/handoffs/outgoing/" + A)
            .set("x-test-user", "alice").expect(200);
        expect(mockIncomingHandoff).toHaveBeenCalledWith("bob", B);
        expect(mockOutgoingHandoff).toHaveBeenCalledWith("alice", A);
    });

    it("keeps transitions scoped to the actor and accepts only known actions", async () => {
        await request(app).post("/api/connect/handoffs/" + A + "/started")
            .set("x-test-user", "alice").send({ deviceId: B }).expect(200);
        expect(mockTransitionHandoff).toHaveBeenCalledWith("alice", A, B, "started");
        await request(app).post("/api/connect/handoffs/" + A + "/erase")
            .set("x-test-user", "alice").send({ deviceId: B }).expect(400);
        await request(app).post("/api/connect/handoffs/" + A + "/started")
            .set("x-test-user", "alice").send({ deviceId: B, userId: "bob" }).expect(400);
        expect(mockTransitionHandoff).toHaveBeenCalledTimes(1);
    });
});
