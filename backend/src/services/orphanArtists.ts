import type { PrismaClient } from "@prisma/client";

export interface RemovedArtist {
    id: string;
    name: string;
}

/**
 * Removes the artists that have no album, safely beside a running scan.
 *
 * A scan makes an artist first and its album a moment later. Deleting an artist
 * also deletes its albums and their tracks, so "find the artists without an
 * album, then delete them" as two separate steps can take an album that was
 * written in between. Here the artists are locked first, which makes an album
 * insert for one of them wait, and the "no album" test is repeated inside the
 * delete itself, which sees every album committed before the lock was won.
 */
export async function removeArtistsWithoutAlbums(
    db: PrismaClient
): Promise<RemovedArtist[]> {
    return db.$transaction(async (tx) => {
        const locked = await tx.$queryRaw<{ id: string }[]>`
            SELECT a.id FROM "Artist" a
            WHERE NOT EXISTS (SELECT 1 FROM "Album" al WHERE al."artistId" = a.id)
            ORDER BY a.id
            FOR UPDATE OF a`;
        if (locked.length === 0) return [];

        return tx.$queryRaw<RemovedArtist[]>`
            DELETE FROM "Artist" a
            WHERE a.id = ANY(${locked.map((row) => row.id)}::text[])
              AND NOT EXISTS (SELECT 1 FROM "Album" al WHERE al."artistId" = a.id)
            RETURNING a.id, a.name`;
    });
}

/**
 * True when a write failed because the artist it points at was removed in the
 * meantime (by a cleanup that found it without albums). The file is fine; the
 * same work done again makes the artist anew.
 */
export function isArtistGoneError(error: unknown): boolean {
    const e = error as { code?: string; meta?: unknown; message?: string } | null;
    if (!e || typeof e !== "object") return false;
    if (e.code !== "P2003") return false;
    const detail = `${JSON.stringify(e.meta ?? {})} ${e.message ?? ""}`;
    return detail.includes("artistId");
}
