import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

// The hero title rows that host these triggers have no `group` ancestor, so a
// `group-hover` reveal leaves the buttons invisible (and unreachable on touch).
const TRIGGERS = ["components/MetadataEditor.tsx", "features/artwork/ArtworkStudio.tsx"];

describe("metadata and artwork triggers", () => {
    for (const file of TRIGGERS) {
        it(`${file} keeps its open button visible without hover`, () => {
            const source = readFileSync(resolve(__dirname, "../..", file), "utf8");
            expect(source).not.toMatch(/opacity-0 group-hover:opacity-100/);
        });
    }
});

describe("stored image ids in the metadata editor", () => {
    it("treats native: ids as internal stored images", async () => {
        const { isStoredImage } = await import("@/components/MetadataEditor");
        expect(isStoredImage("native:artists/abc.jpg")).toBe(true);
        expect(isStoredImage(" native:user/albums/x-1.jpg")).toBe(true);
        expect(isStoredImage("https://example.org/a.jpg")).toBe(false);
        expect(isStoredImage("")).toBe(false);
        expect(isStoredImage(undefined)).toBe(false);
    });
});
