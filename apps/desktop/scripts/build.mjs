// Bundles the parts of the shell: the main process, the three preload scripts, the chooser page and the mini player.
import { build } from "esbuild";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.join(root, "dist");
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });

const common = { bundle: true, sourcemap: false, logLevel: "warning", target: "es2022" };
await build({ ...common, entryPoints: [path.join(root, "src/main/main.ts")], outfile: path.join(out, "main.js"), platform: "node", format: "cjs", external: ["electron"] });
for (const name of ["page", "chooser", "mini"]) {
    await build({ ...common, entryPoints: [path.join(root, `src/preload/${name}.ts`)], outfile: path.join(out, `preload-${name}.js`), platform: "node", format: "cjs", external: ["electron"] });
}
await build({ ...common, entryPoints: [path.join(root, "src/chooser/chooser.ts")], outfile: path.join(out, "chooser.js"), platform: "browser", format: "iife" });
for (const file of ["chooser.html", "chooser.css"]) fs.copyFileSync(path.join(root, "src/chooser", file), path.join(out, file));
await build({ ...common, entryPoints: [path.join(root, "src/mini/mini.ts")], outfile: path.join(out, "mini.js"), platform: "browser", format: "iife" });
for (const file of ["mini.html", "mini.css"]) fs.copyFileSync(path.join(root, "src/mini", file), path.join(out, file));

// The chooser and the mini player wear Kima's colours and typeface, read from where the web app's are kept.
const tokens = JSON.parse(fs.readFileSync(path.join(root, "../shared/design/tokens.json"), "utf8"));
const rgba = ({ hex, alpha }) => {
    const [r, g, b] = [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));
    return alpha === 1 ? hex : `rgba(${r}, ${g}, ${b}, ${alpha})`;
};
const kebab = (name) => name.replace(/[A-Z0-9]/g, (letter) => `-${letter.toLowerCase()}`);
const variables = [
    ...Object.entries(tokens.color).map(([name, colour]) => `    --${kebab(name)}: ${rgba(colour)};`),
    ...Object.entries(tokens.radius).map(([name, size]) => `    --radius-${kebab(name)}: ${size}px;`),
    `    --motion: ${tokens.motion.durationMs}ms cubic-bezier(${tokens.motion.easing.join(", ")});`,
];
fs.writeFileSync(path.join(out, "tokens.css"), `/* Generated from apps/shared/design/tokens.json. */\n:root {\n${variables.join("\n")}\n}\n`);
fs.copyFileSync(path.join(root, "../../frontend/public/fonts/montserrat-latin.woff2"), path.join(out, "montserrat-latin.woff2"));
// The Windows installer shows the licence before it installs; it is the repository's own, unchanged.
fs.copyFileSync(path.join(root, "../../LICENSE"), path.join(out, "license.txt"));
fs.cpSync(path.join(root, "src/assets"), path.join(out, "icons"), { recursive: true });
