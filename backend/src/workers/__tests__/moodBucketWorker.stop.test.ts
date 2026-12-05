/**
 * A stop that lands while a sync is running ends the loop: the sync's
 * completion must not arm another timer after shutdown.
 */
jest.mock("../../utils/logger", () => ({
    logger: { warn: jest.fn(), debug: jest.fn(), error: jest.fn(), info: jest.fn() },
}));

let release!: () => void;
const refreshMoodSnapshot = jest.fn();
jest.mock("../../services/moodBucketService", () => ({
    moodBucketService: { rebuildBuckets: jest.fn() },
    refreshMoodSnapshot: (...args: unknown[]) => refreshMoodSnapshot(...args),
}));

import { startMoodBucketWorker, stopMoodBucketWorker } from "../moodBucketWorker";

afterEach(() => {
    stopMoodBucketWorker();
    jest.useRealTimers();
});

it("does not re-arm after a stop that came during a running sync", async () => {
    jest.useFakeTimers();
    refreshMoodSnapshot.mockResolvedValueOnce({ snapshot: { signature: "s", views: new Map(), pending: 0 } });
    const rebuilt = { tracks: 0, assignments: 0 };
    const { moodBucketService } = jest.requireMock("../../services/moodBucketService");
    moodBucketService.rebuildBuckets.mockResolvedValue(rebuilt);

    await startMoodBucketWorker(); // first sync runs inline, then the timer is armed
    expect(jest.getTimerCount()).toBe(1);

    // The next sync hangs until released; stop arrives while it runs.
    refreshMoodSnapshot.mockImplementationOnce(
        () => new Promise((resolve) => { release = () => resolve({ snapshot: { signature: "s", views: new Map(), pending: 0 } }); })
    );
    jest.advanceTimersByTime(30_000);
    expect(jest.getTimerCount()).toBe(0);
    stopMoodBucketWorker();

    release();
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    expect(jest.getTimerCount()).toBe(0);
});
