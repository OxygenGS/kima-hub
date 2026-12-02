/**
 * Smart playlist rules: the wire format (mirrors the backend's version-1 zod
 * schema) and the editable draft the rule builder works on. Inputs are kept as
 * strings while editing; serialization validates and converts units
 * (percent -> 0..1, minutes -> seconds) so the server never sees a half-typed value.
 */

export const SMART_MAX_CONDITIONS = 20;
export const SMART_MAX_LIMIT = 500;
export const SMART_DEFAULT_LIMIT = 100;

export const SMART_SORTS = [
    "random",
    "most-played",
    "least-played",
    "recently-added",
    "bpm-asc",
    "bpm-desc",
    "title",
    "energy-desc",
] as const;
export type SmartSort = (typeof SMART_SORTS)[number];

export const SMART_MOODS = ["happy", "sad", "relaxed", "aggressive", "party", "acoustic", "electronic"] as const;
export type SmartMood = (typeof SMART_MOODS)[number];

/** Pitches offered in the picker; the server also matches the other spelling (F# = Gb). */
export const SMART_KEYS = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"] as const;
export type SmartKey = (typeof SMART_KEYS)[number];
/** Every spelling the server accepts. */
const ACCEPTED_KEYS: readonly string[] = [
    "C", "C#", "Db", "D", "D#", "Eb", "E", "F", "F#", "Gb", "G", "G#", "Ab", "A", "A#", "Bb", "B",
];

export const SMART_CONDITION_KINDS = [
    "genre",
    "bpm",
    "energy",
    "danceability",
    "valence",
    "mood",
    "key",
    "year",
    "duration",
    "liked",
    "playCount",
    "lastPlayed",
    "addedWithinDays",
] as const;
export type SmartConditionKind = (typeof SMART_CONDITION_KINDS)[number];

export type SmartCondition =
    | { kind: "genre"; op: "contains" | "not-contains"; value: string }
    | { kind: "bpm"; min?: number; max?: number }
    | { kind: "energy" | "danceability" | "valence"; min?: number; max?: number }
    | { kind: "mood"; mood: SmartMood; min: number }
    | { kind: "key"; key: string; scale?: "major" | "minor" }
    | { kind: "year"; min?: number; max?: number }
    | { kind: "duration"; minSeconds?: number; maxSeconds?: number }
    | { kind: "liked"; value: boolean }
    | { kind: "playCount"; min?: number; max?: number }
    | { kind: "lastPlayed"; op: "within-days" | "not-within-days" | "never"; days?: number }
    | { kind: "addedWithinDays"; days: number };

export interface SmartRules {
    version: 1;
    match: "all" | "any";
    conditions: SmartCondition[];
    limit: number;
    sort: SmartSort;
}

/** One editable condition row. Unused fields keep their last value so switching kinds back is lossless. */
export interface ConditionDraft {
    id: string;
    kind: SmartConditionKind;
    /** genre: contains | not-contains; lastPlayed: within-days | not-within-days | never */
    op: string;
    text: string;
    min: string;
    max: string;
    mood: SmartMood;
    key: string;
    scale: "" | "major" | "minor";
    days: string;
    liked: boolean;
}

export interface RulesDraft {
    match: "all" | "any";
    conditions: ConditionDraft[];
    limit: string;
    sort: SmartSort;
}

/** Kinds whose range inputs are percentages in the UI and 0..1 on the wire. */
const UNIT_KINDS = new Set<SmartConditionKind>(["energy", "danceability", "valence"]);

let nextId = 0;
function newId(): string {
    nextId += 1;
    return `c${Date.now().toString(36)}${nextId}`;
}

export function defaultCondition(kind: SmartConditionKind = "genre"): ConditionDraft {
    const base: ConditionDraft = {
        id: newId(),
        kind,
        op: kind === "lastPlayed" ? "not-within-days" : "contains",
        text: "",
        min: "",
        max: "",
        mood: "happy",
        key: "C",
        scale: "",
        days: "30",
        liked: true,
    };
    switch (kind) {
        case "bpm": return { ...base, min: "100", max: "130" };
        case "energy":
        case "danceability":
        case "valence": return { ...base, min: "60" };
        case "mood": return { ...base, min: "50" };
        case "year": return { ...base, min: "1990", max: "1999" };
        case "duration": return { ...base, max: "6" };
        case "playCount": return { ...base, min: "5" };
        default: return base;
    }
}

/** Switch a row to another kind, keeping its id and resetting the fields to that kind's defaults. */
export function changeConditionKind(draft: ConditionDraft, kind: SmartConditionKind): ConditionDraft {
    return { ...defaultCondition(kind), id: draft.id };
}

export function defaultRulesDraft(): RulesDraft {
    return { match: "all", conditions: [defaultCondition("genre")], limit: String(SMART_DEFAULT_LIMIT), sort: "random" };
}

/** Parsed number, `undefined` for an empty field, or NaN for garbage. */
function num(value: string): number | undefined {
    const trimmed = value.trim().replace(",", ".");
    if (trimmed === "") return undefined;
    // Number("") is 0 and Number("1e3") parses; only accept plain decimals.
    if (!/^-?\d+(\.\d+)?$/.test(trimmed)) return Number.NaN;
    return Number(trimmed);
}

function validRange(
    min: number | undefined,
    max: number | undefined,
    lo: number,
    hi: number,
    integer = false,
): boolean {
    if (min === undefined && max === undefined) return false;
    for (const v of [min, max]) {
        if (v === undefined) continue;
        if (!Number.isFinite(v) || v < lo || v > hi) return false;
        if (integer && !Number.isInteger(v)) return false;
    }
    return !(min !== undefined && max !== undefined && min > max);
}

const round2 = (n: number) => Math.round(n * 100) / 100;
const pct = (n: number | undefined) => (n === undefined ? undefined : round2(n / 100));

/** The wire condition for one row, or null when the row is incomplete or out of range. */
export function serializeCondition(d: ConditionDraft): SmartCondition | null {
    switch (d.kind) {
        case "genre": {
            const value = d.text.trim();
            if (!value || value.length > 60) return null;
            return { kind: "genre", op: d.op === "not-contains" ? "not-contains" : "contains", value };
        }
        case "bpm": {
            const min = num(d.min), max = num(d.max);
            if (!validRange(min, max, 0, 400)) return null;
            return { kind: "bpm", ...(min !== undefined && { min }), ...(max !== undefined && { max }) };
        }
        case "energy":
        case "danceability":
        case "valence": {
            const min = num(d.min), max = num(d.max);
            if (!validRange(min, max, 0, 100)) return null;
            const lo = pct(min), hi = pct(max);
            return { kind: d.kind, ...(lo !== undefined && { min: lo }), ...(hi !== undefined && { max: hi }) };
        }
        case "mood": {
            const min = num(d.min);
            if (min === undefined || !validRange(min, undefined, 0, 100)) return null;
            return { kind: "mood", mood: d.mood, min: pct(min)! };
        }
        case "key": {
            if (!ACCEPTED_KEYS.includes(d.key)) return null;
            return { kind: "key", key: d.key, ...(d.scale ? { scale: d.scale } : {}) };
        }
        case "year": {
            const min = num(d.min), max = num(d.max);
            if (!validRange(min, max, 1000, 3000, true)) return null;
            return { kind: "year", ...(min !== undefined && { min }), ...(max !== undefined && { max }) };
        }
        case "duration": {
            const min = num(d.min), max = num(d.max);
            if (!validRange(min, max, 0, 1440)) return null;
            const minSeconds = min === undefined ? undefined : Math.round(min * 60);
            const maxSeconds = max === undefined ? undefined : Math.round(max * 60);
            return {
                kind: "duration",
                ...(minSeconds !== undefined && { minSeconds }),
                ...(maxSeconds !== undefined && { maxSeconds }),
            };
        }
        case "liked":
            return { kind: "liked", value: d.liked };
        case "playCount": {
            const min = num(d.min), max = num(d.max);
            if (!validRange(min, max, 0, 1_000_000, true)) return null;
            return { kind: "playCount", ...(min !== undefined && { min }), ...(max !== undefined && { max }) };
        }
        case "lastPlayed": {
            if (d.op === "never") return { kind: "lastPlayed", op: "never" };
            const days = num(d.days);
            if (days === undefined || !validRange(days, undefined, 1, 3650, true)) return null;
            return { kind: "lastPlayed", op: d.op === "within-days" ? "within-days" : "not-within-days", days };
        }
        case "addedWithinDays": {
            const days = num(d.days);
            if (days === undefined || !validRange(days, undefined, 1, 3650, true)) return null;
            return { kind: "addedWithinDays", days };
        }
    }
}

export type SerializeResult =
    | { ok: true; rules: SmartRules }
    | { ok: false; invalidIds: string[]; limitInvalid: boolean; empty: boolean };

/** Validate the whole draft into wire rules, or report which rows need attention. */
export function serializeRules(draft: RulesDraft): SerializeResult {
    const invalidIds: string[] = [];
    const conditions: SmartCondition[] = [];
    for (const row of draft.conditions) {
        const c = serializeCondition(row);
        if (c) conditions.push(c);
        else invalidIds.push(row.id);
    }
    const limit = num(draft.limit);
    const limitInvalid =
        limit === undefined || !Number.isInteger(limit) || limit < 1 || limit > SMART_MAX_LIMIT;
    const empty = draft.conditions.length === 0;
    const tooMany = draft.conditions.length > SMART_MAX_CONDITIONS;
    if (invalidIds.length > 0 || limitInvalid || empty || tooMany) {
        return { ok: false, invalidIds, limitInvalid, empty };
    }
    return {
        ok: true,
        rules: { version: 1, match: draft.match, conditions, limit: limit!, sort: draft.sort },
    };
}

const str = (n: number | undefined) => (n === undefined ? "" : String(n));
const pctStr = (n: number | undefined) => (n === undefined ? "" : String(Math.round(n * 100)));
const minutesStr = (s: number | undefined) => (s === undefined ? "" : String(round2(s / 60)));

/** Editable draft from stored rules (the inverse of serializeRules for valid input). */
export function rulesToDraft(rules: SmartRules): RulesDraft {
    return {
        match: rules.match === "any" ? "any" : "all",
        limit: String(rules.limit ?? SMART_DEFAULT_LIMIT),
        sort: (SMART_SORTS as readonly string[]).includes(rules.sort) ? rules.sort : "random",
        conditions: rules.conditions.map((c) => {
            const d = defaultCondition(c.kind);
            switch (c.kind) {
                case "genre": return { ...d, op: c.op, text: c.value };
                case "bpm":
                case "year":
                case "playCount": return { ...d, min: str(c.min), max: str(c.max) };
                case "energy":
                case "danceability":
                case "valence": return { ...d, min: pctStr(c.min), max: pctStr(c.max) };
                case "mood": return { ...d, mood: c.mood, min: pctStr(c.min) };
                case "key": return { ...d, key: c.key, scale: c.scale ?? "" };
                case "duration": return { ...d, min: minutesStr(c.minSeconds), max: minutesStr(c.maxSeconds) };
                case "liked": return { ...d, liked: c.value };
                case "lastPlayed": return { ...d, op: c.op, days: str(c.days) || d.days };
                case "addedWithinDays": return { ...d, days: str(c.days) };
            }
        }),
    };
}

/** Whether range inputs of this kind are percentages. */
export function isPercentKind(kind: SmartConditionKind): boolean {
    return UNIT_KINDS.has(kind);
}

/** POST /playlists/smart/preview: what a rule set would select right now. */
export interface SmartPlaylistPreview {
    /** Tracks the playlist would hold (matches capped at the limit). */
    count: number;
    /** Every matching library track, before the limit. */
    matched: number;
    sample: Array<{
        id: string;
        title: string;
        duration: number;
        artist: { id: string; name: string };
        album: { id: string; title: string; coverArt: string | null };
    }>;
}
