// What an installed app asks before trusting its cached lists (services/libraryRevision.ts).

import { Router } from "express";
import { logger } from "../../utils/logger";
import { readLibraryRevision } from "../../services/libraryRevision";

const router = Router();

router.get("/revision", async (_req, res) => {
  try {
    res.set("Cache-Control", "private, no-store");
    res.json({ revision: await readLibraryRevision() });
  } catch (error) {
    logger.error("Get library revision error:", error);
    res.status(500).json({ error: "Failed to read the library revision" });
  }
});

export default router;
