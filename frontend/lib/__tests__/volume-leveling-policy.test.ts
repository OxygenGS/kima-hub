import { afterEach, describe, expect, it, vi } from "vitest";
import { levelingGain, readLoudness, streamTrackId, supportsVolumeLeveling } from "../volume-leveling-policy";

const db = (gain: number) => 20 * Math.log10(gain);

describe("volume leveling policy", () => {
    afterEach(() => vi.unstubAllGlobals());

    it("lowers loud tracks toward the target and never boosts", () => {
        expect(db(levelingGain(-10))).toBeCloseTo(-6);
        expect(db(levelingGain(-8, -14))).toBeCloseTo(-6);
        expect(levelingGain(-16)).toBe(1);
        expect(levelingGain(-23)).toBe(1);
    });

    it("caps the cut and treats unknown loudness as unchanged", () => {
        expect(db(levelingGain(2))).toBeCloseTo(-12);
        expect(db(levelingGain(2, -16, 6))).toBeCloseTo(-6);
        expect(levelingGain(-4, -16, -3)).toBe(1);
        for (const value of [null, NaN, Infinity, -Infinity]) expect(levelingGain(value)).toBe(1);
        const gain = levelingGain(0);
        expect(gain).toBeGreaterThan(0);
        expect(gain).toBeLessThanOrEqual(1);
    });

    it("finds the library track id only in a Kima music stream URL", () => {
        expect(streamTrackId("http://x.com/api/library/tracks/abc123/stream?token=t")).toBe("abc123");
        expect(streamTrackId("/api/library/tracks/a%20b/stream")).toBe("a b");
        expect(streamTrackId("http://x.com/api/library/tracks/abc123/stream/extra")).toBeNull();
        expect(streamTrackId("http://x.com/api/podcasts/1/episodes/2/stream")).toBeNull();
        expect(streamTrackId("")).toBeNull();
        expect(streamTrackId(null)).toBeNull();
    });

    it("keeps only requested finite answers and records the rest as unknown", () => {
        const answer = readLoudness({ tracks: [
            { id: "a", loudness: -9 }, { id: "b", loudness: "loud" }, { id: "x", loudness: -5 }, null,
        ] }, ["a", "b", "c"]);
        expect([...answer]).toEqual([["a", -9], ["b", null], ["c", null]]);
        expect([...readLoudness("nope", ["a"])]).toEqual([["a", null]]);
    });

    it("is unavailable on iPhone and iPad, where element volume is read-only", () => {
        vi.stubGlobal("navigator", { userAgent: "Mozilla/5.0 (Linux; Android 14) Mobile", maxTouchPoints: 5 });
        expect(supportsVolumeLeveling()).toBe(true);
        vi.stubGlobal("navigator", { userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0)", maxTouchPoints: 5 });
        expect(supportsVolumeLeveling()).toBe(false);
        vi.stubGlobal("navigator", { userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", maxTouchPoints: 5 });
        expect(supportsVolumeLeveling()).toBe(false);
        vi.stubGlobal("navigator", { userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", maxTouchPoints: 0 });
        expect(supportsVolumeLeveling()).toBe(true);
    });
});
