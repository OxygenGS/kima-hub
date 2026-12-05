/** The budget ran out; the work it timed may still be running. */
export class TimeoutError extends Error {
    constructor(message: string) {
        super(message);
        this.name = "TimeoutError";
    }
}

/**
 * Reject with a labelled TimeoutError when the promise outlives the budget.
 * The promise itself is not cancelled. Callers that tolerate a timeout catch
 * it explicitly.
 */
export async function withTimeout<T>(
    promise: Promise<T>,
    timeoutMs: number,
    errorMessage: string
): Promise<T> {
    let timer: NodeJS.Timeout | undefined;
    const timeoutPromise = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new TimeoutError(errorMessage)), timeoutMs);
    });
    try {
        return await Promise.race([promise, timeoutPromise]);
    } finally {
        if (timer) clearTimeout(timer);
    }
}

/**
 * Run named steps in order, each under its own budget. A step that fails is
 * logged and the next one runs. A step that runs out of budget is still
 * running, so no later step starts beside it: the result carries it as
 * `stillRunning`, and a self-rescheduling caller waits for it to settle before
 * arming its next cycle, so a slow step never overlaps its own next run.
 */
export async function runStepsWithTimeout(
    steps: ReadonlyArray<readonly [string, () => Promise<unknown>]>,
    timeoutMs: number,
    onError: (name: string, error: unknown) => void
): Promise<{ stillRunning: Promise<void> | null }> {
    for (const [name, step] of steps) {
        let work: Promise<unknown>;
        try {
            work = step();
        } catch (error) {
            onError(name, error);
            continue;
        }
        try {
            await withTimeout(work, timeoutMs, `${name} timed out`);
        } catch (error) {
            onError(name, error);
            if (error instanceof TimeoutError) {
                return { stillRunning: work.then(() => undefined, () => undefined) };
            }
        }
    }
    return { stillRunning: null };
}
