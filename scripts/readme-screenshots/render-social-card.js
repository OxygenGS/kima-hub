#!/usr/bin/env node
// Renders social-card.html to assets/social-card.png (1280×640). Run after capture.js.
const path = require("path");
const { chromium } = require(path.join(__dirname, "../../frontend/node_modules/playwright"));

(async () => {
    let browser;
    try {
        browser = await chromium.launch();
    } catch {
        browser = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell" });
    }
    const page = await browser.newPage({ viewport: { width: 1280, height: 640 } });
    await page.goto("file://" + path.join(__dirname, "social-card.html"));
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(__dirname, "../../assets/social-card.png") });
    await browser.close();
})();
