import { z } from "zod";

const Edge = z.object({
    windowMs: z.number().int().min(8000).max(24000),
    beatsMs: z.array(z.number().int().min(0).max(23999)).max(128),
    tempoBpm: z.number().min(30).max(300).nullable(),
    confidence: z.number().min(1).max(100).nullable(),
    rmsDb: z.array(z.number().min(-90).max(0)).min(8).max(24),
}).strict().refine(edge => {
    if (edge.rmsDb.length !== Math.ceil(edge.windowMs / 1000)) return false;
    if (!edge.beatsMs.length) return edge.tempoBpm === null && edge.confidence === null;
    if (edge.beatsMs.length < 5 || edge.tempoBpm === null || edge.confidence === null) return false;
    return edge.beatsMs.every((tick, index) =>
        tick < edge.windowMs && (index === 0 || tick > edge.beatsMs[index - 1]));
}, "Invalid measured edge");

const Profile = z.object({
    version: z.literal(1),
    head: Edge.nullable(),
    tail: Edge.nullable(),
}).strict().refine(profile => profile.head !== null || profile.tail !== null);

export type DjCueEdge = z.infer<typeof Edge>;
export type DjCueProfile = z.infer<typeof Profile>;

interface CueRow {
    filePath: string;
    fileModified: Date;
    /** Bytes, 64-bit: a file can pass 2 GiB. */
    fileSize: bigint;
    analyzedAt: Date | null;
    analysisStatus: string;
    djCue: {
        sourcePath: string;
        sourceModified: Date;
        sourceSize: bigint;
        sourceAnalyzedAt: Date;
        profile: unknown;
    } | null;
}

/** Only consume measurements belonging to the current indexed source and
 * completed analysis. No storage paths or file identity leave this function.
 */
export function currentDjCue(track: CueRow): DjCueProfile | null {
    const cue = track.djCue;
    if (!cue || track.analysisStatus !== "completed" || !track.analyzedAt ||
        cue.sourcePath !== track.filePath || cue.sourceSize !== track.fileSize ||
        cue.sourceModified.getTime() !== track.fileModified.getTime() ||
        cue.sourceAnalyzedAt.getTime() !== track.analyzedAt.getTime()) return null;
    const result = Profile.safeParse(cue.profile);
    return result.success ? result.data : null;
}

export interface DjTimingAdvice {
    overlapMs: number;
    incomingFirstBeatMs: number;
    outgoingBeatBeforeEndMs: number;
    matchedBeats: number;
    maxDriftMs: number;
}

/** Find an overlap suggestion using actual edge ticks without changing tempo,
 * skipping the intro or claiming downbeat alignment. Require measured local
 * tempo agreement and several matching ticks, not just a global BPM match.
 * A caller may narrow the allowed interval around its preferred overlap.
 */
export function suggestDjTiming(outgoing: DjCueProfile | null, incoming: DjCueProfile | null,
    { targetMs = 6000, minMs = 2000, maxMs = 8000 } = {}): DjTimingAdvice | null {
    if (![targetMs, minMs, maxMs].every(Number.isFinite) || minMs > maxMs) return null;
    const tail = outgoing?.tail;
    const head = incoming?.head;
    if (!tail || !head || !tail.tempoBpm || !head.tempoBpm ||
        !tail.beatsMs.length || !head.beatsMs.length ||
        Math.abs(tail.tempoBpm - head.tempoBpm) / Math.min(tail.tempoBpm, head.tempoBpm) > 0.02) return null;
    const first = head.beatsMs[0];
    if (first > 2000) return null;
    let best: DjTimingAdvice | null = null;
    let bestCost = Infinity;
    for (const beat of tail.beatsMs) {
        const beforeEnd = tail.windowMs - beat;
        const overlapMs = beforeEnd + first;
        if (overlapMs < Math.max(2000, minMs) || overlapMs > Math.min(8000, maxMs) || overlapMs > head.windowMs || overlapMs > tail.windowMs) continue;
        const start = tail.windowMs - overlapMs;
        const beats = head.beatsMs.filter(tick => tick < overlapMs - 80);
        if (beats.length < 3) continue;
        let previous = -1;
        let maxDriftMs = 0;
        let valid = true;
        for (const tick of beats) {
            let closest = -1;
            let distance = Infinity;
            for (let i = previous + 1; i < tail.beatsMs.length; i++) {
                const drift = Math.abs(tail.beatsMs[i] - (start + tick));
                if (drift < distance) { distance = drift; closest = i; }
                if (tail.beatsMs[i] > start + tick + 80) break;
            }
            if (closest < 0 || distance > 80) { valid = false; break; }
            previous = closest;
            maxDriftMs = Math.max(maxDriftMs, distance);
        }
        if (!valid) continue;
        const score = Math.abs(overlapMs - targetMs) + 4 * maxDriftMs;
        if (score < bestCost) {
            bestCost = score;
            best = { overlapMs, incomingFirstBeatMs: first, outgoingBeatBeforeEndMs: beforeEnd,
                matchedBeats: beats.length, maxDriftMs };
        }
    }
    return best;
}

export interface AutoTransitionPlan {
    /** Requested overlap; 0 means "no crossfade" (a track is too short). */
    fadeSeconds: number;
    outroSilenceSeconds: number;
    introSilenceSeconds: number;
}

const SILENCE_DB = -48;
const MAX_SILENCE_S = 8;
const DECAY_DROP_DB = 6;
const FALLBACK_FADE_S = 4;

function leadingQuiet(bins: readonly number[]): number {
    let count = 0;
    while (count < bins.length && bins[count] < SILENCE_DB) count++;
    return count;
}

const trailingQuiet = (bins: readonly number[]) => leadingQuiet([...bins].reverse());

function median(values: readonly number[]): number {
    const sorted = [...values].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/** Seconds the audible outro decays: trailing 1 s bins at least 6 dB below
 * the median level of the first half of the non-silent tail. Abrupt endings
 * get the 2 s minimum; a missing or unusable tail the 4 s default.
 */
function outroFadeSeconds(tail: DjCueEdge | null): number {
    if (!tail) return FALLBACK_FADE_S;
    const audible = tail.rmsDb.slice(0, tail.rmsDb.length - trailingQuiet(tail.rmsDb));
    if (audible.length < 2) return FALLBACK_FADE_S;
    const reference = median(audible.slice(0, Math.floor(audible.length / 2)));
    let decay = 0;
    for (let i = audible.length - 1; i >= 0 && audible[i] <= reference - DECAY_DROP_DB; i--) decay++;
    return Math.min(8, Math.max(2, Math.round(decay)));
}

/** Per-pair Auto-DJ plan. Callers pass fresh cues only (currentDjCue), so a
 * stale or missing measurement means no silence skipping and a default fade.
 * Edge silence is capped at 8 s and a quarter of the track; the fade follows
 * the regular crossfade bounds (≤ 8 s, ≤ duration/4, none below 12 s).
 */
export function planAutoTransition(outgoing: DjCueProfile | null, incoming: DjCueProfile | null,
    outDurationS: number, inDurationS: number): AutoTransitionPlan {
    if (!Number.isFinite(outDurationS) || !Number.isFinite(inDurationS) || outDurationS < 12 || inDurationS < 12) {
        return { fadeSeconds: 0, outroSilenceSeconds: 0, introSilenceSeconds: 0 };
    }
    const tail = outgoing?.tail ?? null;
    const head = incoming?.head ?? null;
    return {
        fadeSeconds: Math.min(outroFadeSeconds(tail), outDurationS / 4, inDurationS / 4),
        outroSilenceSeconds: tail ? Math.min(MAX_SILENCE_S, outDurationS / 4, trailingQuiet(tail.rmsDb)) : 0,
        introSilenceSeconds: head ? Math.min(MAX_SILENCE_S, inDurationS / 4, leadingQuiet(head.rmsDb)) : 0,
    };
}

/** The supported beat-timing target closest to a fade length (ties go shorter). */
export function nearestTimingTarget(fadeSeconds: number): 2 | 4 | 6 | 8 {
    const targets = [2, 4, 6, 8] as const;
    return targets.reduce<2 | 4 | 6 | 8>((best, target) =>
        Math.abs(target - fadeSeconds) < Math.abs(best - fadeSeconds) ? target : best, 2);
}
