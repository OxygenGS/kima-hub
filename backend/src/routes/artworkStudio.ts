/**
 * Artwork Studio routes, mounted under /api/enrichment. Admin only; every
 * answer is private and never stored by caches.
 *
 *   POST   /albums/:id/artwork                 raw JPEG/PNG/WebP body, optional ?x=&y=&w=&h= crop
 *   POST   /artists/:id/artwork
 *   GET    /albums/:id/artwork/candidates
 *   GET    /artists/:id/artwork/candidates
 *   GET    /artwork/candidates/:candidateId/preview
 *   POST   /albums/:id/artwork/select          { candidateId, crop? }
 *   POST   /artists/:id/artwork/select
 *   DELETE /albums/:id/artwork                 back to the automatic picture
 *   DELETE /artists/:id/artwork
 */
import { NextFunction, Request, Response, Router, raw } from "express";
import { z } from "zod";
import { requireAdmin, requireAuth, requireAuthOrToken } from "../middleware/auth";
import { logger } from "../utils/logger";
import {
    ArtworkError,
    ArtworkKind,
    listCandidates,
    MAX_UPLOAD_BYTES,
    parseCropQuery,
    previewCandidate,
    resetArtwork,
    selectCandidate,
    storeUserArtwork,
} from "../services/artworkStudio";

const router = Router();

const UPLOAD_TYPES = ["image/jpeg", "image/png", "image/webp"];
const parseUpload = raw({ type: UPLOAD_TYPES, limit: MAX_UPLOAD_BYTES });

function noStore(_req: Request, res: Response, next: NextFunction) {
    res.setHeader("Cache-Control", "private, no-store");
    next();
}

function fail(res: Response, error: unknown, action: string) {
    if (error instanceof ArtworkError) {
        return res.status(error.status).json({ error: error.message });
    }
    logger.error(`[ArtworkStudio] ${action} failed:`, error);
    return res.status(500).json({ error: `Failed to ${action}` });
}

/** Parse the upload only after authorization, and answer parse errors precisely. */
function acceptUpload(req: Request, res: Response, next: NextFunction) {
    const type = (req.headers["content-type"] ?? "").split(";")[0].trim().toLowerCase();
    if (!UPLOAD_TYPES.includes(type)) {
        return res.status(415).json({ error: "Upload a JPEG, PNG or WebP image" });
    }
    parseUpload(req, res, (error?: unknown) => {
        if (error) {
            const tooLarge = (error as { type?: string }).type === "entity.too.large";
            return res.status(tooLarge ? 413 : 400).json({
                error: tooLarge ? "Image exceeds 10 MB" : "Invalid image upload",
            });
        }
        next();
    });
}

const cropSchema = z.object({
    x: z.number().int().min(0),
    y: z.number().int().min(0),
    width: z.number().int().min(1),
    height: z.number().int().min(1),
}).strict();

const selectSchema = z.object({
    candidateId: z.string().regex(/^[a-f0-9]{32}$/),
    crop: cropSchema.optional(),
}).strict();

for (const kind of ["album", "artist"] as ArtworkKind[]) {
    const base = `/${kind}s/:id/artwork`;

    router.post(base, noStore, requireAuth, requireAdmin, acceptUpload, async (req, res) => {
        try {
            const crop = parseCropQuery(req.query as Record<string, unknown>);
            const bytes: unknown = req.body;
            if (!Buffer.isBuffer(bytes) || bytes.length === 0) {
                return res.status(400).json({ error: "Upload a JPEG, PNG or WebP image" });
            }
            const stored = await storeUserArtwork(kind, req.params.id, bytes, crop, { maxBytes: MAX_UPLOAD_BYTES });
            return res.json(stored);
        } catch (error) {
            return fail(res, error, "save artwork");
        }
    });

    router.get(`${base}/candidates`, noStore, requireAuth, requireAdmin, async (req, res) => {
        try {
            return res.json(await listCandidates(req.user!.id, kind, req.params.id));
        } catch (error) {
            return fail(res, error, "find artwork");
        }
    });

    router.post(`${base}/select`, noStore, requireAuth, requireAdmin, async (req, res) => {
        const parsed = selectSchema.safeParse(req.body ?? {});
        if (!parsed.success) {
            return res.status(400).json({ error: "Supply a candidateId and an optional crop" });
        }
        try {
            const stored = await selectCandidate(
                req.user!.id, kind, req.params.id, parsed.data.candidateId, parsed.data.crop,
            );
            return res.json(stored);
        } catch (error) {
            return fail(res, error, "save artwork");
        }
    });

    router.delete(base, noStore, requireAuth, requireAdmin, async (req, res) => {
        try {
            return res.json(await resetArtwork(kind, req.params.id));
        } catch (error) {
            return fail(res, error, "reset artwork");
        }
    });
}

// An <img> cannot send an Authorization header, so the preview also accepts
// the access token in the query, like cover art does. Still admin only, and
// only for the admin who listed the candidate (the Redis key is per user).
router.get("/artwork/candidates/:candidateId/preview", noStore, (req, res, next) => requireAuthOrToken(req, res, next), requireAdmin, async (req, res) => {
    try {
        const jpeg = await previewCandidate(req.user!.id, req.params.candidateId);
        res.setHeader("Content-Type", "image/jpeg");
        res.setHeader("X-Content-Type-Options", "nosniff");
        res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
        return res.send(jpeg);
    } catch (error) {
        return fail(res, error, "preview artwork");
    }
});

export default router;
