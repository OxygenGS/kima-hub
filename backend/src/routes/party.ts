/** Party mode, host side: every route needs a signed-in host, who sees only their own parties. */

import { Router, Request, Response } from "express";
import { requireAuth } from "../middleware/auth";
import { logger } from "../utils/logger";
import {
    PartyError,
    claimQueuedRequest,
    closeParty,
    createParty,
    decideRequest,
    getCurrentParty,
    rotatePartyToken,
    updatePartySettings,
} from "../services/partyService";

const router = Router();
router.use(requireAuth);

function noStore(res: Response) {
    // The create and rotate replies carry a raw join token.
    res.setHeader("Cache-Control", "private, no-store");
}

function fail(res: Response, error: unknown, what: string) {
    if (error instanceof PartyError) {
        return res.status(error.status).json({ error: error.message, code: error.code });
    }
    logger.error(`[Party] ${what}: ${(error as Error)?.message}`);
    return res.status(500).json({ error: `Failed to ${what}` });
}

const body = (req: Request) => (req.body && typeof req.body === "object" ? req.body : {});

router.post("/", async (req: Request, res: Response) => {
    noStore(res);
    try {
        res.status(201).json(await createParty(req.user!.id, body(req)));
    } catch (error) {
        fail(res, error, "start party");
    }
});

router.get("/current", async (req: Request, res: Response) => {
    noStore(res);
    try {
        res.json(await getCurrentParty(req.user!.id));
    } catch (error) {
        fail(res, error, "load party");
    }
});

router.patch("/:id", async (req: Request, res: Response) => {
    noStore(res);
    try {
        res.json(await updatePartySettings(req.user!.id, req.params.id, body(req)));
    } catch (error) {
        fail(res, error, "update party");
    }
});

router.post("/:id/rotate", async (req: Request, res: Response) => {
    noStore(res);
    try {
        res.json(await rotatePartyToken(req.user!.id, req.params.id));
    } catch (error) {
        fail(res, error, "rotate party link");
    }
});

router.post("/:id/close", async (req: Request, res: Response) => {
    noStore(res);
    try {
        res.json(await closeParty(req.user!.id, req.params.id));
    } catch (error) {
        fail(res, error, "end party");
    }
});

router.post("/:id/requests/:requestId/accept", async (req: Request, res: Response) => {
    noStore(res);
    try {
        res.json(await decideRequest(req.user!.id, req.params.id, req.params.requestId, true));
    } catch (error) {
        fail(res, error, "accept request");
    }
});

router.post("/:id/requests/:requestId/decline", async (req: Request, res: Response) => {
    noStore(res);
    try {
        res.json(await decideRequest(req.user!.id, req.params.id, req.params.requestId, false));
    } catch (error) {
        fail(res, error, "decline request");
    }
});

/** First host tab to claim an accepted request adds it to its queue; later claims get claimed:false. */
router.post("/:id/requests/:requestId/queued", async (req: Request, res: Response) => {
    noStore(res);
    try {
        res.json(await claimQueuedRequest(req.user!.id, req.params.id, req.params.requestId));
    } catch (error) {
        fail(res, error, "mark request queued");
    }
});

export default router;
