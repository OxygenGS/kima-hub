import { describe, expect, it } from "vitest";
import {
    cropStyle,
    cropToSend,
    initialCrop,
    MIN_CROP,
    minEdge,
    moveCrop,
    normalizeCrop,
    resizeCrop,
    scaleCrop,
    scaleToSource,
} from "@/features/artwork/cropMath";
import { firstArtwork } from "@/lib/effectiveArtwork";

const landscape = { width: 1600, height: 900 };

describe("artwork crop math", () => {
    it("starts with the largest centred square for albums and the whole image when free", () => {
        expect(initialCrop(landscape, 1)).toEqual({ x: 350, y: 0, width: 900, height: 900 });
        expect(initialCrop({ width: 600, height: 1000 }, 1)).toEqual({ x: 0, y: 200, width: 600, height: 600 });
        expect(initialCrop(landscape, null)).toEqual({ x: 0, y: 0, width: 1600, height: 900 });
        expect(initialCrop({ width: 1000, height: 1000 }, 16 / 9)).toEqual({ x: 0, y: 218, width: 1000, height: 563 });
    });

    it("normalizes to whole pixels inside the image, the minimum size and the aspect", () => {
        expect(normalizeCrop({ x: -20.4, y: 10.6, width: 50, height: 50 }, landscape, 1))
            .toEqual({ x: 0, y: 11, width: MIN_CROP, height: MIN_CROP });
        expect(normalizeCrop({ x: 1500, y: 800, width: 400, height: 300 }, landscape, null))
            .toEqual({ x: 1200, y: 600, width: 400, height: 300 });
        expect(normalizeCrop({ x: 0, y: 0, width: 5000, height: 5000 }, landscape, 1))
            .toEqual({ x: 0, y: 0, width: 900, height: 900 });
        // An image smaller than the minimum can only be used whole.
        expect(minEdge({ width: 150, height: 120 })).toBe(120);
    });

    it("moves without leaving the image", () => {
        const rect = { x: 100, y: 100, width: 400, height: 400 };
        expect(moveCrop(rect, 50.4, -30, landscape)).toEqual({ x: 150, y: 70, width: 400, height: 400 });
        expect(moveCrop(rect, 5000, 5000, landscape)).toEqual({ x: 1200, y: 500, width: 400, height: 400 });
        expect(moveCrop(rect, -5000, -5000, landscape)).toEqual({ x: 0, y: 0, width: 400, height: 400 });
    });

    it("resizes from the corner, keeps a square square and refuses to go below the minimum", () => {
        const rect = { x: 100, y: 100, width: 400, height: 400 };
        expect(resizeCrop(rect, 100, 20, landscape, 1)).toEqual({ x: 100, y: 100, width: 500, height: 500 });
        expect(resizeCrop(rect, 5000, 0, landscape, 1)).toEqual({ x: 100, y: 100, width: 800, height: 800 });
        expect(resizeCrop(rect, -1000, -1000, landscape, null)).toEqual({ x: 100, y: 100, width: MIN_CROP, height: MIN_CROP });
        expect(resizeCrop(rect, 300, -50, landscape, null)).toEqual({ x: 100, y: 100, width: 700, height: 350 });
    });

    it("scales around the centre for keyboard + and -", () => {
        const rect = { x: 400, y: 200, width: 400, height: 400 };
        expect(scaleCrop(rect, 100, landscape, 1)).toEqual({ x: 350, y: 150, width: 500, height: 500 });
        expect(scaleCrop(rect, -1000, landscape, 1)).toEqual({ x: 500, y: 300, width: MIN_CROP, height: MIN_CROP });
    });

    it("maps a crop made on a preview onto the full-size image", () => {
        expect(scaleToSource({ x: 50, y: 50, width: 250, height: 250 }, { width: 500, height: 500 }, { width: 1000, height: 1000 }))
            .toEqual({ x: 100, y: 100, width: 500, height: 500 });
    });

    it("only sends crops the server accepts", () => {
        expect(cropToSend({ x: 0, y: 0, width: 1600, height: 900 }, landscape)).toBeUndefined();
        expect(cropToSend({ x: 350, y: 0, width: 900, height: 900 }, landscape)).toEqual({ x: 350, y: 0, width: 900, height: 900 });
        expect(cropToSend({ x: 0, y: 0, width: 150, height: 150 }, { width: 150, height: 150 })).toBeUndefined();
        expect(cropToSend({ x: 1500, y: 0, width: 300, height: 300 }, landscape)).toBeUndefined();
    });

    it("positions the box in percentages", () => {
        expect(cropStyle({ x: 400, y: 0, width: 800, height: 450 }, landscape))
            .toEqual({ left: "25%", top: "0%", width: "50%", height: "50%" });
    });
});

describe("firstArtwork", () => {
    it("prefers the first non-empty value", () => {
        expect(firstArtwork("native:user/albums/a-1.jpg", "native:albums/a.jpg")).toBe("native:user/albums/a-1.jpg");
        expect(firstArtwork("", "  ", null, undefined, "native:albums/a.jpg")).toBe("native:albums/a.jpg");
        expect(firstArtwork(null, undefined)).toBeNull();
    });
});
