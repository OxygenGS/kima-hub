/**
 * What's New in German, French and Spanish (from v1.36.0): every item is
 * translated against the exact English the server sends, and link targets,
 * keys and older releases stay untouched.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { localizeRelease } from "../i18n/release-copy";

interface Spec {
    release: {
        version: string;
        title: string;
        summary: string;
        items: { kind: string; key: string; title: string; summary: string; body: string; links: { label: string; href: string }[] }[];
    };
}
const spec = (version: string): Spec["release"] =>
    (JSON.parse(readFileSync(join(__dirname, `../../../.github/releases/v${version}.json`), "utf8")) as Spec).release;

describe.each(["de", "fr", "es"] as const)("%s release notes", (locale) => {
    it.each(["1.36.0", "1.37.0"])("translates every field of v%s", (version) => {
        const release = spec(version);
        const localized = localizeRelease(release, locale);
        expect(localized.title).not.toBe(release.title);
        expect(localized.summary).not.toBe(release.summary);
        release.items.forEach((item, index) => {
            const out = localized.items[index];
            expect(out.key).toBe(item.key);
            expect(out.kind).toBe(item.kind);
            expect(out.summary).not.toBe(item.summary);
            expect(out.body).not.toBe(item.body);
            expect(out.links.map((l) => l.href)).toEqual(item.links.map((l) => l.href));
            out.links.forEach((link, i) => expect(link.label).not.toBe(item.links[i].label));
        });
    });

    it("keeps older releases in the server's English", () => {
        const older = { version: "1.35.0", title: "T", summary: "S", items: [] };
        expect(localizeRelease(older, locale)).toEqual(older);
    });

    it("keeps changed English text instead of a stale translation", () => {
        const release = { ...spec("1.37.0"), title: "Kima Hub 1.37.0 — Edited" };
        expect(localizeRelease(release, locale).title).toBe("Kima Hub 1.37.0 — Edited");
    });
});
