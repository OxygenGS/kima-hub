import { runStepsWithTimeout, TimeoutError, withTimeout } from "../timeout";

describe("withTimeout", () => {
    it("rejects with a TimeoutError carrying the label", async () => {
        const never = new Promise<void>(() => undefined);
        await expect(withTimeout(never, 5, "slow thing timed out")).rejects.toMatchObject({
            name: "TimeoutError",
            message: "slow thing timed out",
        });
        await expect(withTimeout(never, 5, "x")).rejects.toBeInstanceOf(TimeoutError);
    });
});

describe("runStepsWithTimeout", () => {
    it("runs every step, logging one that fails without stopping the rest", async () => {
        const ran: string[] = [];
        const errors: string[] = [];
        const { stillRunning } = await runStepsWithTimeout(
            [
                ["a", async () => { ran.push("a"); throw new Error("boom"); }],
                ["b", async () => { ran.push("b"); }],
            ],
            50,
            (name) => errors.push(name)
        );
        expect(ran).toEqual(["a", "b"]);
        expect(errors).toEqual(["a"]);
        expect(stillRunning).toBeNull();
    });

    it("starts nothing beside a step that timed out, and hands it back until it settles", async () => {
        let finish!: () => void;
        const slow = new Promise<void>((resolve) => { finish = resolve; });
        const ran: string[] = [];
        const { stillRunning } = await runStepsWithTimeout(
            [
                ["slow", () => { ran.push("slow"); return slow; }],
                ["after", async () => { ran.push("after"); }],
            ],
            10,
            () => undefined
        );
        expect(ran).toEqual(["slow"]);
        expect(stillRunning).not.toBeNull();

        let settled = false;
        void stillRunning!.then(() => { settled = true; });
        await new Promise((r) => setTimeout(r, 20));
        expect(settled).toBe(false);
        finish();
        await stillRunning;
        expect(settled).toBe(true);
    });

    it("a timed-out step that later rejects still settles the handle", async () => {
        let fail!: (e: Error) => void;
        const slow = new Promise<void>((_, reject) => { fail = reject; });
        const { stillRunning } = await runStepsWithTimeout([["slow", () => slow]], 5, () => undefined);
        fail(new Error("late"));
        await expect(stillRunning).resolves.toBeUndefined();
    });
});
