// The Kima look, taken from the web app's stylesheet so the apps cannot drift from it.
//
//   node apps/shared/design/tokens.mjs            rewrite tokens.json from the stylesheet
//   node apps/shared/design/tokens.mjs --check    fail when tokens.json is out of date
//
// Colours the instance owner can change (the accent and the backgrounds, Settings → Branding) are
// defaults here; the apps apply the instance's own values from /api/branding at runtime, as the web app does.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
export const STYLESHEET = path.resolve(here, "../../../frontend/app/globals.css");
export const TOKENS_FILE = path.join(here, "tokens.json");

/** Token name → the stylesheet's custom property. Add a line here to give the apps another token. */
const COLORS = {
    brand: "--color-brand",
    brandHover: "--color-brand-hover",
    brandLight: "--color-brand-light",
    brandDark: "--color-brand-dark",
    onBrand: "--color-brand-contrast",
    brandText: "--color-brand-text",
    ambient: "--color-ambient",
    success: "--color-success",
    warning: "--color-warning",
    danger: "--color-danger",
    dangerLight: "--color-danger-light",
    background: "--bg-primary",
    surface1: "--bg-secondary",
    surface2: "--bg-tertiary",
    surface3: "--bg-hover",
    borderSubtle: "--border-subtle",
    borderStrong: "--border-strong",
    borderInteractive: "--border-interactive",
    borderFocus: "--border-focus",
    textPrimary: "--text-primary",
    textSecondary: "--text-secondary",
    textMuted: "--text-muted",
};

const RADII = {
    control: "--radius-control",
    card: "--radius-card",
    tile: "--radius-tile",
};

/** The first value the stylesheet gives a custom property. */
export function declared(css, property) {
    const found = new RegExp(`(?:^|[\\s;{])${property}:\\s*([^;]+);`, "m").exec(css);
    if (!found) throw new Error(`${property} is not declared in the stylesheet`);
    return found[1].trim();
}

/** A CSS colour as { hex, alpha }. Only the forms the stylesheet uses for these tokens. */
export function color(value) {
    const hex = /^#([0-9a-f]{6})$/i.exec(value);
    if (hex) return { hex: `#${hex[1].toLowerCase()}`, alpha: 1 };
    const rgb = /^rgb\((\d{1,3}) (\d{1,3}) (\d{1,3})(?: \/ (0?\.\d+|1|0))?\)$/.exec(value);
    if (rgb) {
        const channels = rgb.slice(1, 4).map(Number);
        if (channels.some((channel) => channel > 255)) throw new Error(`Not a colour: ${value}`);
        return {
            hex: `#${channels.map((channel) => channel.toString(16).padStart(2, "0")).join("")}`,
            alpha: rgb[4] === undefined ? 1 : Number(rgb[4]),
        };
    }
    throw new Error(`A colour the token reader does not understand: ${value}`);
}

/** A CSS length in rem or px, as density-independent pixels (1rem = 16). */
export function length(value) {
    const found = /^(\d*\.?\d+)(rem|px)$/.exec(value);
    if (!found) throw new Error(`A length the token reader does not understand: ${value}`);
    return Number(found[1]) * (found[2] === "rem" ? 16 : 1);
}

export function tokensFrom(css) {
    const bezier = /^cubic-bezier\(([^)]+)\)$/.exec(declared(css, "--default-transition-timing-function"));
    if (!bezier) throw new Error("The default easing is not a cubic-bezier");
    return {
        source: "frontend/app/globals.css",
        color: Object.fromEntries(Object.entries(COLORS).map(([name, property]) => [name, color(declared(css, property))])),
        radius: Object.fromEntries(Object.entries(RADII).map(([name, property]) => [name, length(declared(css, property))])),
        motion: {
            durationMs: Number(/^(\d+)ms$/.exec(declared(css, "--default-transition-duration"))[1]),
            easing: bezier[1].split(",").map((part) => Number(part.trim())),
        },
        font: { family: "Montserrat" },
    };
}

export const asFile = (tokens) => `${JSON.stringify(tokens, null, 2)}\n`;

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const next = asFile(tokensFrom(fs.readFileSync(STYLESHEET, "utf8")));
    if (process.argv.includes("--check")) {
        if (!fs.existsSync(TOKENS_FILE) || fs.readFileSync(TOKENS_FILE, "utf8") !== next) {
            console.error("apps/shared/design/tokens.json is out of date with frontend/app/globals.css.");
            console.error("Run: node apps/shared/design/tokens.mjs   and commit the result.");
            process.exit(1);
        }
        console.log("Design tokens are up to date.");
    } else {
        fs.writeFileSync(TOKENS_FILE, next);
        console.log("Wrote apps/shared/design/tokens.json");
    }
}
