/**
 * A feed's figures are its word, not a fact: a wrong size, length, number or date counts as unknown and never
 * stops the episode being stored.
 */
jest.mock("../../utils/logger", () => ({
    logger: { error: jest.fn(), warn: jest.fn(), info: jest.fn(), debug: jest.fn() },
}));

import { feedDate, feedWhole, rssParserService, wellFormed } from "../rss-parser";

const INT4_MAX = 2147483647;
const duration = (text?: string): number =>
    (rssParserService as unknown as { parseDuration(d?: string): number }).parseDuration(text);

describe("feedWhole", () => {
    it("reads a whole number in range", () => {
        expect(feedWhole("12", 0, INT4_MAX)).toBe(12);
        expect(feedWhole(" 7 ", 0, INT4_MAX)).toBe(7);
        expect(feedWhole("3000000000", 1, Number.MAX_SAFE_INTEGER)).toBe(3000000000);
    });

    it.each(["abc", "12abc", "1.5", "-3", "", "99999999999", undefined, null, 12])("counts %p as unknown", (text) => {
        expect(feedWhole(text, 0, INT4_MAX)).toBeUndefined();
    });

    it("counts a size of 0 as unknown", () => {
        expect(feedWhole("0", 1, Number.MAX_SAFE_INTEGER)).toBeUndefined();
    });
});

describe("feedDate", () => {
    it("reads a real date", () => {
        expect(feedDate("Tue, 01 Dec 2026 10:00:00 GMT").toISOString()).toBe("2026-12-01T10:00:00.000Z");
    });

    it.each(["not a date", "", undefined, "Tue, 01 Dec 20261 10:00:00 GMT"])("gives today for %p", (text) => {
        const before = Date.now();
        const date = feedDate(text);
        expect(date.getTime()).toBeGreaterThanOrEqual(before);
        expect(date.getTime()).toBeLessThanOrEqual(Date.now());
    });
});

describe("parseDuration", () => {
    it("reads seconds, MM:SS and HH:MM:SS", () => {
        expect(duration("2400")).toBe(2400);
        expect(duration("40:00")).toBe(2400);
        expect(duration("1:02:03")).toBe(3723);
    });

    it("reads a length with fractions of a second", () => {
        expect(duration("2400.5")).toBe(2400);
    });

    it.each([undefined, "", "soon", "1:xx", "99999999999"])("gives 0 for %p", (text) => {
        expect(duration(text)).toBe(0);
    });
});

describe("wellFormed", () => {
    it("replaces a lone surrogate and keeps a real pair", () => {
        expect(wellFormed({ title: "a\uD800b", items: ["ok 😀", "\uDC00"] })).toEqual({
            title: "a�b",
            items: ["ok 😀", "�"],
        });
    });
});
