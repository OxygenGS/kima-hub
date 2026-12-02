import { albumEffectiveCoverWhere, effectiveAlbumCover, effectiveArtistHero } from "../effectiveArtwork";

describe("effective artwork", () => {
    it("prefers the admin's choice", () => {
        expect(effectiveAlbumCover({ coverUrl: "a", userCoverUrl: "u" })).toBe("u");
        expect(effectiveArtistHero({ heroUrl: "a", userHeroUrl: "u" })).toBe("u");
    });

    it("treats an empty or blank choice as no choice", () => {
        expect(effectiveAlbumCover({ coverUrl: "a", userCoverUrl: "" })).toBe("a");
        expect(effectiveAlbumCover({ coverUrl: "a", userCoverUrl: "   " })).toBe("a");
        expect(effectiveArtistHero({ heroUrl: "a", userHeroUrl: null })).toBe("a");
        expect(effectiveArtistHero({ heroUrl: "a" })).toBe("a");
    });

    it("answers null when there is nothing to show", () => {
        expect(effectiveAlbumCover(null)).toBeNull();
        expect(effectiveAlbumCover({ coverUrl: "", userCoverUrl: null })).toBeNull();
        expect(effectiveArtistHero(undefined)).toBeNull();
        expect(effectiveArtistHero({ heroUrl: null, userHeroUrl: "" })).toBeNull();
    });

    it("builds a filter that matches only the effective cover", () => {
        expect(albumEffectiveCoverWhere("native:x.jpg")).toEqual({
            OR: [
                { userCoverUrl: "native:x.jpg" },
                {
                    AND: [
                        { OR: [{ userCoverUrl: null }, { userCoverUrl: "" }] },
                        { coverUrl: "native:x.jpg" },
                    ],
                },
            ],
        });
    });
});
