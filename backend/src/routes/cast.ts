/**
 * Server-side casting to Google Cast speakers and TVs (services/cast). Any signed-in person can cast to the
 * listed devices and control their own session; adding or removing a device by address is admin-only.
 */
import { Router } from "express";
import { z } from "zod";
import { requireAdmin, requireAuth } from "../middleware/auth";
import { asyncHandler } from "../middleware/asyncHandler";
import { logger } from "../utils/logger";
import { addCastDevice, findCastDevice, listCastDevices, removeCastDevice } from "../services/cast/castDevices";
import { castStatus, controlCast, normalizeMediaBase, startCast, stopCast } from "../services/cast/castSessions";

const router = Router();
router.use(requireAuth);

const addDevice = z.object({
    host: z.string().trim().min(1).max(253),
    name: z.string().trim().max(80).optional(),
}).strict();

const play = z.object({
    deviceId: z.string().min(1).max(200),
    trackIds: z.array(z.string().min(1).max(64)).min(1).max(1000),
    startIndex: z.number().int().min(0).max(999).default(0),
    position: z.number().min(0).max(86_400).default(0),
    mediaBase: z.string().min(1).max(300),
}).strict();

const control = z.object({
    action: z.enum(["play", "pause", "next", "previous", "seek", "volume"]),
    value: z.number().finite().optional(),
}).strict();

function friendly(err: unknown, fallback: string): string {
    const message = err instanceof Error ? err.message : "";
    // Messages from services/cast are written for people; socket errors (ECONNREFUSED ...) are not.
    if (/^(The speaker|Only speakers|Enter an IP|Too many|None of these|Nothing is|Invalid|A media address|Timed out|Connection to the speaker|User not found|Unknown action)/.test(message)) {
        return message;
    }
    return fallback;
}

/**
 * Addresses on the person's home network: where the request comes from (directly, or as forwarded by the
 * web app or a reverse proxy) and the address they opened Kima on (`near`, sent by the browser). Only
 * private IPv4 addresses are used, to pick the home network to look for speakers on.
 */
export function homeNetworkHints(req: { ip?: string; headers: Record<string, string | string[] | undefined>; query: Record<string, unknown> }): string[] {
    const hints: string[] = [];
    if (req.ip) hints.push(req.ip);
    for (const header of ["x-forwarded-for", "x-real-ip"]) {
        const value = req.headers[header];
        for (const part of (Array.isArray(value) ? value.join(",") : value ?? "").split(",")) {
            if (part.trim()) hints.push(part.trim());
        }
    }
    if (typeof req.query.near === "string" && req.query.near.length <= 64) hints.push(req.query.near);
    return hints;
}

router.get("/devices", asyncHandler(async (req, res) => {
    res.set("Cache-Control", "private, no-store");
    res.json({ devices: await listCastDevices(req.query.refresh === "1", homeNetworkHints(req)) });
}));

router.post("/devices", requireAdmin, asyncHandler(async (req, res) => {
    const data = addDevice.safeParse(req.body);
    if (!data.success) {
        res.status(400).json({ error: "Enter an IP address or host name" });
        return;
    }
    try {
        res.status(201).json({ device: await addCastDevice(data.data.host, data.data.name) });
    } catch (err) {
        res.status(400).json({ error: friendly(err, "This speaker could not be added") });
    }
}));

router.delete("/devices/:id", requireAdmin, asyncHandler(async (req, res) => {
    const removed = await removeCastDevice(String(req.params.id));
    res.status(removed ? 204 : 404).end();
}));

router.get("/status", (req, res) => {
    res.set("Cache-Control", "private, no-store");
    res.json(castStatus(req.user!.id));
});

router.post("/play", asyncHandler(async (req, res) => {
    const data = play.safeParse(req.body);
    if (!data.success) {
        res.status(400).json({ error: "Invalid cast request" });
        return;
    }
    let mediaBase: string;
    try {
        // CAST_MEDIA_URL: the address speakers fetch audio from, when the one people browse on does not
        // work for them (a domain that only resolves inside the home, or a self-signed certificate).
        mediaBase = normalizeMediaBase(process.env.CAST_MEDIA_URL?.trim() || data.data.mediaBase);
    } catch (err) {
        res.status(400).json({ error: friendly(err, "Invalid media address") });
        return;
    }
    const device = await findCastDevice(data.data.deviceId);
    if (!device) {
        res.status(404).json({ error: "This speaker is no longer available" });
        return;
    }
    try {
        const status = await startCast({
            userId: req.user!.id, device, trackIds: data.data.trackIds,
            startIndex: data.data.startIndex, startSeconds: data.data.position, mediaBase,
        });
        res.json(status);
    } catch (err) {
        logger.warn(`[Cast] Could not start casting to ${device.name}: ${(err as Error).message}`);
        res.status(502).json({ error: friendly(err, `Could not reach ${device.name}. Check that it is on and on the same network as Kima.`) });
    }
}));

router.post("/control", asyncHandler(async (req, res) => {
    const data = control.safeParse(req.body);
    if (!data.success) {
        res.status(400).json({ error: "Invalid cast command" });
        return;
    }
    try {
        res.json(await controlCast(req.user!.id, data.data.action, data.data.value));
    } catch (err) {
        res.status(409).json({ error: friendly(err, "The speaker did not respond"), status: castStatus(req.user!.id) });
    }
}));

router.post("/stop", asyncHandler(async (req, res) => {
    await stopCast(req.user!.id);
    res.json(castStatus(req.user!.id));
}));

export default router;
