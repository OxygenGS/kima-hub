/**
 * Which picture to show for an album or artist. An admin's choice
 * (userCoverUrl / userHeroUrl) wins over the automatic one; an empty string
 * counts as "no choice", so a cleared form field never hides the automatic art.
 */

function present(value: string | null | undefined): string | null {
    return typeof value === "string" && value.trim() !== "" ? value : null;
}

export function effectiveAlbumCover(
    album: { coverUrl?: string | null; userCoverUrl?: string | null } | null | undefined,
): string | null {
    if (!album) return null;
    return present(album.userCoverUrl) ?? present(album.coverUrl);
}

export function effectiveArtistHero(
    artist: { heroUrl?: string | null; userHeroUrl?: string | null } | null | undefined,
): string | null {
    if (!artist) return null;
    return present(artist.userHeroUrl) ?? present(artist.heroUrl);
}

/**
 * Prisma filter: albums whose EFFECTIVE cover equals `value`. Used to check a
 * shared link's cover without loading every row.
 */
export function albumEffectiveCoverWhere(value: string) {
    return {
        OR: [
            { userCoverUrl: value },
            {
                AND: [
                    { OR: [{ userCoverUrl: null }, { userCoverUrl: "" }] },
                    { coverUrl: value },
                ],
            },
        ],
    };
}
