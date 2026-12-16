import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { RELEASES } from "../catalog";
import { byDate } from "../index";

describe("in-app release catalog matches the build", () => {
    const metadata = JSON.parse(
        readFileSync(resolve(__dirname, "../../../../package.json"), "utf8"),
    ) as { version: string };

    it("includes an entry for the exact package version", () => {
        const current = RELEASES.find((release) => release.version === metadata.version);
        expect(current).toBeDefined();
        expect(current?.items.length).toBeGreaterThan(0);
    });

    it("counts the package version as the newest release, also next to another release of the same day", () => {
        expect([...RELEASES].sort(byDate).at(-1)?.version).toBe(metadata.version);
        const day = { ...RELEASES[0], date: "2026-12-16" };
        const sameDay = [{ ...day, version: "1.48.10" }, { ...day, version: "1.48.9" }];
        expect(sameDay.sort(byDate).map((release) => release.version)).toEqual(["1.48.9", "1.48.10"]);
    });

    it("keeps versions and item keys unique", () => {
        expect(new Set(RELEASES.map((release) => release.version)).size).toBe(RELEASES.length);
        for (const release of RELEASES) {
            expect(release.title.trim()).not.toBe("");
            expect(release.summary.trim()).not.toBe("");
            expect(new Set(release.items.map((item) => item.key)).size).toBe(release.items.length);
        }
    });

    it("presents v1.18 as an opt-in, non-importing staged release with a backup warning", () => {
        const release = RELEASES.find((entry) => entry.version === "1.18.0");
        expect(release).toBeDefined();
        expect(release?.items.every(item => item.kind === "note")).toBe(true);
        expect(release?.items.some(item => item.key === "fork.118.downloads")).toBe(true);
        expect(release?.items.some(item =>
            item.key === "fork.118.upgrade" && item.body.includes("/data")
        )).toBe(true);
        expect(release?.items.some(item =>
            item.key === "fork.118.importer" && item.body.includes("Importer v5")
        )).toBe(true);
        expect(release?.items.some(item =>
            item.key === "fork.118.verify" && item.body.includes("disabled-by-default")
        )).toBe(true);
    });

    it("includes the published Turbo and UI 2.0 history", () => {
        const turbo = RELEASES.find((release) => release.version === "1.12.0");
        expect(turbo?.title).toContain("Project Turbo");
        expect(turbo?.items.some((item) => item.key === "fork.1120.ui")).toBe(true);
        expect(turbo?.items.every((item) => item.kind === "note")).toBe(true);
    });
});
