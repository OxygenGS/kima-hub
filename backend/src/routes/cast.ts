/**
 * Server-side casting to Google Cast speakers and TVs (services/cast). Any signed-in person can cast to the
 * listed devices and control their own session; adding or removing a device by address is admin-only.
 *
 * The device list, play, control, stop and status are part of the client contract (contracts/cast.ts):
 * installed apps read these answers, so they only grow.
 */
import { Router } from "express";
import { z } from "zod";
import { requireAdmin, requireAuth } from "../middleware/auth";
import { asyncHandler } from "../middleware/asyncHandler";
import { logger } from "../utils/logger";
import { addCastDevice, findCastDevice, listCastDevices, removeCastDevice } from "../services/cast/castDevices";
import { castStatus, controlCast, normalizeMediaBase, startCast, stopCast, updateCastQueue } from "../services/cast/castSessions";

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
    repeat: z.enum(["off", "all", "one"]).optional(),
}).strict();

/** What follows the playing song, how the queue repeats, or both. */
const queue = z.object({
    trackIds: z.array(z.string().min(1).max(64)).min(1).max(1000).optional(),
    repeat: z.enum(["off", "all", "one"]).optional(),
}).strict().refine((body) => body.trackIds !== undefined || body.repeat !== undefined);

const control = z.object({
    action: z.enum(["play", "pause", "next", "previous", "seek", "volume"]),
    value: z.number().finite().optional(),
}).strict();

/**
 * Why a cast request was refused, next to the readable `error`: an installed app shows its own words in
 * its own language and cannot tell the reasons apart by status alone (three of them are a 502). A code
 * keeps its meaning; new ones may be added.
 */
export const CAST_REFUSALS = {
    /** The request body is not what the route takes. */
    invalidRequest: "CAST_INVALID_REQUEST",
    /** `mediaBase` (or CAST_MEDIA_URL) is not an http(s) address a speaker could fetch from. */
    invalidMediaAddress: "CAST_INVALID_MEDIA_ADDRESS",
    /** The device id is not, or no longer, one the server can cast to. Read the device list again. */
    deviceNotFound: "CAST_DEVICE_NOT_FOUND",
    /** None of the tracks asked for exists as a playable file. Nothing was sent to the speaker. */
    nothingCastable: "CAST_NOTHING_CASTABLE",
    /** The speaker answered and said no, most often because it cannot fetch the audio from the media address. */
    speakerRefused: "CAST_SPEAKER_REFUSED",
    /** The speaker did not answer: off, on another network, or gone. */
    unreachable: "CAST_UNREACHABLE",
    /** A command for a session that does not exist (never started, stopped, or ended by the speaker). */
    notActive: "CAST_NOT_ACTIVE",
    /** The session exists but the speaker did not carry out the command. */
    commandFailed: "CAST_COMMAND_FAILED",
} as const;

function startRefusal(err: unknown): string {
    const message = err instanceof Error ? err.message : "";
    if (message.startsWith("None of these")) return CAST_REFUSALS.nothingCastable;
    if (message.startsWith("The speaker refused")) return CAST_REFUSALS.speakerRefused;
    return CAST_REFUSALS.unreachable;
}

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
        res.status(400).json({ error: "Invalid cast request", code: CAST_REFUSALS.invalidRequest });
        return;
    }
    let mediaBase: string;
    try {
        // CAST_MEDIA_URL: the address speakers fetch audio from, when the one people browse on does not
        // work for them (a domain that only resolves inside the home, or a self-signed certificate).
        mediaBase = normalizeMediaBase(process.env.CAST_MEDIA_URL?.trim() || data.data.mediaBase);
    } catch (err) {
        res.status(400).json({ error: friendly(err, "Invalid media address"), code: CAST_REFUSALS.invalidMediaAddress });
        return;
    }
    const device = await findCastDevice(data.data.deviceId);
    if (!device) {
        res.status(404).json({ error: "This speaker is no longer available", code: CAST_REFUSALS.deviceNotFound });
        return;
    }
    try {
        const status = await startCast({
            userId: req.user!.id, device, trackIds: data.data.trackIds,
            startIndex: data.data.startIndex, startSeconds: data.data.position, mediaBase,
            repeat: data.data.repeat,
        });
        res.json(status);
    } catch (err) {
        logger.warn(`[Cast] Could not start casting to ${device.name}: ${(err as Error).message}`);
        res.status(502).json({
            error: friendly(err, `Could not reach ${device.name}. Check that it is on and on the same network as Kima.`),
            code: startRefusal(err),
        });
    }
}));

router.post("/control", asyncHandler(async (req, res) => {
    const data = control.safeParse(req.body);
    if (!data.success) {
        res.status(400).json({ error: "Invalid cast command", code: CAST_REFUSALS.invalidRequest });
        return;
    }
    // A seek needs a place and a volume needs a level. Without one the command is wrong whatever the
    // speaker does, so it is refused here and not answered as if the speaker had failed (409).
    const { action, value } = data.data;
    if (action === "seek" && (value === undefined || value < 0)) {
        res.status(400).json({ error: "Invalid position", code: CAST_REFUSALS.invalidRequest });
        return;
    }
    if (action === "volume" && value === undefined) {
        res.status(400).json({ error: "Invalid volume", code: CAST_REFUSALS.invalidRequest });
        return;
    }
    try {
        res.json(await controlCast(req.user!.id, action, value));
    } catch (err) {
        const status = castStatus(req.user!.id);
        res.status(409).json({
            error: friendly(err, "The speaker did not respond"),
            code: status.active ? CAST_REFUSALS.commandFailed : CAST_REFUSALS.notActive,
            status,
        });
    }
}));

router.post("/queue", asyncHandler(async (req, res) => {
    const data = queue.safeParse(req.body);
    if (!data.success) {
        res.status(400).json({ error: "Invalid cast request", code: CAST_REFUSALS.invalidRequest });
        return;
    }
    try {
        res.json(await updateCastQueue(req.user!.id, data.data));
    } catch (err) {
        const status = castStatus(req.user!.id);
        const nothing = err instanceof Error && err.message.startsWith("None of these");
        res.status(409).json({
            error: friendly(err, "The speaker did not respond"),
            code: !status.active ? CAST_REFUSALS.notActive : nothing ? CAST_REFUSALS.nothingCastable : CAST_REFUSALS.commandFailed,
            status,
        });
    }
}));

router.post("/stop", asyncHandler(async (req, res) => {
    await stopCast(req.user!.id);
    res.json(castStatus(req.user!.id));
}));

export default router;
