#!/usr/bin/env node
// Captures the README screenshots from a running `next dev` against a fully mocked API.
//   cd frontend && NEXT_PUBLIC_BACKEND_URL=http://127.0.0.1:9 npx next dev --webpack -p 3471
//   node scripts/readme-screenshots/capture.js [shot ...]
// Env: BASE_URL (default http://localhost:3471), OUT_DIR (default assets/screenshots), PROBE=1 logs requests.
const fs = require("fs");
const path = require("path");
const { chromium } = require(path.join(__dirname, "../../frontend/node_modules/playwright"));
const { handle } = require("./mock-api");

const BASE = process.env.BASE_URL || "http://localhost:3471";
const OUT = process.env.OUT_DIR || path.join(__dirname, "../../assets/screenshots");
const PROBE = !!process.env.PROBE;

const HIDE_DEV = `nextjs-portal, .tsqd-parent-container, .tsqd-open-btn-container, [data-nextjs-toast], #__next-build-watcher { display: none !important; }
*, *::before, *::after { caret-color: transparent !important; }`;

const DESKTOP = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 };
const MOBILE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };

async function settle(page, ms = 2500) {
    await page.waitForLoadState("networkidle").catch(() => {});
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(ms);
}

async function startPlaying(page) {
    // The dock's play button is the app's own control.
    const play = page.locator('[data-player-dock] button[aria-label="Play"], [data-mobile-player] button[aria-label="Play"]').first();
    await play.waitFor({ timeout: 20000 });
    await play.click();
    // Let the clock advance a little so the progress bar is not at 0:00.
    await page.evaluate(() => { const a = document.querySelector("audio"); if (a) a.currentTime = 47; });
    await page.waitForTimeout(1500);
}

async function playing(page, ms = 3000) {
    await settle(page, ms);
    await startPlaying(page);
}

/** Sound Lab on with the Warm preset, Auto DJ transitions: the app's own controls. */
async function studio(page) {
    await playing(page);
    await page.locator("[data-studio-page] button[role=switch]").first().click().catch((e) => console.log("  switch:", e.message.split("\n")[0]));
    await page.waitForTimeout(800);
    await page.getByRole("button", { name: "Warm", exact: true }).first().click().catch(() => {});
    await page.waitForTimeout(500);
    await page.getByRole("button", { name: "Auto DJ", exact: true }).first().click().catch(() => {});
    await page.waitForTimeout(800);
    // Clicking scrolls the tapped control into view on phones: back to the top.
    await page.evaluate(() => {
        window.scrollTo(0, 0);
        for (const el of document.querySelectorAll("*")) if (el.scrollTop > 0) el.scrollTop = 0;
    });
    await page.waitForTimeout(1200);
}

const SHOTS = {
    "desktop-home": { device: DESKTOP, path: "/", async run(page) { await playing(page, 3500); } },
    "desktop-library": { device: DESKTOP, path: "/collection?tab=albums", async run(page) { await playing(page); } },
    "desktop-artist": { device: DESKTOP, path: "/artist/ar-velvet-meridian", async run(page) { await playing(page); } },
    "desktop-album": { device: DESKTOP, path: "/album/al-slow-light-theory", async run(page) { await playing(page); } },
    "desktop-studio": { device: DESKTOP, path: "/studio", run: studio },
    "desktop-settings": { device: DESKTOP, path: "/settings#appearance", async run(page) {
        await playing(page);
        // Show the Appearance controls with a two-tone glow in the accent colour.
        await page.evaluate(() => {
            localStorage.setItem("kima-hub-layout-preferences-v1", JSON.stringify({ ambientGlow: 22, glowSource: "accent", glowStyle: "aurora" }));
            window.dispatchEvent(new Event("kima-hub-layout-preferences-change"));
        });
        await page.waitForTimeout(800);
    } },
    "desktop-command-palette": {
        device: DESKTOP, path: "/",
        async run(page) {
            await playing(page, 2500);
            await page.keyboard.press("Control+k");
            await page.waitForTimeout(600);
            await page.keyboard.type("neon", { delay: 60 });
            await page.waitForTimeout(1500);
        },
    },
    "desktop-now-playing": {
        device: DESKTOP, path: "/",
        async run(page) {
            await playing(page, 2500);
            await page.locator('[data-player-dock] button[aria-label="Expand player"]').first().click();
            await page.waitForTimeout(2500);
        },
    },
    "desktop-mood-mixer": {
        device: DESKTOP, path: "/",
        async run(page) {
            await playing(page, 2500);
            await page.getByRole("button", { name: "Mood Mixer" }).first().click();
            await page.waitForTimeout(2500);
        },
    },
    "desktop-vibe": {
        device: DESKTOP, path: "/vibe",
        async run(page) {
            await playing(page, 5000);
            await page.getByRole("button", { name: /close|dismiss/i }).last().click().catch(() => {});
            await page.waitForTimeout(1500);
        },
    },
    "mobile-home": { device: MOBILE, path: "/", async run(page) { await playing(page, 3500); } },
    "mobile-studio": { device: MOBILE, path: "/studio", run: studio },
    "mobile-now-playing": {
        device: MOBILE, path: "/",
        async run(page) {
            await playing(page, 2500);
            await page.locator('[data-mobile-player] button[aria-label="Expand player"]').first().click();
            await page.waitForTimeout(2500);
        },
    },
};

async function launch() {
    try {
        return await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] });
    } catch {
        return chromium.launch({
            executablePath: "/opt/pw-browsers/chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell",
            args: ["--autoplay-policy=no-user-gesture-required"],
        });
    }
}

(async () => {
    const names = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(SHOTS);
    fs.mkdirSync(OUT, { recursive: true });
    const browser = await launch();
    for (const name of names) {
        const shot = SHOTS[name];
        if (!shot) { console.error("unknown shot", name); continue; }
        const ctx = await browser.newContext({ ...shot.device, colorScheme: "dark", locale: "en-US", timezoneId: "Europe/Amsterdam" });
        await ctx.addInitScript(() => {
            localStorage.setItem("auth_token", "t");
            // Evening greeting regardless of when the capture runs.
            const RealDate = Date;
            const fixed = new RealDate("2026-12-03T19:30:00+01:00").getTime();
            const start = RealDate.now();
            class FakeDate extends RealDate {
                constructor(...a) { super(...(a.length ? a : [fixed + (RealDate.now() - start)])); }
                static now() { return fixed + (RealDate.now() - start); }
            }
            globalThis.Date = FakeDate;
        });
        const unknown = new Set();
        await ctx.route("**/api/**", (route) => handle(route, {
            log: PROBE ? (l) => console.log("  ", l) : null,
            unknown: (l) => unknown.add(l),
            ...(shot.mock || {}),
        }));
        const page = await ctx.newPage();
        page.on("pageerror", (e) => console.log("  pageerror:", e.message.slice(0, 300)));
        if (PROBE) page.on("console", (m) => m.type() === "error" && console.log("  console:", m.text().slice(0, 400)));
        await page.goto(BASE + shot.path, { waitUntil: "load", timeout: 180000 });
        await page.addStyleTag({ content: HIDE_DEV });
        try {
            await shot.run(page);
        } catch (e) {
            console.log("  step failed:", e.message.split("\n")[0]);
        }
        await page.addStyleTag({ content: HIDE_DEV });
        const file = path.join(OUT, name + ".png");
        await page.screenshot({ path: file });
        console.log(name, "->", file, unknown.size ? "unmocked: " + [...unknown].join(", ") : "");
        await ctx.close();
    }
    await browser.close();
})();
