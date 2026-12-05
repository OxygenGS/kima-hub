import { describe, expect, it } from "vitest";
import { formatListeners, formatNumber } from "../format";

describe("compact numbers never show 1000 of the smaller unit", () => {
    it.each([
        [999, "999"],
        [1500, "1.5K"],
        [999_940, "999.9K"],
        [999_950, "1.0M"],
        [999_999, "1.0M"],
        [1_000_000, "1.0M"],
        [2_345_678, "2.3M"],
    ])("formatNumber(%i) = %s", (value, expected) => {
        expect(formatNumber(value)).toBe(expected);
    });

    it.each([
        [0, "Artist"],
        [950, "950 listeners"],
        [5_100, "5.1K listeners"],
        [999_499, "999K listeners"],
        [999_500, "1.0M listeners"],
        [999_700, "1.0M listeners"],
        [5_100_000, "5.1M listeners"],
    ])("formatListeners(%i) = %s", (value, expected) => {
        expect(formatListeners(value)).toBe(expected);
    });
});
