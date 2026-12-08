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

    it("carries the old rows' computed answers to their twins before deleting them", async () => {
        queryRaw.mockResolvedValueOnce([{ stale: "a", live: "x" }]).mockResolvedValueOnce([]);
        await expect(mergeMovedTracks()).resolves.toBe(1);
        const statements = executeRaw.mock.calls.map((call) => (call[0] as TemplateStringsArray).join("?"));
        const deleteAt = statements.findIndex((sql) => sql.includes('DELETE FROM "Track"'));
        for (const moved of ['UPDATE "TrackStage"', "UPDATE track_embeddings", "UPDATE track_lyrics", 'UPDATE "TrackGenre"']) {
            const at = statements.findIndex((sql) => sql.includes(moved));
            expect(at).toBeGreaterThan(-1);
            expect(at).toBeLessThan(deleteAt);
        }
        // Only answered records move, and never over a twin's record that is being computed or was decided.
        const selection = statements.find((sql) => sql.includes("INSERT INTO carried_stages")) ?? "";
        expect(selection).toContain("s.status = 'done'");
        expect(selection).toContain("l.status IN ('pending', 'failed') AND l.\"decidedAt\" IS NULL");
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
