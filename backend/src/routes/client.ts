/**
 * What an installed app (Android, desktop) reads before anything else.
 *
 * GET /api/client/info is public: an app has to recognise a Kima Hub server, and learn whether it can
 * work with it, before anybody has signed in. It says nothing that /api/health (the version) and
 * /api/branding (the name) do not already say without a sign-in.
 *
 * GET /api/client/bootstrap needs a sign-in and answers, in one request, what an app would otherwise
 * collect at every start from /auth/me, /settings, /system/features and /playback-state/limit.
 *
 * Both are part of the client contract (contracts/apiLevel.ts): fields are added, never renamed or removed.
 */
import { Router } from "express";
import { requireAuth } from "../middleware/auth";
import { isAdminRequest } from "../middleware/adminRequest";
import { asyncHandler } from "../middleware/asyncHandler";
import { prisma } from "../utils/db";
import { APP_VERSION } from "../config";
import { CLIENT_API_LEVEL, CLIENT_PRODUCT, MIN_CLIENT_API_LEVEL } from "../contracts/apiLevel";
import { featureDetection } from "../services/featureDetection";
import { getApiKey } from "../services/users/apiKeyStore";
import { isLidarrConfigured } from "../services/lidarrClient";
import { getSystemSettings } from "../utils/systemSettings";
import { DEFAULTS as BRANDING_DEFAULTS } from "./branding";
import { queueLimit } from "./playbackState";

const router = Router();

const server = () => ({
    product: CLIENT_PRODUCT,
    version: APP_VERSION,
    apiLevel: CLIENT_API_LEVEL,
    minClientApiLevel: MIN_CLIENT_API_LEVEL,
});

router.get("/info", asyncHandler(async (_req, res) => {
    const branding = await prisma.brandingSettings.findUnique({
        where: { id: "default" },
        select: { name: true },
    });
    res.set("Cache-Control", "no-store");
    res.json({
        ...server(),
        instanceName: branding?.name ?? BRANDING_DEFAULTS.name,
        // How a device can sign in: by a link code its owner approves, or by password (then exchanged for a key).
        signIn: { deviceLink: true, password: true },
    });
}));

router.get("/bootstrap", requireAuth, asyncHandler(async (req, res) => {
    const userId = req.user!.id;
    const [user, settings, features, maxQueueLength, apiKey, systemSettings] = await Promise.all([
        prisma.user.findUnique({
            where: { id: userId },
            select: { id: true, username: true, role: true, canRequestAlbums: true, canDownloadTracks: true, canKeepOffline: true },
        }),
        prisma.userSettings.findUnique({
            where: { userId },
            select: { language: true, playbackQuality: true },
        }),
        featureDetection.getFeatures(),
        queueLimit(),
        req.apiKeyId ? getApiKey(userId, req.apiKeyId) : Promise.resolve(null),
        getSystemSettings(),
    ]);
    if (!user) {
        res.status(401).json({ error: "Not authenticated" });
        return;
    }

    const admin = user.role === "admin";
    res.set("Cache-Control", "private, no-store");
    res.json({
        ...server(),
        user: { id: user.id, username: user.username, role: user.role },
        // What this account may do right now, as the server itself decides it (requireAdmin,
        // requireMusicPermission): an administrator may do everything. Read from the database on
        // every call, so a change by an administrator shows at the app's next start.
        permissions: {
            // False for an administrator's own app key: the server refuses it administrator routes.
            admin: admin && isAdminRequest(req),
            requestAlbums: admin || user.canRequestAlbums,
            downloadTracks: admin || user.canDownloadTracks,
            // Keeping music on the device for listening without a connection. A rule the app
            // follows, not one the server can enforce: whoever may stream can keep the bytes.
            keepOffline: admin || user.canKeepOffline,
        },
        // The key this request is signed in with; null for any other credential.
        apiKey,
        // No settings row yet reads as the defaults a new row would get; nothing is created here.
        settings: {
            language: settings?.language ?? null,
            playbackQuality: settings?.playbackQuality ?? "original",
        },
        // Optional features this server offers at the moment. A name that is absent or false means
        // "do not show it". New names are added as the contract grows; apps ignore names they do not know.
        capabilities: {
            audiobooks: features.audiobookshelfEnabled,
            // Casting is part of every server and has no switch; any account may cast. Whether a
            // speaker is in reach is the answer of GET /api/cast/devices, not a capability.
            cast: true,
            // Discover Weekly can be read by every account; whether it holds anything is in its own answer.
            discover: true,
            likes: true,
            lyrics: true,
            notifications: true,
            playbackPosition: true,
            podcasts: true,
            // Release Radar reads Lidarr's calendar: without a configured Lidarr its lists are always empty.
            releaseRadar: isLidarrConfigured(systemSettings),
            vibe: features.vibeEmbeddings,
        },
        limits: { maxQueueLength },
    });
}));

export default router;
