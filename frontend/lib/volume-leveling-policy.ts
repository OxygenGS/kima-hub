/** Browser volume leveling from Kima's estimated loudness (EBU R128 LUFS).
 * HTMLMediaElement.volume can only attenuate, so loud tracks are lowered
 * toward the target and quiet ones are never boosted. Not a true-peak limiter.
 */
export const LEVELING_TARGET_LUFS = -16;
export const LEVELING_MAX_CUT_DB = 12;

/** Linear gain factor in (0, 1]; 1 when the loudness is unknown or already quiet enough. */
export function levelingGain(loudnessLufs: number | null, targetLufs = LEVELING_TARGET_LUFS,
    maxCutDb = LEVELING_MAX_CUT_DB): number {
    if (loudnessLufs === null || !Number.isFinite(loudnessLufs) || !Number.isFinite(targetLufs)) return 1;
    const limit = Number.isFinite(maxCutDb) ? Math.max(0, maxCutDb) : 0;
    const cutDb = Math.min(limit, Math.max(0, loudnessLufs - targetLufs));
    return Math.pow(10, -cutDb / 20);
}

/** iOS ignores writes to HTMLMediaElement.volume, so leveling cannot work there. */
export function supportsVolumeLeveling(): boolean {
    if (typeof navigator === "undefined") return false;
    const ua = navigator.userAgent ?? "";
    return !/iPhone|iPad|iPod/.test(ua) && !(/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
}

/** The library track id of a Kima music stream URL, or null for anything else. */
export function streamTrackId(src: string | null | undefined): string | null {
    if (!src) return null;
    const match = /\/api\/library\/tracks\/([^/?#]+)\/stream$/.exec(src.split(/[?#]/, 1)[0]);
    if (!match) return null;
    try {
        return decodeURIComponent(match[1]);
    } catch {
        return null;
    }
}

/** Reads `{tracks: [{id, loudness}]}`, keeping only the requested ids. Ids
 * missing from the answer are recorded as unknown (null), never guessed. */
export function readLoudness(value: unknown, ids: readonly string[]): Map<string, number | null> {
    const result = new Map<string, number | null>(ids.map(id => [id, null]));
    const tracks = value && typeof value === "object" ? (value as { tracks?: unknown }).tracks : null;
    if (!Array.isArray(tracks)) return result;
    for (const entry of tracks) {
        if (!entry || typeof entry !== "object") continue;
        const { id, loudness } = entry as { id?: unknown; loudness?: unknown };
        if (typeof id === "string" && result.has(id) && typeof loudness === "number" && Number.isFinite(loudness)) {
            result.set(id, loudness);
        }
    }
    return result;
}
