import { Router } from "express";
import { requireAuthOrToken } from "../../middleware/auth";
import { apiLimiter } from "../../middleware/rateLimiter";

import scanRouter from "./scan";
import artistsRouter from "./artists";
import artistOverviewRouter from "./artistOverview";
import albumsRouter from "./albums";
import tracksRouter from "./tracks";
import likesRouter from "./likes";
import streamingRouter from "./streaming";
import coverArtRouter from "./coverArt";
import backfillRouter from "./backfill";
import waveformRouter from "./waveform";
import doctorRouter from "./doctor";
import revisionRouter from "./revision";

const router = Router();

// All routes require auth (session or API key)
router.use(requireAuthOrToken);

// Apply API rate limiter to routes that need it
// Skip rate limiting for high-traffic endpoints (cover-art, streaming)
router.use((req, res, next) => {
  if (req.path.startsWith("/cover-art")) {
    return next();
  }
  if (req.path.endsWith("/stream")) {   // final segment only (matches stream routes; not /tracks/stream_x)
    return next();
  }
  return apiLimiter(req, res, next);
});

router.use(revisionRouter);
router.use(scanRouter);
router.use(artistOverviewRouter);
router.use(artistsRouter);
router.use(albumsRouter);
router.use(likesRouter);
router.use(tracksRouter);
router.use(streamingRouter);
router.use(coverArtRouter);
router.use(backfillRouter);
router.use(waveformRouter);
router.use(doctorRouter);

export default router;
