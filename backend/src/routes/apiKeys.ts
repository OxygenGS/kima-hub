import { Router } from "express";
import { logger } from "../utils/logger";
import { requireAuth } from "../middleware/auth";
import { createApiKey, getApiKey, listApiKeys, parseClientHeader, revokeApiKey } from "../services/users/apiKeyStore";

const router = Router();

router.use(requireAuth);

router.post("/", async (req, res) => {
    try {
        const { deviceName } = req.body;

        if (!deviceName || deviceName.trim().length === 0) {
            return res.status(400).json({ error: "Device name is required" });
        }

        const userId = req.user!.id;

        // The plaintext key is returned once, in the response below, and is
        // never returned again -- the row keeps a SHA-256 digest and an
        // authenticated-encrypted copy for standard salted-token clients.
        // createApiKey owns both so no endpoint handles raw storage.
        // A key made by hand in Settings has the rights of its account. A key an installed app asks
        // for itself (it says what it is, or asks for the narrow scope) never has administrator
        // rights; neither does a key made with such a key, or it could make itself a stronger one.
        const forAnApp =
            req.body.scope === "app" ||
            req.apiKeyScope === "app" ||
            parseClientHeader(req.headers["x-kima-client"]) !== null;
        const apiKey = await createApiKey(userId, deviceName.trim(), forAnApp ? "app" : "full");

        logger.debug(`API key created for user ${userId}: ${deviceName}`);

        res.status(201).json({
            // The key's id, so the client that keeps the key can name it later.
            id: apiKey.id,
            apiKey: apiKey.key,
            name: apiKey.name,
            createdAt: apiKey.createdAt,
            message:
                "API key created successfully. Save this key - you won't see it again!",
        });
    } catch (error) {
        logger.error("Create API key error:", error);
        res.status(500).json({ error: "Failed to create API key" });
    }
});

router.get("/", async (req, res) => {
    try {
        const userId = req.user!.id;

        res.json({ apiKeys: await listApiKeys(userId) });
    } catch (error) {
        logger.error("List API keys error:", error);
        res.status(500).json({ error: "Failed to list API keys" });
    }
});

const NOT_A_KEY_REQUEST = { error: "This request is not signed in with an API key", code: "NOT_AN_API_KEY" };

// GET /api-keys/current - the key this request is signed in with
router.get("/current", async (req, res) => {
    try {
        if (!req.apiKeyId) return res.status(404).json(NOT_A_KEY_REQUEST);
        const key = await getApiKey(req.user!.id, req.apiKeyId);
        if (!key) return res.status(404).json(NOT_A_KEY_REQUEST);
        res.json(key);
    } catch (error) {
        logger.error("Get current API key error:", error);
        res.status(500).json({ error: "Failed to read API key" });
    }
});

// DELETE /api-keys/current - a device signs out by removing its own key.
// Registered before /:id so "current" is never read as a key id.
router.delete("/current", async (req, res) => {
    try {
        if (!req.apiKeyId) return res.status(404).json(NOT_A_KEY_REQUEST);
        if (!(await revokeApiKey(req.user!.id, req.apiKeyId))) {
            return res.status(404).json(NOT_A_KEY_REQUEST);
        }
        logger.debug(`API key ${req.apiKeyId} removed by its own device for user ${req.user!.id}`);
        res.json({ success: true });
    } catch (error) {
        logger.error("Delete current API key error:", error);
        res.status(500).json({ error: "Failed to revoke API key" });
    }
});

router.delete("/:id", async (req, res) => {
    try {
        const userId = req.user!.id;
        const keyId = req.params.id;

        if (!(await revokeApiKey(userId, keyId))) {
            return res
                .status(404)
                .json({ error: "API key not found or already deleted" });
        }

        logger.debug(`API key ${keyId} revoked by user ${userId}`);

        res.json({ message: "API key revoked successfully" });
    } catch (error) {
        logger.error("Delete API key error:", error);
        res.status(500).json({ error: "Failed to revoke API key" });
    }
});

export default router;
