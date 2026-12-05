const queryRaw = jest.fn();
const executeRaw = jest.fn().mockResolvedValue(0);
const transaction = jest.fn(async (fn: (tx: unknown) => Promise<unknown>) => fn({ $executeRaw: executeRaw }));

jest.mock("../../utils/db", () => ({
    prisma: { $queryRaw: (...args: unknown[]) => queryRaw(...args), $transaction: (fn: never) => transaction(fn) },
}));
jest.mock("../../utils/logger", () => ({ logger: { info: jest.fn(), error: jest.fn(), debug: jest.fn() } }));

import { mergeMovedTracks } from "../movedTracks";

describe("mergeMovedTracks", () => {
    beforeEach(() => {
        queryRaw.mockReset();
        executeRaw.mockClear();
        transaction.mockClear();
    });

    it("merges round after round until no missing track has a twin", async () => {
        queryRaw
            .mockResolvedValueOnce([{ stale: "a", live: "x" }, { stale: "b", live: "y" }])
            .mockResolvedValueOnce([{ stale: "c", live: "x" }])
            .mockResolvedValueOnce([]);
        await expect(mergeMovedTracks()).resolves.toBe(3);
        expect(transaction).toHaveBeenCalledTimes(2);
        // Every round ends by deleting the old rows, after the person's data has moved.
        const statements = executeRaw.mock.calls.map((call) => (call[0] as TemplateStringsArray).join("?"));
        expect(statements.filter((sql) => sql.includes('DELETE FROM "Track"'))).toHaveLength(2);
        expect(statements.findIndex((sql) => sql.includes('UPDATE "Play"'))).toBeLessThan(
            statements.findIndex((sql) => sql.includes('DELETE FROM "Track"')));
    });

    it("does nothing when there is nothing to merge", async () => {
        queryRaw.mockResolvedValueOnce([]);
        await expect(mergeMovedTracks()).resolves.toBe(0);
        expect(transaction).not.toHaveBeenCalled();
    });

    it("never throws: a database error leaves the library as it was", async () => {
        queryRaw.mockRejectedValueOnce(new Error("db down"));
        await expect(mergeMovedTracks()).resolves.toBe(0);
    });

    it("shares one run between concurrent callers", async () => {
        queryRaw.mockResolvedValueOnce([{ stale: "a", live: "x" }]).mockResolvedValueOnce([]);
        const [first, second] = await Promise.all([mergeMovedTracks(), mergeMovedTracks()]);
        expect(first).toBe(1);
        expect(second).toBe(1);
        expect(queryRaw).toHaveBeenCalledTimes(2);
    });
});
