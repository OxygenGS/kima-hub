/**
 * The picture to show: the first non-empty value, so an admin's choice
 * (userCoverUrl / userHeroUrl) wins and an empty override never hides the
 * automatic artwork. Mirrors backend/src/utils/effectiveArtwork.ts.
 */
export function firstArtwork(...values: Array<string | null | undefined>): string | null {
    for (const value of values) {
        if (typeof value === "string" && value.trim() !== "") return value;
    }
    return null;
}
