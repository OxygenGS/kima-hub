import { compareForUnknownUser, GuessLimit } from "../guessLimits";

describe("GuessLimit counter cap", () => {
    it("refuses new names once it is full, and still serves the names it knows", () => {
        const limit = new GuessLimit(3, 60_000, 2);
        expect(limit.take("a")).toBe(true);
        expect(limit.take("b")).toBe(true);
        expect(limit.take("c")).toBe(false);
        expect(limit.size).toBe(2);
        expect(limit.take("a")).toBe(true);
    });
});

describe("compareForUnknownUser", () => {
    it("runs at most two compares at once and answers the rest at once", async () => {
        let running = 0;
        let peak = 0;
        const release: Array<() => void> = [];
        const compare = jest.fn(() => {
            running++;
            peak = Math.max(peak, running);
            return new Promise<boolean>((resolve) => release.push(() => { running--; resolve(false); }));
        });
        const all = Promise.all(Array.from({ length: 10 }, () => compareForUnknownUser("x", compare)));
        await Promise.resolve();
        expect(compare).toHaveBeenCalledTimes(2);
        release.forEach((done) => done());
        expect(await all).toEqual(Array(10).fill(false));
        expect(peak).toBe(2);
    });
});
