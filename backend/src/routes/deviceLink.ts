import { Request, Router } from "express";
import { logger } from "../utils/logger";
import { requireAuthOrToken } from "../middleware/auth";
import { prisma } from "../utils/db";
import crypto from "crypto";
import { isAdminRequest } from "../middleware/adminRequest";
import { ApiKeyScope, createApiKey, listApiKeys, parseClientHeader, revokeApiKey } from "../services/users/apiKeyStore";
import { approve, deny, waitForAnswer, waitingClientType, waitingDevice, waitingPairingNumber } from "../services/users/deviceLinkApproval";

const router = Router();

const MAX_DEVICE_NAME = 100;

/** The device name comes from whoever sent the request, and the code's owner reads it on the link page. */
function cleanDeviceName(raw: unknown): string {
    return typeof raw === "string" && raw ? raw.slice(0, MAX_DEVICE_NAME) : "Mobile Device";
}

/**
 * Four to six digits the device also shows on its own screen. A right code alone does not say which device sent
 * it; the owner approves only when the number on the page matches the one on the device in their hand.
 * Wrong codes are deliberately not capped (a cap, per address or across the server, would let a stranger block
 * linking): the owner's approval is what keeps a link safe, and this number is what makes that approval informed.
 */
const PAIRING_NUMBER = /^\d{4,6}$/;

/** The one kind of app that may be given administrator rights at approval: the desktop shell. Never a phone. */
const MAY_ADMINISTER = "desktop";

/**
 * Whether this approver may let the device waiting on `codeId` administer (S27). All of it must
 * hold: the request counts as an administrator's (`isAdminRequest`: an administrator's account, and
 * not signed in with a key an app obtained for itself, so an app can never approve itself or another
 * app into more than it has); the waiting device said it is the desktop app; and it sent a pairing
 * number, so that the approval can name the device it is meant for.
 *
 * What the device says it is, is its own word. It is not what protects this: the administrator's
 * explicit choice is, on a page that shows the device's name and pairing number. The check only
 * keeps the choice from being offered, or honoured, for a phone.
 */
function mayGiveAdminRights(req: Pick<Request, "user" | "apiKeyScope">, codeId: string): boolean {
    return isAdminRequest(req) && waitingClientType(codeId) === MAY_ADMINISTER && waitingPairingNumber(codeId) !== null;
}

/** The account as the database has it now. The sign-in keeps a copy of it for half a minute. */
function accountNow(userId: string) {
    return prisma.user.findUnique({ where: { id: userId }, select: { id: true, username: true, role: true } });
}

/** The code the signed-in user was shown, or null when it is not theirs or does not exist. */
function ownedCode(code: string, userId: string) {
    return prisma.deviceLinkCode.findFirst({ where: { code: code.toUpperCase(), userId } });
}

// Generate a random 6-character alphanumeric code
function generateLinkCode(): string {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // Exclude similar looking chars
    let code = "";
    for (let i = 0; i < 6; i++) {
        code += chars[crypto.randomInt(chars.length)];
    }
    return code;
}

router.post("/generate", requireAuthOrToken, async (req, res) => {
    try {
        const userId = req.user!.id;

        // Delete any existing unused codes for this user
        await prisma.deviceLinkCode.deleteMany({
            where: {
                userId,
                usedAt: null,
            },
        });

        // Generate a unique code
        let code: string;
        let attempts = 0;
        do {
            code = generateLinkCode();
            attempts++;
            if (attempts > 10) {
                return res.status(500).json({ error: "Failed to generate unique code" });
            }
        } while (
            await prisma.deviceLinkCode.findUnique({
                where: { code },
            })
        );

        // Create the code with 5-minute expiry
        const expiresAt = new Date(Date.now() + 5 * 60 * 1000);
        const linkCode = await prisma.deviceLinkCode.create({
            data: {
                code,
                userId,
                expiresAt,
            },
        });

        res.json({
            code: linkCode.code,
            expiresAt: linkCode.expiresAt,
            expiresIn: 300, // 5 minutes in seconds
        });
    } catch (error) {
        logger.error("Generate device link code error:", error);
        res.status(500).json({ error: "Failed to generate device link code" });
    }
});

// POST /device-link/verify - Verify a code and get API key (no auth required)
router.post("/verify", async (req, res) => {
    try {
        const { code } = req.body;
        const deviceName = cleanDeviceName(req.body.deviceName);

        if (!code || typeof code !== "string") {
            return res.status(400).json({ error: "Code is required" });
        }

        // Optional: older apps send none. A value that is not a short number is a client bug, not a guess.
        const rawPairingNumber = req.body.pairingNumber;
        if (rawPairingNumber !== undefined && rawPairingNumber !== null
            && (typeof rawPairingNumber !== "string" || !PAIRING_NUMBER.test(rawPairingNumber))) {
            return res.status(400).json({ error: "pairingNumber must be 4 to 6 digits" });
        }
        const pairingNumber: string | null = rawPairingNumber ?? null;
        // What the app says it is. It only decides whether the owner may be offered to let this device
        // administer, which is for the desktop app alone.
        const client = parseClientHeader(req.headers["x-kima-client"]);
        const clientType = client?.clientType ?? null;

        // Find the code
        const linkCode = await prisma.deviceLinkCode.findUnique({
            where: { code: code.toUpperCase() },
            include: { user: true },
        });

        if (!linkCode) {
            return res.status(404).json({ error: "Invalid code" });
        }

        if (linkCode.usedAt) {
            return res.status(400).json({ error: "Code already used" });
        }

        if (new Date() > linkCode.expiresAt) {
            return res.status(400).json({ error: "Code expired" });
        }

        const appLeft = new AbortController();
        res.on("close", () => {
            if (!res.writableFinished) appLeft.abort();
        });
        const { outcome, adminRights } = await waitForAnswer(linkCode.id, deviceName, appLeft.signal, pairingNumber, clientType);
        if (outcome === "gone" || appLeft.signal.aborted) return;
        if (outcome === "already-waiting") {
            return res.status(409).json({ error: "A device is already waiting on this code" });
        }
        if (outcome === "no-answer") {
            return res.status(408).json({ error: "Nobody approved the link in time, try again" });
        }
        if (outcome === "denied") {
            return res.status(403).json({ error: "The owner of this code denied the link" });
        }

        // Claim the code atomically so two concurrent /verify requests cannot both
        // mint a key. Codes are single-use: consumed even if minting then fails.
        const claimed = await prisma.deviceLinkCode.updateMany({
            where: { id: linkCode.id, usedAt: null, expiresAt: { gt: new Date(Date.now()) } },
            data: {
                usedAt: new Date(),
                deviceName,
            },
        });
        if (claimed.count !== 1) {
            // The owner may have approved after the code ran out while the request waited.
            const error = Date.now() >= linkCode.expiresAt.getTime() ? "Code expired" : "Code already used";
            return res.status(400).json({ error });
        }

        // Generate an API key for this device. The plaintext value goes back to
        // the device in the response below and is never stored -- the row keeps
        // only a SHA-256 digest.
        // A device that links itself is an installed app: its key has no administrator rights, unless an
        // administrator chose at approval to give them to a desktop app (S27). The approve route decided
        // that the approver may; what can have changed while the request waited is checked again here,
        // against the database: the account must be an administrator now.
        let scope: ApiKeyScope = "app";
        if (adminRights && clientType === MAY_ADMINISTER) {
            const owner = await accountNow(linkCode.userId);
            if (owner && isAdminRequest({ user: owner })) scope = "full";
        }
        // A key that administers says from its first moment in the device list which app holds it.
        const createdApiKey = await createApiKey(linkCode.userId, deviceName, scope, scope === "full" ? client : null);
        if (scope === "full") {
            logger.info(`Device link: key ${createdApiKey.id} of user ${linkCode.userId} was given administrator rights at approval`);
        }
        const apiKey = createdApiKey.key;

        await prisma.deviceLinkCode.update({
            where: { id: linkCode.id },
            data: { apiKeyId: createdApiKey.id },
        });

        res.json({
            success: true,
            apiKey,
            // The key's id, so the device can name its own key later (GET/DELETE /api-keys/current).
            apiKeyId: createdApiKey.id,
            userId: linkCode.userId,
            username: linkCode.user.username,
        });
    } catch (error) {
        logger.error("Verify device link code error:", error);
        res.status(500).json({ error: "Failed to verify device link code" });
    }
});

// POST /device-link/approve/:code - The code's owner lets the waiting device link (requires auth)
router.post("/approve/:code", requireAuthOrToken, async (req, res) => {
    try {
        // Optional (S27): the owner's explicit choice that the waiting device may administer. Only the
        // JSON value `true` asks for it; anything that is not a boolean is a client bug, and is refused
        // before the waiting device is touched.
        const asked: unknown = req.body?.adminRights;
        if (asked !== undefined && typeof asked !== "boolean") {
            return res.status(400).json({ error: "adminRights must be true or false" });
        }
        // Optional (S27): the pairing number the owner was shown. A code holds one request at a time, but
        // not always the same one: the device the owner looked at can have left and another taken its
        // place. With the number, the approval is for the device that was on the page, or for none.
        const seen: unknown = req.body?.pairingNumber;
        if (seen !== undefined && (typeof seen !== "string" || !PAIRING_NUMBER.test(seen))) {
            return res.status(400).json({ error: "pairingNumber must be 4 to 6 digits" });
        }
        const linkCode = await ownedCode(req.params.code, req.user!.id);
        if (!linkCode) {
            return res.status(404).json({ error: "No device is waiting" });
        }
        // Giving the rights is decided on the account as it is now, not on the copy the sign-in keeps.
        const approver = asked === true ? await accountNow(req.user!.id) : null;
        // From here to `approve` nothing waits for anything, so no other request can change who is held.
        if (seen !== undefined && waitingDevice(linkCode.id) !== null && seen !== waitingPairingNumber(linkCode.id)) {
            return res.status(409).json({ error: "Another device is waiting now", code: "WAITING_DEVICE_CHANGED" });
        }
        // Asking for more than this approver may give is not an error: the device is linked as it would
        // have been without the question, and the answer says that the rights were not given. The rights
        // are only ever given to the device whose number the approver named.
        const given =
            approver !== null &&
            seen !== undefined &&
            mayGiveAdminRights({ user: approver, apiKeyScope: req.apiKeyScope }, linkCode.id);
        if (!approve(linkCode.id, given)) {
            return res.status(404).json({ error: "No device is waiting" });
        }
        // A request without the field is answered exactly as before it existed.
        res.json({ success: true, ...(asked === undefined ? {} : { adminRights: given }) });
    } catch (error) {
        logger.error("Approve device link error:", error);
        res.status(500).json({ error: "Failed to approve device" });
    }
});

// POST /device-link/deny/:code - The code's owner refuses the waiting device; the code is gone (requires auth)
router.post("/deny/:code", requireAuthOrToken, async (req, res) => {
    try {
        const linkCode = await ownedCode(req.params.code, req.user!.id);
        if (!linkCode || !deny(linkCode.id)) {
            return res.status(404).json({ error: "No device is waiting" });
        }
        await prisma.deviceLinkCode.deleteMany({ where: { id: linkCode.id } });
        res.json({ success: true });
    } catch (error) {
        logger.error("Deny device link error:", error);
        res.status(500).json({ error: "Failed to deny device" });
    }
});

// GET /device-link/status/:code - Poll for code usage status (requires auth; only the code's owner)
router.get("/status/:code", requireAuthOrToken, async (req, res) => {
    try {
        const { code } = req.params;

        const linkCode = await ownedCode(code, req.user!.id);

        if (!linkCode) {
            return res.status(404).json({ error: "Invalid code" });
        }

        if (new Date() > linkCode.expiresAt && !linkCode.usedAt) {
            return res.json({
                status: "expired",
                expiresAt: linkCode.expiresAt,
            });
        }

        if (linkCode.usedAt) {
            return res.json({
                status: "used",
                usedAt: linkCode.usedAt,
                deviceName: linkCode.deviceName,
            });
        }

        const deviceName = waitingDevice(linkCode.id);
        if (deviceName) {
            const pairingNumber = waitingPairingNumber(linkCode.id);
            return res.json({
                status: "waiting",
                expiresAt: linkCode.expiresAt,
                deviceName,
                ...(pairingNumber ? { pairingNumber } : {}),
                // Only present when this approver could let this device administer (S27), so the page
                // offers the choice exactly when the server would honour it.
                ...(mayGiveAdminRights(req, linkCode.id) ? { canGrantAdminRights: true } : {}),
            });
        }

        res.json({
            status: "pending",
            expiresAt: linkCode.expiresAt,
        });
    } catch (error) {
        logger.error("Check device link status error:", error);
        res.status(500).json({ error: "Failed to check status" });
    }
});

// GET /device-link/devices - List linked devices (requires auth)
router.get("/devices", requireAuthOrToken, async (req, res) => {
    try {
        const userId = req.user!.id;

        res.json(await listApiKeys(userId, "lastUsed"));
    } catch (error) {
        logger.error("Get devices error:", error);
        res.status(500).json({ error: "Failed to get devices" });
    }
});

// DELETE /device-link/devices/:id - Revoke a device (requires auth)
router.delete("/devices/:id", requireAuthOrToken, async (req, res) => {
    try {
        const userId = req.user!.id;
        const { id } = req.params;

        if (!(await revokeApiKey(userId, id))) {
            return res.status(404).json({ error: "Device not found" });
        }

        res.json({ success: true });
    } catch (error) {
        logger.error("Revoke device error:", error);
        res.status(500).json({ error: "Failed to revoke device" });
    }
});

export default router;
