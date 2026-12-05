import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { daysUntilRelease, formatReleaseDay } from "./releaseDate";

describe("release dates west of UTC", () => {
    const originalTz = process.env.TZ;
    beforeEach(() => {
        process.env.TZ = "America/Los_Angeles";
        // The scenario only holds west of UTC.
        expect(new Date(2026, 11, 5).getTimezoneOffset()).toBeGreaterThan(0);
    });
    afterEach(() => {
        process.env.TZ = originalTz;
    });

    it("shows the release on its own calendar day", () => {
        const now = new Date(2026, 11, 5, 12, 0);
        expect(formatReleaseDay("2026-12-12T00:00:00Z", "en-US", now)).toBe("Dec 12");
    });

    it("counts days against the local calendar day", () => {
        // 20:00 on 11 Dec in Los Angeles is already 12 Dec in UTC.
        const evening = new Date(2026, 11, 11, 20, 0);
        expect(daysUntilRelease("2026-12-12T00:00:00Z", evening)).toBe(1);
        expect(daysUntilRelease("2026-12-11T00:00:00Z", evening)).toBe(0);
        expect(daysUntilRelease("2026-12-09T00:00:00Z", evening)).toBe(-2);
    });

    it("treats an unreadable date as unknown", () => {
        expect(daysUntilRelease("not a date")).toBeNull();
        expect(formatReleaseDay("not a date", "en-US")).toBe("");
    });
});
