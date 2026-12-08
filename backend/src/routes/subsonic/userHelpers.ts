import { Request, Response } from "express";
import { subsonicError, SubsonicError } from "../../utils/subsonicResponse";
import { prisma } from "../../utils/db";
import { logger } from "../../utils/logger";
import { isAdminRequest } from "../../middleware/adminRequest";

/**
 * True, writing nothing, when the caller is an admin; otherwise writes the
 * Subsonic "Admin privileges required" error and returns false. Compose with
 * `&&` for routes that also allow a self-operation. The Express `requireAdmin`
 * middleware does not fit `wrap()`, which takes two arguments.
 */
export function requireSubsonicAdmin(req: Request, res: Response): boolean {
    if (!isAdminRequest(req)) {
        subsonicError(req, res, SubsonicError.NOT_AUTHORIZED, "Admin privileges required");
        return false;
    }
    return true;
}

/**
 * Subsonic downloads must use the persisted role and permissions, never
 * an authentication claim. Its protocol requires HTTP-200 error envelopes.
 */
export async function requireSubsonicDownloadRight(req: Request, res: Response): Promise<boolean> {
    if (!req.user?.id) {
        subsonicError(req, res, SubsonicError.WRONG_CREDENTIALS, "Authentication required");
        return false;
    }
    try {
        const user = await prisma.user.findUnique({
            where: { id: req.user.id },
            select: { role: true, canDownloadTracks: true },
        });
        if (!user) {
            subsonicError(req, res, SubsonicError.WRONG_CREDENTIALS, "User not found");
            return false;
        }
        if (user.role !== "admin" && !user.canDownloadTracks) {
            subsonicError(req, res, SubsonicError.NOT_AUTHORIZED, "Download permission required");
            return false;
        }
        return true;
    } catch (error) {
        logger.error("[Subsonic] Download permission lookup failed", error);
        subsonicError(req, res, SubsonicError.GENERIC, "Permission check failed");
        return false;
    }
}

export function mapSubsonicUser(user: { username: string; role: string; canDownloadTracks: boolean }) {
    return {
        "@_username": user.username,
        "@_scrobblingEnabled": true,
        "@_adminRole": user.role === "admin",
        "@_settingsRole": true,
        "@_downloadRole": user.role === "admin" || user.canDownloadTracks,
        "@_uploadRole": false,
        "@_playlistRole": true,
        "@_coverArtRole": false,
        "@_commentRole": false,
        "@_podcastRole": false,
        "@_streamRole": true,
        "@_jukeboxRole": false,
        "@_shareRole": false,
        folder: [1],
    };
}

export function decodeSubsonicPassword(raw: string): string {
    if (raw.startsWith("enc:")) {
        const hex = raw.slice(4);
        if (/^[0-9a-fA-F]+$/.test(hex) && hex.length % 2 === 0) {
            return Buffer.from(hex, "hex").toString("utf8");
        }
    }
    return raw;
}