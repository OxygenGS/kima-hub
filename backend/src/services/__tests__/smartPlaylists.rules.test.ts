/** Smart playlist rule validation and SQL composition, without a database. */
import {
    smartRulesSchema,
    parseSmartRules,
    conditionSql,
    takeManualRefreshSlot,
    resetManualRefreshSlots,
    MANUAL_REFRESH_INTERVAL_MS,
} from "../smartPlaylists";

const base = { version: 1, match: "all", conditions: [{ kind: "liked", value: true }] };
const NOW = new Date("2026-12-02T12:00:00Z");

describe("smart playlist rule schema", () => {
    it("applies the default limit and sort", () => {
        const parsed = smartRulesSchema.parse(base);
        expect(parsed.limit).toBe(100);
        expect(parsed.sort).toBe("random");
    });

    it("accepts every condition kind in its documented shape", () => {
        const rules = {
            version: 1,
            match: "any",
            limit: 500,
            sort: "energy-desc",
            conditions: [
                { kind: "genre", op: "contains", value: "synthwave" },
                { kind: "genre", op: "not-contains", value: "christmas" },
                { kind: "bpm", min: 100, max: 130 },
                { kind: "energy", min: 0.6 },
                { kind: "danceability", max: 0.4 },
                { kind: "valence", min: 0.2, max: 0.8 },
                { kind: "mood", mood: "relaxed", min: 0.5 },
                { kind: "key", key: "F#", scale: "minor" },
                { kind: "year", min: 1980, max: 1989 },
                { kind: "duration", minSeconds: 60, maxSeconds: 600 },
                { kind: "liked", value: false },
                { kind: "playCount", min: 0, max: 0 },
                { kind: "lastPlayed", op: "not-within-days", days: 90 },
                { kind: "lastPlayed", op: "never" },
                { kind: "addedWithinDays", days: 30 },
            ],
        };
        expect(smartRulesSchema.safeParse(rules).success).toBe(true);
    });

    it.each([
        ["an unknown version", { ...base, version: 2 }],
        ["no conditions", { ...base, conditions: [] }],
        ["more than 20 conditions", { ...base, conditions: Array.from({ length: 21 }, () => base.conditions[0]) }],
        ["a limit above 500", { ...base, limit: 501 }],
        ["a limit of 0", { ...base, limit: 0 }],
        ["an unknown sort", { ...base, sort: "loudest" }],
        ["an unknown match", { ...base, match: "none" }],
        ["an unknown top-level key", { ...base, extra: true }],
        ["an unknown condition kind", { ...base, conditions: [{ kind: "artist", value: "x" }] }],
        ["an extra condition key", { ...base, conditions: [{ kind: "liked", value: true, sql: "1=1" }] }],
        ["an empty genre", { ...base, conditions: [{ kind: "genre", op: "contains", value: "  " }] }],
        ["a 61-character genre", { ...base, conditions: [{ kind: "genre", op: "contains", value: "x".repeat(61) }] }],
        ["energy above 1", { ...base, conditions: [{ kind: "energy", min: 1.5 }] }],
        ["a range with no bounds", { ...base, conditions: [{ kind: "bpm" }] }],
        ["an inverted range", { ...base, conditions: [{ kind: "year", min: 2000, max: 1990 }] }],
        ["an unknown mood", { ...base, conditions: [{ kind: "mood", mood: "angsty", min: 0.5 }] }],
        ["an unknown key", { ...base, conditions: [{ kind: "key", key: "H" }] }],
        ["within-days without days", { ...base, conditions: [{ kind: "lastPlayed", op: "within-days" }] }],
        ["days above 3650", { ...base, conditions: [{ kind: "addedWithinDays", days: 3651 }] }],
        ["a non-boolean like", { ...base, conditions: [{ kind: "liked", value: "yes" }] }],
    ])("rejects %s", (_label, rules) => {
        expect(smartRulesSchema.safeParse(rules).success).toBe(false);
        expect(parseSmartRules(rules)).toBeNull();
    });
});

describe("condition SQL", () => {
    it("binds user-supplied genre text as a parameter, escaping LIKE wildcards", () => {
        const sql = conditionSql({ kind: "genre", op: "contains", value: "50%_off'; DROP" }, "owner-1", NOW);
        expect(sql.sql).not.toContain("DROP");
        expect(sql.values).toContain("%50\\%\\_off'; DROP%");
        // Tag tables, album and artist genre lists are all consulted.
        expect(sql.sql).toContain('"TrackGenre"');
        expect(sql.sql).toContain('al."userGenres"');
        expect(sql.sql).toContain('ar.genres');
    });

    it("negates genre and like conditions", () => {
        expect(conditionSql({ kind: "genre", op: "not-contains", value: "x" }, "o", NOW).sql.trim()).toMatch(/^NOT /);
        const liked = conditionSql({ kind: "liked", value: false }, "owner-1", NOW);
        expect(liked.sql.trim()).toMatch(/^NOT EXISTS/);
        expect(liked.values).toContain("owner-1");
    });

    it("matches both spellings of a pitch", () => {
        const sql = conditionSql({ kind: "key", key: "F#", scale: "minor" }, "o", NOW);
        expect(sql.values).toEqual(expect.arrayContaining(["f#", "gb", "minor"]));
    });

    it("uses the album's effective year", () => {
        const sql = conditionSql({ kind: "year", max: 1990 }, "o", NOW);
        expect(sql.sql).toContain('coalesce(al."displayYear", al."originalYear", al.year)');
        expect(sql.values).toEqual([1990]);
    });

    it("turns day windows into absolute cutoffs", () => {
        const sql = conditionSql({ kind: "lastPlayed", op: "within-days", days: 10 }, "o", NOW);
        expect(sql.values).toEqual([new Date("2026-11-22T12:00:00Z")]);
        const notWithin = conditionSql({ kind: "lastPlayed", op: "not-within-days", days: 10 }, "o", NOW);
        expect(notWithin.sql).toContain("pc.last IS NULL OR");
        expect(conditionSql({ kind: "lastPlayed", op: "never" }, "o", NOW).sql).toBe("pc.n IS NULL");
    });
});

describe("manual refresh rate limit", () => {
    beforeEach(() => resetManualRefreshSlots());

    it("allows one refresh per playlist per interval", () => {
        expect(takeManualRefreshSlot("p1", 1_000)).toBe(0);
        expect(takeManualRefreshSlot("p1", 4_000)).toBe(MANUAL_REFRESH_INTERVAL_MS - 3_000);
        expect(takeManualRefreshSlot("p2", 4_000)).toBe(0);
        expect(takeManualRefreshSlot("p1", 1_000 + MANUAL_REFRESH_INTERVAL_MS)).toBe(0);
    });
});
