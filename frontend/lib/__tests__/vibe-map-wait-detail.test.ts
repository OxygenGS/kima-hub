import { describe, expect, it } from "vitest";
import { mapWaitDetail } from "@/features/vibe/mapWaitDetail";

describe("mapWaitDetail", () => {
    it("counts the analysed tracks while the library is still being analysed", () => {
        expect(mapWaitDetail("nl", { settled: 1234, total: 7000, artistsOwed: 0 })).toBe(
            "1.234 van 7.000 nummers geanalyseerd. De kaart verschijnt zodra elk nummer klaar is.",
        );
    });

    it("names the artists still owed their genres", () => {
        expect(mapWaitDetail("en", { settled: 10, total: 10, artistsOwed: 3 })).toBe(
            "Waiting for genres of 3 artists. The map appears when every track is done.",
        );
    });

    it("says the map is being drawn once every input is settled", () => {
        expect(mapWaitDetail("en", { settled: 10, total: 10, artistsOwed: 0 })).toBe(
            "Everything is analysed; drawing the map now.",
        );
    });

    it("falls back to the general note when progress is unknown", () => {
        expect(mapWaitDetail("en", null)).toBe("Building the map. Large libraries take a few minutes.");
        expect(mapWaitDetail("en", { settled: 0, total: 0, artistsOwed: 0 })).toBe(
            "Building the map. Large libraries take a few minutes.",
        );
    });
});
