import { Router } from "express";
import { logger } from "../utils/logger";
import { requireAuth } from "../middleware/auth";
import { prisma } from "../utils/db";
import { z } from "zod";
import { recordPlay } from "../services/playRecording";

const router = Router();

router.use(requireAuth);

const playSchema = z.object({
    trackId: z.string(),
    // Seconds actually heard. Clients that do not send it record no play, since
    // they cannot know whether it counts.
    secondsListened: z.number().min(0).max(24 * 60 * 60).default(0),
    // When it was heard, for a client that reports later (an app that was offline). Left out: now.
    playedAt: z.iso.datetime({ offset: true }).optional(),
});

/** A report may be this old. Older than that it is not a listening history any more, but an import. */
const OLDEST_LATE_REPORT_MS = 366 * 24 * 60 * 60 * 1000;
/** A phone's clock may run this far ahead of the server's before its time is not believed. */
const CLOCK_SLACK_MS = 5 * 60 * 1000;

/**
 * The moment a late report says the track was heard, or undefined for "now". A time in the future
 * is a wrong clock and counts as now; one too long ago is refused (null).
 */
export function reportedPlayTime(playedAt: string | undefined, now: number = Date.now()): Date | undefined | null {
    if (playedAt === undefined) return undefined;
    const at = Date.parse(playedAt);
    if (!Number.isFinite(at) || at < now - OLDEST_LATE_REPORT_MS) return null;
    if (at > now + CLOCK_SLACK_MS) return undefined;
    return new Date(Math.min(at, now));
}

// POST /plays
router.post("/", async (req, res) => {
    try {
        const userId = req.user!.id;
        const { trackId, secondsListened, playedAt } = playSchema.parse(req.body);

        const at = reportedPlayTime(playedAt);
        if (at === null) {
            return res.status(400).json({ error: "Invalid request", details: [{ path: ["playedAt"], message: "Too long ago" }] });
        }

        // A second report of the same listen, sent again because the first answer was lost, falls
        // inside the play's own duplicate window and is not counted twice.
        const outcome = await recordPlay({ userId, trackId, secondsListened, ...(at ? { playedAt: at } : {}) });

        if (!outcome.recorded && outcome.reason === "unknown-track") {
            return res.status(404).json({ error: "Track not found" });
        }

        // Not qualifying is a normal outcome, not a failure: the client reports
        // progress and the server decides. Say which way it went so a client can
        // stop asking.
        res.json(outcome);
    } catch (error) {
        if (error instanceof z.ZodError) {
            return res
                .status(400)
                .json({ error: "Invalid request", details: error.issues });
        }
        logger.error("Create play error:", error);
        res.status(500).json({ error: "Failed to log play" });
    }
});

// GET /plays (recent plays for user)
router.get("/", async (req, res) => {
    try {
        const userId = req.user!.id;
        const { limit = "50" } = req.query;

        const plays = await prisma.play.findMany({
            where: { userId },
            orderBy: { playedAt: "desc" },
            take: Math.min(Math.max(parseInt(limit as string, 10) || 50, 1), 200),
            include: {
                track: {
                    include: {
                        album: {
                            include: {
                                artist: {
                                    select: {
                                        id: true,
                                        name: true,
                                        mbid: true,
                                    },
                                },
                            },
                        },
                    },
                },
            },
        });

        res.json(plays);
    } catch (error) {
        logger.error("Get plays error:", error);
        res.status(500).json({ error: "Failed to get plays" });
    }
});

export default router;
