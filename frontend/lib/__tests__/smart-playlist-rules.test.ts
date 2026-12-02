import { describe, expect, it } from "vitest";
import {
    changeConditionKind,
    defaultCondition,
    defaultRulesDraft,
    rulesToDraft,
    serializeCondition,
    serializeRules,
    SMART_CONDITION_KINDS,
    type ConditionDraft,
    type RulesDraft,
    type SmartRules,
} from "@/features/playlist/smartRules";

const row = (patch: Partial<ConditionDraft>): ConditionDraft => ({ ...defaultCondition(patch.kind ?? "genre"), ...patch });

describe("smart playlist rule serialization", () => {
    it("gives every condition kind a default that serializes", () => {
        for (const kind of SMART_CONDITION_KINDS) {
            const draft = kind === "genre" ? row({ kind, text: "jazz" }) : defaultCondition(kind);
            expect(serializeCondition(draft), kind).not.toBeNull();
        }
    });

    it("converts percentages to 0..1 and minutes to seconds", () => {
        expect(serializeCondition(row({ kind: "energy", min: "60", max: "" }))).toEqual({ kind: "energy", min: 0.6 });
        expect(serializeCondition(row({ kind: "valence", min: "", max: "35" }))).toEqual({ kind: "valence", max: 0.35 });
        expect(serializeCondition(row({ kind: "mood", mood: "party", min: "75" }))).toEqual({ kind: "mood", mood: "party", min: 0.75 });
        expect(serializeCondition(row({ kind: "duration", min: "2.5", max: "6" }))).toEqual({ kind: "duration", minSeconds: 150, maxSeconds: 360 });
    });

    it("trims genre text and keeps the operator", () => {
        expect(serializeCondition(row({ kind: "genre", op: "not-contains", text: "  Christmas " })))
            .toEqual({ kind: "genre", op: "not-contains", value: "Christmas" });
        expect(serializeCondition(row({ kind: "genre", text: "   " }))).toBeNull();
        expect(serializeCondition(row({ kind: "genre", text: "x".repeat(61) }))).toBeNull();
    });

    it("rejects empty, inverted, fractional and out-of-range values", () => {
        expect(serializeCondition(row({ kind: "bpm", min: "", max: "" }))).toBeNull();
        expect(serializeCondition(row({ kind: "bpm", min: "140", max: "100" }))).toBeNull();
        expect(serializeCondition(row({ kind: "energy", min: "120" }))).toBeNull();
        expect(serializeCondition(row({ kind: "year", min: "1990.5", max: "" }))).toBeNull();
        expect(serializeCondition(row({ kind: "playCount", min: "abc", max: "" }))).toBeNull();
        expect(serializeCondition(row({ kind: "playCount", min: "1e3", max: "" }))).toBeNull();
        expect(serializeCondition(row({ kind: "addedWithinDays", days: "0" }))).toBeNull();
        expect(serializeCondition(row({ kind: "lastPlayed", op: "within-days", days: "" }))).toBeNull();
    });

    it("accepts a decimal comma", () => {
        expect(serializeCondition(row({ kind: "duration", min: "", max: "3,5" }))).toEqual({ kind: "duration", maxSeconds: 210 });
    });

    it("drops days for 'never played' and keeps scale only when chosen", () => {
        expect(serializeCondition(row({ kind: "lastPlayed", op: "never", days: "" }))).toEqual({ kind: "lastPlayed", op: "never" });
        expect(serializeCondition(row({ kind: "key", key: "F#", scale: "" }))).toEqual({ kind: "key", key: "F#" });
        expect(serializeCondition(row({ kind: "key", key: "Db", scale: "minor" }))).toEqual({ kind: "key", key: "Db", scale: "minor" });
        expect(serializeCondition(row({ kind: "key", key: "H" }))).toBeNull();
    });

    it("validates the whole draft and reports the rows to fix", () => {
        const bad = row({ kind: "bpm", min: "", max: "" });
        const draft: RulesDraft = { match: "any", limit: "50", sort: "most-played", conditions: [row({ kind: "liked", liked: false }), bad] };
        const result = serializeRules(draft);
        expect(result).toEqual({ ok: false, invalidIds: [bad.id], limitInvalid: false, empty: false });

        const fixed = serializeRules({ ...draft, conditions: [draft.conditions[0]] });
        expect(fixed).toEqual({
            ok: true,
            rules: { version: 1, match: "any", limit: 50, sort: "most-played", conditions: [{ kind: "liked", value: false }] },
        });
    });

    it("requires at least one rule and a limit from 1 to 500", () => {
        expect(serializeRules({ ...defaultRulesDraft(), conditions: [] })).toMatchObject({ ok: false, empty: true });
        const one = [row({ kind: "liked" })];
        for (const limit of ["0", "501", "2.5", ""]) {
            expect(serializeRules({ ...defaultRulesDraft(), conditions: one, limit })).toMatchObject({ ok: false, limitInvalid: true });
        }
        expect(serializeRules({ ...defaultRulesDraft(), conditions: one, limit: "500" }).ok).toBe(true);
    });

    it("round-trips stored rules through the editable draft", () => {
        const rules: SmartRules = {
            version: 1,
            match: "all",
            limit: 250,
            sort: "bpm-desc",
            conditions: [
                { kind: "genre", op: "contains", value: "house" },
                { kind: "bpm", min: 118, max: 128 },
                { kind: "danceability", min: 0.7 },
                { kind: "mood", mood: "electronic", min: 0.4 },
                { kind: "key", key: "A", scale: "minor" },
                { kind: "year", min: 2000 },
                { kind: "duration", minSeconds: 150, maxSeconds: 420 },
                { kind: "liked", value: true },
                { kind: "playCount", max: 0 },
                { kind: "lastPlayed", op: "not-within-days", days: 60 },
                { kind: "lastPlayed", op: "never" },
                { kind: "addedWithinDays", days: 14 },
            ],
        };
        expect(serializeRules(rulesToDraft(rules))).toEqual({ ok: true, rules });
    });

    it("resets fields but keeps the row id when the kind changes", () => {
        const original = row({ kind: "genre", text: "rock" });
        const changed = changeConditionKind(original, "bpm");
        expect(changed.id).toBe(original.id);
        expect(changed.kind).toBe("bpm");
        expect(serializeCondition(changed)).toEqual({ kind: "bpm", min: 100, max: 130 });
    });
});
