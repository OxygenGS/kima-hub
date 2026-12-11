import { currentDjCue, nearestTimingTarget, planAutoTransition, suggestDjTiming, type DjCueEdge, type DjCueProfile } from "../djCuePlanning";

const edge = (first = 250, interval = 500): DjCueEdge => ({
    windowMs: 24000, beatsMs: Array.from({ length: 48 }, (_, i) => first + i * interval).filter(t => t < 24000),
    tempoBpm: 60000 / interval, confidence: 3, rmsDb: Array(24).fill(-16),
});
const profile = (head = edge(), tail = edge()): DjCueProfile => ({ version: 1, head, tail });
const at = new Date("2026-01-01T00:00:00Z");
const analyzed = new Date("2026-01-02T00:00:00Z");
const row = () => ({
    filePath: "synthetic.flac", fileModified: at, fileSize: 1000n, analyzedAt: analyzed, analysisStatus: "completed",
    djCue: { sourcePath: "synthetic.flac", sourceModified: at, sourceSize: 1000n, sourceAnalyzedAt: analyzed, profile: profile() },
});

describe("measured DJ edge metadata", () => {
    it("keeps only the current validated measurement", () => {
        expect(currentDjCue(row())).toEqual(profile());
        for (const patch of [
            { analysisStatus: "pending" }, { filePath: "renamed.flac" }, { fileSize: 1001n },
            { analyzedAt: new Date(analyzed.getTime() + 1) }, { analyzedAt: null },
            { fileModified: new Date(at.getTime() + 1) }, { djCue: null },
        ]) expect(currentDjCue({ ...row(), ...patch })).toBeNull();
    });

    it("rejects malformed or unsupported stored measurements", () => {
        for (const head of [
            { ...edge(), beatsMs: [1, 1, 3, 4, 5] },
            { ...edge(), beatsMs: Array(129).fill(0) },
            { ...edge(), beatsMs: [1, 2, 3, 4, 24000] },
            { ...edge(), rmsDb: [0] },
            { ...edge(), tempoBpm: 0 },
            { ...edge(), confidence: null },
        ]) expect(currentDjCue({ ...row(), djCue: { ...row().djCue, profile: { ...profile(), head } } })).toBeNull();
        expect(currentDjCue({ ...row(), djCue: { ...row().djCue, profile: { ...profile(), version: 2 } } })).toBeNull();
    });

    it("derives a bounded overlap from real phase rather than track BPM", () => {
        const answer = suggestDjTiming(profile(), profile(edge(370)));
        expect(answer).not.toBeNull();
        expect(answer!.overlapMs).toBeGreaterThanOrEqual(2000);
        expect(answer!.overlapMs).toBeLessThanOrEqual(8000);
        expect(answer!.overlapMs).toBe(answer!.incomingFirstBeatMs + answer!.outgoingBeatBeforeEndMs);
        expect(answer!.incomingFirstBeatMs).toBe(370);
        expect(answer!.matchedBeats).toBeGreaterThanOrEqual(3);
        expect(answer!.maxDriftMs).toBe(0);
        expect(answer!.overlapMs).not.toBe(6000);
    });

    it("can narrow timing advice around the user's preferred overlap", () => {
        const answer = suggestDjTiming(profile(), profile(edge(370)), { targetMs: 4000, minMs: 3250, maxMs: 4750 });
        expect(answer?.overlapMs).toBe(4120);
        expect(suggestDjTiming(profile(), profile(edge(370)), { targetMs: 4000, minMs: 3990, maxMs: 4010 })).toBeNull();
        expect(suggestDjTiming(profile(), profile(edge(370)), { minMs: 7000, maxMs: 5000 })).toBeNull();
    });

    it("does not infer phase from missing, incompatible or drifting measurements", () => {
        expect(suggestDjTiming(null, profile())).toBeNull();
        expect(suggestDjTiming(profile(), profile(edge(100, 600)))).toBeNull();
        const drifting = edge();
        drifting.beatsMs = drifting.beatsMs.map((tick, i) => i % 2 ? tick + 150 : tick);
        expect(suggestDjTiming(profile(), profile(drifting))).toBeNull();
        expect(suggestDjTiming(profile(), profile({ ...edge(), beatsMs: [], tempoBpm: null, confidence: null }))).toBeNull();
        expect(suggestDjTiming(profile(), profile(edge(2500)))).toBeNull();
    });
});

describe("Auto-DJ transition plan", () => {
    const levels = (rmsDb: number[]): DjCueEdge => ({ ...edge(), rmsDb });
    const withTail = (rmsDb: number[]) => profile(edge(), levels(rmsDb));
    const withHead = (rmsDb: number[]) => profile(levels(rmsDb), edge());

    it("uses the 2 s minimum for an abrupt ending", () => {
        expect(planAutoTransition(withTail(Array(24).fill(-14)), profile(), 200, 200))
            .toEqual({ fadeSeconds: 2, outroSilenceSeconds: 0, introSilenceSeconds: 0 });
        // A single quieter final second is still an abrupt end.
        expect(planAutoTransition(withTail([...Array(23).fill(-14), -30]), profile(), 200, 200).fadeSeconds).toBe(2);
    });

    it("follows a long measured fade-out, capped at 8 s", () => {
        const fadeOut = (seconds: number) => [...Array(24 - seconds).fill(-12),
            ...Array.from({ length: seconds }, (_, i) => -20 - i * 3)];
        expect(planAutoTransition(withTail(fadeOut(5)), profile(), 200, 200).fadeSeconds).toBe(5);
        expect(planAutoTransition(withTail(fadeOut(12)), profile(), 200, 200).fadeSeconds).toBe(8);
    });

    it("skips trailing and leading silence and measures the outro before it", () => {
        const tail = [...Array(16).fill(-12), -20, -24, -28, -60, -70, -90, -90, -90];
        const head = [-90, -70, -55, -40, ...Array(20).fill(-12)];
        expect(planAutoTransition(withTail(tail), withHead(head), 200, 200))
            .toEqual({ fadeSeconds: 3, outroSilenceSeconds: 5, introSilenceSeconds: 3 });
        const silent = planAutoTransition(withTail([...Array(12).fill(-12), ...Array(12).fill(-80)]), withHead(Array(24).fill(-80)), 200, 200);
        expect(silent.outroSilenceSeconds).toBe(8);
        expect(silent.introSilenceSeconds).toBe(8);
    });

    it("keeps silence within a quarter of the track", () => {
        const tail = [...Array(14).fill(-12), ...Array(10).fill(-80)];
        expect(planAutoTransition(withTail(tail), profile(), 20, 200).outroSilenceSeconds).toBe(5);
    });

    it("defaults to a 4 s fade without silence skipping for a missing or stale cue", () => {
        expect(planAutoTransition(null, null, 200, 200))
            .toEqual({ fadeSeconds: 4, outroSilenceSeconds: 0, introSilenceSeconds: 0 });
        const stale = { ...row(), fileSize: 1n };
        expect(planAutoTransition(currentDjCue(stale), currentDjCue(stale), 200, 200))
            .toEqual({ fadeSeconds: 4, outroSilenceSeconds: 0, introSilenceSeconds: 0 });
        // A tail that is silent throughout has no usable outro.
        expect(planAutoTransition(withTail(Array(24).fill(-80)), null, 200, 200).fadeSeconds).toBe(4);
        expect(planAutoTransition({ version: 1, head: edge(), tail: null }, null, 200, 200).fadeSeconds).toBe(4);
    });

    it("never crossfades a track shorter than 12 s and stays within a quarter of either track", () => {
        for (const [out, inc] of [[11, 200], [200, 11.9], [NaN, 200], [200, Infinity]]) {
            expect(planAutoTransition(profile(), profile(), out, inc))
                .toEqual({ fadeSeconds: 0, outroSilenceSeconds: 0, introSilenceSeconds: 0 });
        }
        expect(planAutoTransition(null, null, 200, 14).fadeSeconds).toBe(3.5);
    });

    it("maps a fade to the closest supported timing target", () => {
        expect([0, 2, 2.9, 3, 3.5, 5.2, 7, 8].map(nearestTimingTarget)).toEqual([2, 2, 2, 2, 4, 6, 6, 8]);
    });
});
