/**
 * Party mode, guest side: PUBLIC. Holding a join link lets a stranger read the
 * party's name and host username, search playable library tracks, see their
 * covers, and request songs. Nothing here streams audio or exposes a path.
 *
 * 404 unknown token, 410 ended party. Every reply is `private, no-store` so a
 * closed party or rotated link never lingers in a cache.
 */

import { Router, Request, Response, NextFunction } from "express";
import fs from "fs";
import { createRateLimiter } from "../middleware/rateLimiter";
import { GuessLimit } from "../services/users/guessLimits";
import { logger } from "../utils/logger";
import { detectImageFileContentType, getCanonicalCoverFilePath, getLocalImagePath, getResizedImagePath } from "../services/imageStorage";
import {
    GuestParty,
    PartyError,
    createGuestRequest,
    findPartyByToken,
    guestSearch,
    guestView,
    isWellFormedGuestId,
    isWellFormedPartyToken,
    mintGuestId,
    partyHasEnded,
    playableTrackCover,
    validateGuestQuery,
} from "../services/partyService";

export const GUEST_COOKIE = "kima_party_guest";
const GUEST_COOKIE_PATH = "/api/party/join";

/**
 * Wrong join tokens per client address. A token carries 192 random bits, so
 * this is not what keeps it secret; it stops one client probing the table.
 */
export const partyTokenGuesses = new GuessLimit(30, 10 * 60 * 1000);

/**
 * Per-address runaway limits, per minute. Guests at one party often share one
 * public address (the host's Wi-Fi behind NAT), so these are sized for a room
 * of phones polling every 10 s; the per-guest and per-party request caps in
 * partyService are what bound requests.
 */
export const PARTY_RATE_LIMITS = { resolve: 240, search: 120, requests: 60, covers: 600 } as const;

const perMinute = (max: number) => createRateLimiter({ windowMs: 60 * 1000, max });
const resolveLimiter = perMinute(PARTY_RATE_LIMITS.resolve);
const searchLimiter = perMinute(PARTY_RATE_LIMITS.search);
const requestLimiter = perMinute(PARTY_RATE_LIMITS.requests);
const coverLimiter = perMinute(PARTY_RATE_LIMITS.covers);

const router = Router();

interface PartyLocals {
    party: GuestParty;
}

const guessSubject = (req: Request) => `party:${req.ip ?? "unknown"}`;

/** Loads the party for :token into res.locals, or answers 404/410/429. */
async function loadParty(req: Request, res: Response, next: NextFunction) {
    res.setHeader("Cache-Control", "private, no-store");
    try {
        const subject = guessSubject(req);
        if (!partyTokenGuesses.take(subject)) {
            return res.status(429).json({ error: "Too many attempts. Try again later.", code: "TOO_MANY_GUESSES" });
        }
        const token = req.params.token;
        const party = isWellFormedPartyToken(token) ? await findPartyByToken(token) : null;
        if (!party) return res.status(404).json({ error: "Party not found", code: "NOT_FOUND" });
        // A real token is no wrong guess.
        partyTokenGuesses.giveBack(subject);
        if (partyHasEnded(party)) return res.status(410).json({ error: "This party has ended", code: "ENDED" });
        (res.locals as PartyLocals).party = party;
        next();
    } catch (error) {
        logger.error(`[PartyJoin] Lookup failed: ${(error as Error)?.message}`);
        res.status(500).json({ error: "Failed to load party" });
    }
}

function readCookie(req: Request, name: string): string | null {
    const header = req.headers.cookie;
    if (!header) return null;
    for (const part of header.split(";")) {
        const eq = part.indexOf("=");
        if (eq < 0) continue;
        if (part.slice(0, eq).trim() === name) return part.slice(eq + 1).trim();
    }
    return null;
}

/** The caller's guest id from its cookie, minting and setting one when absent or malformed. */
function ensureGuestId(req: Request, res: Response, party: GuestParty): string {
    const existing = readCookie(req, GUEST_COOKIE);
    if (isWellFormedGuestId(existing)) return existing;
    const guestId = mintGuestId();
    const maxAge = Math.max(60_000, party.expiresAt.getTime() - Date.now());
    res.cookie(GUEST_COOKIE, guestId, {
        httpOnly: true,
        sameSite: "lax",
        // Same rule as the session cookie in index.ts.
        secure: process.env.SECURE_COOKIES === "true",
        path: GUEST_COOKIE_PATH,
        maxAge,
    });
    return guestId;
}

function fail(res: Response, error: unknown, what: string) {
    if (error instanceof PartyError) {
        return res.status(error.status).json({ error: error.message, code: error.code });
    }
    logger.error(`[PartyJoin] ${what}: ${(error as Error)?.message}`);
    return res.status(500).json({ error: `Failed to ${what}` });
}

router.get("/:token", resolveLimiter, loadParty, async (req: Request, res: Response) => {
    try {
        const { party } = res.locals as PartyLocals;
        const guestId = ensureGuestId(req, res, party);
        res.json(await guestView(party, guestId));
    } catch (error) {
        fail(res, error, "load party");
    }
});

router.get("/:token/search", searchLimiter, loadParty, async (req: Request, res: Response) => {
    try {
        const query = validateGuestQuery(req.query.q);
        res.json({ tracks: await guestSearch(req.params.token, query) });
    } catch (error) {
        fail(res, error, "search");
    }
});

router.post("/:token/requests", requestLimiter, loadParty, async (req: Request, res: Response) => {
    try {
        const { party } = res.locals as PartyLocals;
        const guestId = ensureGuestId(req, res, party);
        const input = req.body && typeof req.body === "object" ? req.body : {};
        const result = await createGuestRequest(party, guestId, input);
        res.status(result.created ? 201 : 200).json({ id: result.id, status: result.status });
    } catch (error) {
        fail(res, error, "request song");
    }
});

/** The album cover of a playable library track, never any other stored image. */
router.get("/:token/cover/:trackId", coverLimiter, loadParty, async (req: Request, res: Response) => {
    try {
        const coverId = await playableTrackCover(req.params.trackId);
        const localPath = coverId ? getLocalImagePath(coverId) : null;
        if (!coverId || !localPath) return res.status(404).json({ error: "Cover not found" });

        const width = typeof req.query.size === "string" ? parseInt(req.query.size, 10) : 0;
        if (width >= 16 && width <= 2048) {
            const resizedPath = getResizedImagePath(coverId, width);
            const safeResizedPath = resizedPath ? getCanonicalCoverFilePath(resizedPath) : null;
            if (safeResizedPath) {
                try {
                    await fs.promises.access(safeResizedPath, fs.constants.R_OK);
                    res.setHeader("Content-Type", "image/jpeg");
                    return res.sendFile(safeResizedPath);
                } catch {
                    // No readable resized copy yet: serve the original.
                }
            }
        }
        // Originals can be PNG/WebP (e.g. embedded artwork); resized copies above are always JPEG.
        res.setHeader("Content-Type", (await detectImageFileContentType(localPath).catch(() => null)) ?? "image/jpeg");
        return res.sendFile(localPath);
    } catch (error) {
        fail(res, error, "load cover");
    }
});

export default router;
