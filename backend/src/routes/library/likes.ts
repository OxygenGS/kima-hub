// Likes on tracks, for the installed apps and the web app. They are the rows a Subsonic client reads
// and writes as "starred" (routes/subsonic/starred.ts): a like set here shows as a star there, and
// the reverse.

import { Router } from "express";
import { prisma } from "../../utils/db";
import { logger } from "../../utils/logger";
import { toAudioFeaturesDTO } from "../../utils/audioFeatures";
import { TRACK_LIST_SELECT } from "../../utils/trackSelects";
import { parseLimit, parseOffset } from "./paging";

const router = Router();

/** Every liked track's id, for showing a filled heart without asking per track. */
router.get("/liked/ids", async (req, res) => {
  try {
    const rows = await prisma.likedTrack.findMany({
      where: { userId: req.user!.id },
      select: { trackId: true },
      orderBy: [{ likedAt: "desc" }, { trackId: "asc" }],
    });
    res.set("Cache-Control", "private, no-store");
    res.json({ ids: rows.map((row) => row.trackId), total: rows.length });
  } catch (error) {
    logger.error("Get liked track ids error:", error);
    res.status(500).json({ error: "Failed to fetch liked tracks" });
  }
});

/** The liked tracks, newest like first, in the shape of `GET /tracks` with `likedAt` added. */
router.get("/liked", async (req, res) => {
  try {
    const userId = req.user!.id;
    const limit = parseLimit(req.query.limit, 100);
    const offset = parseOffset(req.query.offset);

    const [rows, total] = await Promise.all([
      prisma.likedTrack.findMany({
        where: { userId },
        skip: offset,
        take: limit,
        orderBy: [{ likedAt: "desc" }, { trackId: "asc" }],
        select: {
          likedAt: true,
          track: {
            select: {
              ...TRACK_LIST_SELECT,
              album: { include: { artist: { select: { id: true, name: true } } } },
            },
          },
        },
      }),
      prisma.likedTrack.count({ where: { userId } }),
    ]);

    const tracks = rows.map(({ likedAt, track }) => ({
      ...track,
      album: { ...track.album, coverArt: track.album.coverUrl },
      audioFeatures: toAudioFeaturesDTO(track),
      likedAt,
    }));

    res.set("Cache-Control", "private, no-store");
    res.json({ tracks, total, offset, limit });
  } catch (error) {
    logger.error("Get liked tracks error:", error);
    res.status(500).json({ error: "Failed to fetch liked tracks" });
  }
});

/** Likes a track. Liking it again changes nothing and keeps the first moment. */
router.put("/tracks/:id/like", async (req, res) => {
  try {
    const userId = req.user!.id;
    const trackId = req.params.id;
    const track = await prisma.track.findUnique({ where: { id: trackId }, select: { id: true } });
    if (!track) {
      return res.status(404).json({ error: "Track not found" });
    }
    const like = await prisma.likedTrack.upsert({
      where: { userId_trackId: { userId, trackId } },
      create: { userId, trackId },
      update: {},
      select: { likedAt: true },
    });
    res.json({ trackId, liked: true, likedAt: like.likedAt });
  } catch (error) {
    // The track was removed between the check and the write.
    if ((error as { code?: string }).code === "P2003") {
      return res.status(404).json({ error: "Track not found" });
    }
    logger.error("Like track error:", error);
    res.status(500).json({ error: "Failed to like track" });
  }
});

/** Takes the like away. A track that was not liked, or no longer exists, answers the same. */
router.delete("/tracks/:id/like", async (req, res) => {
  try {
    const trackId = req.params.id;
    await prisma.likedTrack.deleteMany({ where: { userId: req.user!.id, trackId } });
    res.json({ trackId, liked: false, likedAt: null });
  } catch (error) {
    logger.error("Unlike track error:", error);
    res.status(500).json({ error: "Failed to unlike track" });
  }
});

export default router;
