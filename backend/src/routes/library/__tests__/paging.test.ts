/**
 * Paging values from the query string never reach SQL or Prisma negative:
 * a negative LIMIT/OFFSET is a Postgres error and a negative `take` reads
 * backwards.
 */
import { parseLimit, parseOffset } from "../paging";

describe("parseLimit", () => {
    it("clamps to the range 1..10000", () => {
        expect(parseLimit("-5", 50)).toBe(1);
        expect(parseLimit("99999", 50)).toBe(10000);
        expect(parseLimit("20", 50)).toBe(20);
    });

    it("falls back when absent, zero or not a number", () => {
        expect(parseLimit(undefined, 50)).toBe(50);
        expect(parseLimit("0", 50)).toBe(50);
        expect(parseLimit("abc", 50)).toBe(50);
    });
});

describe("parseOffset", () => {
    it("never goes below zero", () => {
        expect(parseOffset("-100")).toBe(0);
        expect(parseOffset(undefined)).toBe(0);
        expect(parseOffset("x")).toBe(0);
        expect(parseOffset("40")).toBe(40);
    });
});
