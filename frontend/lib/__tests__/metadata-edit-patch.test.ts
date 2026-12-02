import { describe, expect, it } from "vitest";
import { buildMetadataPatch, effectiveGenres, genresPatch, overrideOr, textPatch, yearPatch } from "@/lib/metadataEdit";
import { getAlbumDisplayData, getArtistDisplayData } from "@/hooks/useMetadataDisplay";

const artistBaseline = {
    canonical: { name: "Canonical", bio: "Enriched bio", genres: ["rock", "indie"] },
    override: { name: null, bio: null, genres: null },
};

describe("buildMetadataPatch", () => {
    it("sends only the genres when only the genres were edited", () => {
        const patch = buildMetadataPatch(
            "artist",
            { name: "Canonical", bio: "Enriched bio", genres: ["rock"] },
            artistBaseline,
        );
        expect(patch).toEqual({ genres: ["rock"] });
    });

    it("sends nothing when nothing changed", () => {
        expect(
            buildMetadataPatch("artist", { name: "Canonical", bio: "Enriched bio", genres: ["rock", "indie"] }, artistBaseline),
        ).toEqual({});
        expect(
            buildMetadataPatch(
                "album",
                { title: "Album", year: 1999, genres: ["shoegaze"] },
                { canonical: { title: "Album", year: 1999, genres: ["shoegaze"] }, override: {} },
            ),
        ).toEqual({});
    });

    it("leaves the year alone when only an album's genres change", () => {
        const patch = buildMetadataPatch(
            "album",
            { title: "Album", year: 1999, genres: ["dream pop"] },
            { canonical: { title: "Album", year: 1999, genres: ["shoegaze", "dream pop"] }, override: {} },
        );
        expect(patch).toEqual({ genres: ["dream pop"] });
    });

    it("clears an existing override when the field is emptied or set back to the canonical value", () => {
        const baseline = {
            canonical: { name: "Canonical", bio: "Enriched bio", genres: ["rock"] },
            override: { name: "Custom", bio: "My bio", genres: ["jazz"] },
        };
        expect(buildMetadataPatch("artist", { name: "", bio: "Enriched bio", genres: [] }, baseline)).toEqual({
            name: null,
            bio: null,
            genres: [],
        });
    });

    it("does not send a cleared field that had no override", () => {
        expect(buildMetadataPatch("artist", { name: "  ", bio: "", genres: [] }, artistBaseline)).toEqual({});
    });

    it("sends a track title only for tracks", () => {
        expect(
            buildMetadataPatch("track", { title: "New", genres: ["x"] }, { canonical: { title: "Old" }, override: {} }),
        ).toEqual({ title: "New" });
    });
});

describe("field patches", () => {
    it("trims text and ignores unchanged overrides", () => {
        expect(textPatch({ form: " Custom ", canonical: "Canonical", override: "Custom" })).toBeUndefined();
        expect(textPatch({ form: "Other", canonical: "Canonical", override: "Custom" })).toBe("Other");
    });

    it("treats an emptied year (NaN) as no override", () => {
        expect(yearPatch({ form: Number.NaN, canonical: 1999, override: 2001 })).toBeNull();
        expect(yearPatch({ form: Number.NaN, canonical: 1999, override: null })).toBeUndefined();
        expect(yearPatch({ form: 2005, canonical: 1999, override: null })).toBe(2005);
    });

    it("compares genres case-insensitively against the canonical list", () => {
        expect(genresPatch({ form: ["Indie", "rock"], canonical: ["rock", "indie"], override: null })).toBeUndefined();
        expect(genresPatch({ form: ["rock", "rock", " "], canonical: ["rock", "indie"], override: null })).toEqual(["rock"]);
    });
});

describe("display values", () => {
    it("uses an edited genre list instead of adding it to the enriched genres", () => {
        expect(effectiveGenres(["rock"], ["rock", "indie"])).toEqual(["rock"]);
        expect(effectiveGenres([], ["rock", "indie"])).toEqual(["rock", "indie"]);
        expect(effectiveGenres(null, ["rock"])).toEqual(["rock"]);
        expect(getAlbumDisplayData({ title: "A", genres: ["a", "b"], userGenres: ["b"] }).genres).toEqual(["b"]);
    });

    it("shows the canonical name and bio for a blank override", () => {
        expect(overrideOr("", "Canonical")).toBe("Canonical");
        const display = getArtistDisplayData({ name: "Canonical", displayName: "  ", summary: "Bio", userSummary: "" });
        expect(display.name).toBe("Canonical");
        expect(display.summary).toBe("Bio");
        expect(display.originalName).toBeUndefined();
    });

    it("takes the artist's enriched genres from canonicalGenres when the server sends them", () => {
        const display = getArtistDisplayData({ name: "A", genres: ["rock"], canonicalGenres: ["rock", "indie"], userGenres: ["rock"] });
        expect(display.genres).toEqual(["rock"]);
    });
});
