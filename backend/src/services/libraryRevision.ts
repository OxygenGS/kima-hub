// The library's revision: a short token an installed app keeps next to its cached lists. A different
// token means the lists may show something else now, and the app reads them again. It is not a change
// feed: it says that something changed, never what.
//
// Two things make the token. A counter, raised by whatever changes a list without changing how many
// things are in it: a scan that added or re-read files, an edit of a name or a picture. And the number
// of artists, albums and tracks, so that anything that adds or removes one (a cleanup, a discovery
// album leaving) changes the token without having to remember to say so.

import crypto from "crypto";
import type { NextFunction, Request, Response } from "express";
import { prisma } from "../utils/db";
import { logger } from "../utils/logger";

const ROW = "default";

/**
 * Say that the library's lists changed. Never throws: the edit that calls this has already
 * happened, and a missed raise only delays an app's refresh.
 */
export async function raiseLibraryRevision(reason: string): Promise<void> {
    try {
        await prisma.libraryRevision.upsert({
            where: { id: ROW },
            create: { id: ROW, edits: 1 },
            update: { edits: { increment: 1 }, changedAt: new Date() },
        });
    } catch (error) {
        logger.warn(`[LibraryRevision] Could not raise the revision after ${reason}:`, error);
    }
}

/** For a route that edits the library: raises the revision once the route has answered with success. */
export function raisesLibraryRevision(reason: string) {
    return (_req: Request, res: Response, next: NextFunction) => {
        res.on("finish", () => {
            if (res.statusCode >= 200 && res.statusCode < 300) void raiseLibraryRevision(reason);
        });
        next();
    };
}

/** The token. Equal tokens mean nothing a list shows was added, removed, rescanned or edited in between. */
export async function readLibraryRevision(): Promise<string> {
    const [row, artists, albums, tracks] = await Promise.all([
        prisma.libraryRevision.findUnique({ where: { id: ROW }, select: { edits: true } }),
        prisma.artist.count(),
        prisma.album.count(),
        prisma.track.count(),
    ]);
    return crypto
        .createHash("sha256")
        .update(`${row?.edits ?? 0}:${artists}:${albums}:${tracks}`)
        .digest("hex")
        .slice(0, 16);
}
