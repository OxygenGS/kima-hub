import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { brandContrastColor, brandTextColor } from "../branding-context";

const FRONTEND = join(__dirname, "..", "..");
/** The only places the default accent may be written down. */
const BRANDING_DEFAULTS = new Set(["lib/branding-context.tsx", "lib/branding-server.ts"]);
const ACCENT = /#fca200|252\s*,\s*162\s*,\s*0/i;

function sourceFiles(dir: string): string[] {
    return readdirSync(dir).flatMap((name) => {
        const path = join(dir, name);
        if (name === "node_modules" || name === "__tests__" || name.startsWith(".")) return [];
        if (statSync(path).isDirectory()) return sourceFiles(path);
        return /\.(tsx?|css)$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
    });
}

const luminance = (hex: string) => {
    const c = [1, 3, 5].map((i) => {
        const v = parseInt(hex.slice(i, i + 2), 16) / 255;
        return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const contrast = (a: string, b: string) => {
    const [x, y] = [luminance(a), luminance(b)];
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};

describe("colours follow Settings > Branding", () => {
    it("has no hard-coded accent outside the branding defaults", () => {
        const offenders: string[] = [];
        for (const dir of ["app", "components", "features", "lib", "hooks"]) {
            for (const file of sourceFiles(join(FRONTEND, dir))) {
                const rel = relative(FRONTEND, file);
                if (BRANDING_DEFAULTS.has(rel)) continue;
                readFileSync(file, "utf8").split("\n").forEach((line, index) => {
                    // globals.css may declare the theme default once, as --color-brand itself.
                    if (rel === "app/globals.css" && /^\s*--color-brand:\s*#fca200;/.test(line)) return;
                    if (ACCENT.test(line)) offenders.push(`${rel}:${index + 1}`);
                });
            }
        }
        expect(offenders).toEqual([]);
    });

    it("derives every redesign token from the runtime branding variables", () => {
        const css = readFileSync(join(FRONTEND, "app/globals.css"), "utf8");
        const token = (name: string) => css.match(new RegExp(`\\n\\s*${name}:\\s*([^;]+);`))?.[1] ?? "";
        expect(token("--brand-tint-soft")).toContain("var(--color-brand)");
        expect(token("--brand-tint-strong")).toContain("var(--color-brand)");
        expect(token("--brand-ring")).toContain("var(--color-brand)");
        expect(token("--surface-1")).toBe("var(--bg-secondary)");
        expect(token("--surface-0")).toBe("var(--bg-primary)");
        expect(token("--color-brand-tint")).toBe("var(--brand-tint-soft)");
        expect(token("--color-brand-ink")).toBe("var(--color-brand-contrast)");
        expect(token("--color-brand-fg")).toBe("var(--color-brand-text)");
        expect(css).toMatch(/--color-on-brand:\s*var\(--color-brand-contrast\)/);
    });

    it("primitives and navigation use the accent variables, never a colour literal", () => {
        const files = [
            "components/ui/Button.tsx", "components/ui/Chip.tsx", "components/ui/Toggle.tsx", "components/ui/IconButton.tsx", "components/ui/AmbientGlow.tsx",
            "components/layout/DesktopNavigation.module.css", "components/layout/BottomNavigation.tsx", "components/layout/Sidebar.tsx",
            "features/studio/SoundLabTile.tsx", "features/studio/TransitionsTile.tsx",
            "components/player/FullPlayer.tsx", "components/player/PlayerDock.module.css",
            "components/player/OverlayPlayer.tsx", "components/player/OverlayPlayer.module.css",
            "components/player/MobilePlayer.tsx", "components/player/MobilePlayer.module.css",
            "components/player/PlayerStudioPanels.tsx",
            "features/settings/components/ui/SettingsLayout.tsx", "features/settings/components/ui/SettingsSidebar.tsx",
            "features/settings/components/ui/SettingsToggle.tsx", "features/settings/components/ui/SettingsInput.tsx",
            "features/settings/components/ui/fieldStyles.ts",
        ];
        for (const file of files) {
            const source = readFileSync(join(FRONTEND, file), "utf8");
            expect(source, file).toMatch(/var\(--color-brand|bg-brand|text-brand|brand-tint|outline-brand/);
            expect(source, file).not.toMatch(/#[0-9a-f]{6}\b|rgba?\(\s*\d+\s*,\s*\d+\s*,\s*\d+/i);
        }
    });

    it("Settings surfaces use the redesign tokens and no fixed hues", () => {
        const dir = join(FRONTEND, "features/settings/components");
        const files = [
            ...readdirSync(join(dir, "ui")).map((name) => join(dir, "ui", name)),
            ...readdirSync(join(dir, "sections")).filter((name) => !name.includes(".test.")).map((name) => join(dir, "sections", name)),
            join(FRONTEND, "app/settings/page.tsx"),
        ];
        for (const file of files) {
            const source = readFileSync(file, "utf8");
            const rel = relative(FRONTEND, file);
            // Hues outside the Branding/status tokens, and the old pre-redesign white borders.
            expect(source, rel).not.toMatch(/\b(?:text|bg|border|ring|from|to|via)-(?:red|amber|emerald|green|yellow|orange|blue|purple|pink|sky|indigo|violet|teal|cyan|lime|rose|fuchsia)-\d{2,3}\b/);
            expect(source, rel).not.toMatch(/border-white\/\d+/);
            expect(source, rel).not.toMatch(/#[0-9a-f]{6}\b|rgba?\(\s*\d+\s*,\s*\d+\s*,\s*\d+/i);
        }
    });

    it("computes readable accent text for any accent, including dark ones", () => {
        for (const accent of ["#fca200", "#3b82f6", "#101020", "#a855f7", "#ef4444", "#000000", "#ffffff"]) {
            const text = brandTextColor(accent, "#0a0a0a");
            expect(contrast(text, "#0a0a0a"), accent).toBeGreaterThanOrEqual(4.5);
            expect(contrast(brandContrastColor(accent), accent), accent).toBeGreaterThanOrEqual(4.5);
        }
        expect(brandTextColor("#fca200", "#0a0a0a")).toBe("#fdc359");
    });
});
