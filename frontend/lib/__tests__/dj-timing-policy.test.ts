import { describe, expect, it } from "vitest";
import { guidedStart, isMusicStream, readAutoTransition, readDjTiming } from "../dj-timing-policy";

const pair = { outgoingId: "one", incomingId: "two", targetSeconds: 6 };
const timing = { overlapMs: 6120, incomingFirstBeatMs: 370, outgoingBeatBeforeEndMs: 5750, matchedBeats: 11, maxDriftMs: 8 };
const response = { ...pair, timing };
describe("beat-guided timing policy", () => {
    it("binds advice to the exact ordered pair and target", () => {
        expect(readDjTiming(response, pair)).toEqual(timing);
        expect(readDjTiming({ ...response, outgoingId: "other" }, pair)).toBeNull();
        expect(readDjTiming({ ...response, incomingId: "other" }, pair)).toBeNull();
        expect(readDjTiming({ ...response, targetSeconds: 4 }, pair)).toBeNull();
        expect(readDjTiming({ ...response, timing: null }, pair)).toBeNull();
    });
    it("rejects impossible phase, drift, range and nonfinite values", () => {
        for (const patch of [
            { overlapMs: 9000 }, { overlapMs: 6121 }, { incomingFirstBeatMs: -1 },
            { outgoingBeatBeforeEndMs: 0 }, { matchedBeats: 2 }, { maxDriftMs: 81 },
            { maxDriftMs: NaN }, { overlapMs: "6120" },
        ]) expect(readDjTiming({ ...response, timing: { ...timing, ...patch } }, pair)).toBeNull();
    });
    it("waits for the measured point and fails closed when the deadline is missed", () => {
        expect(guidedStart(6.12, 6.2)).toBe("wait");
        expect(guidedStart(6.12, 6.08)).toBe("start");
        expect(guidedStart(6.12, 5.99)).toBe("missed");
        expect(guidedStart(9, 9)).toBe("missed");
        expect(guidedStart(6, NaN)).toBe("missed");
    });
    it("only recognizes the exact selected music stream, ignoring a rotating auth query", () => {
        expect(isMusicStream("/api/library/tracks/one/stream?token=fixture", "one")).toBe(true);
        expect(isMusicStream("https://example.invalid/api/library/tracks/two/stream", "one")).toBe(false);
        expect(isMusicStream("/api/audiobooks/one/stream", "one")).toBe(false);
        expect(isMusicStream("/api/library/tracks/one/stream/extra", "one")).toBe(false);
    });
});

describe("Auto-DJ plan policy", () => {
    const plan = { outgoingId: "one", incomingId: "two", fadeSeconds: 6, outroSilenceSeconds: 0,
        introSilenceSeconds: 0, targetSeconds: 6, timing };
    it("binds a plan to the exact pair and keeps valid beat timing", () => {
        expect(readAutoTransition(plan, "one", "two")).toEqual({
            fadeSeconds: 6, outroSilenceSeconds: 0, introSilenceSeconds: 0, timing });
        expect(readAutoTransition(plan, "two", "one")).toBeNull();
        expect(readAutoTransition({ ...plan, timing: { ...timing, overlapMs: 9000 } }, "one", "two")?.timing).toBeNull();
    });
    it("drops beat timing when edge silence is skipped, since beats are measured from the real edges", () => {
        expect(readAutoTransition({ ...plan, outroSilenceSeconds: 2.5 }, "one", "two")).toEqual({
            fadeSeconds: 6, outroSilenceSeconds: 2.5, introSilenceSeconds: 0, timing: null });
        expect(readAutoTransition({ ...plan, introSilenceSeconds: 1 }, "one", "two")?.timing).toBeNull();
    });
    it("accepts no-crossfade plans and rejects out-of-range values", () => {
        expect(readAutoTransition({ ...plan, fadeSeconds: 0, targetSeconds: 2, timing: null }, "one", "two")?.fadeSeconds).toBe(0);
        for (const patch of [
            { fadeSeconds: 9 }, { fadeSeconds: 0.5 }, { fadeSeconds: -1 }, { fadeSeconds: "4" },
            { outroSilenceSeconds: 8.5 }, { introSilenceSeconds: NaN }, { targetSeconds: 5 },
        ]) expect(readAutoTransition({ ...plan, ...patch }, "one", "two")).toBeNull();
        expect(readAutoTransition(null, "one", "two")).toBeNull();
    });
});
