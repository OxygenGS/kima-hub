#!/usr/bin/env node
// Palette-quantizes PNGs in place with sharp so README images stay small.
//   node scripts/readme-screenshots/optimize.js assets/screenshots/*.png assets/social-card.png
const fs = require("fs");
const path = require("path");
const sharp = require(path.join(__dirname, "../../frontend/node_modules/sharp"));

(async () => {
    for (const file of process.argv.slice(2)) {
        const before = fs.statSync(file).size;
        const out = await sharp(file).png({ palette: true, quality: 90, effort: 10, compressionLevel: 9, dither: 0.6 }).toBuffer();
        if (out.length < before) fs.writeFileSync(file, out);
        console.log(`${path.basename(file)}: ${Math.round(before / 1024)} KB -> ${Math.round(Math.min(out.length, before) / 1024)} KB`);
    }
})();
