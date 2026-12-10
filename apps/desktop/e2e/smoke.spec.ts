// About the shell alone, with a stand-in for the server: runs on every system the shell is built
// for, also against the packaged build (KIMAHUB_EXECUTABLE).
import { expect, test, type ElectronApplication, type Page } from "@playwright/test";
import { chooser, emptyProfile, launch, LINK_CODE, miniPlayer, openedOutside, savedKeys, savedSettings, standIn, stranger, windowAt, type StandIn } from "./support";

let app: ElectronApplication | null = null;

test.afterEach(async () => {
    await app?.close().catch(() => undefined);
    app = null;
});

test("starts, finds a server, shows it in a locked window, and remembers it and the window's size", async () => {
    const profile = emptyProfile();
    const server = await standIn();
    const other = await stranger();
    try {
        app = await launch(profile);
        const first = await chooser(app);
        await expect(first.locator("h1")).toHaveText("Connect to your Kima server");
        await first.fill("#address", server.url);
        await first.click("#connect");
        await expect(first.locator("#plain-body")).toContainText("uses http");
        await first.click("#continue");
        // A new server asks how to sign in; here the window does it, as in a browser.
        await expect(first.locator("h1")).toHaveText("Sign in on this computer");
        await first.click("#use-window");

        const page = await windowAt(app, server.url);
        await expect(page.locator("#home")).toHaveText("Stand-in");
        expect(app.windows()).toHaveLength(1);
        expect(savedSettings(profile)).toMatchObject({ servers: [{ address: `${server.url}/`, name: "Stand-in" }], current: `${server.url}/` });

        expect(await page.evaluate(() => [typeof (globalThis as Record<string, unknown>).require, typeof (globalThis as Record<string, unknown>).process])).toEqual(["undefined", "undefined"]);
        await page.evaluate((url) => {
            location.href = url;
        }, `${other.url}/away`);
        await expect.poll(() => openedOutside(app!)).toEqual([`${other.url}/away`]);
        expect(other.hits()).toBe(0);
        expect(page.url().startsWith(server.url)).toBe(true);

        await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.setSize(900, 640));
        await app.close();

        app = await launch(profile);
        await expect((await windowAt(app, server.url)).locator("#home")).toHaveText("Stand-in");
        const size = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.getSize());
        expect(size).toEqual([900, 640]);
    } finally {
        await server.close();
        await other.close();
    }
});

/** Asks the stand-in something from its own page, as the web app would, and gives the status of the answer. */
const ask = (page: Page, path: string, method = "GET") =>
    page.evaluate(([to, how]) => (globalThis as unknown as { ask: (path: string, method: string) => Promise<number> }).ask(to!, how!), [path, method]);

/** Ctrl+Shift+M (Cmd+Shift+M on a Mac), typed into the server's window as a keyboard would. */
const shortcut = () =>
    app!.evaluate(({ BrowserWindow }) => {
        const main = BrowserWindow.getAllWindows().find((candidate) => /^https?:/.test(candidate.webContents.getURL()))!;
        const modifiers: ("shift" | "control" | "meta")[] = ["shift", process.platform === "darwin" ? "meta" : "control"];
        main.webContents.sendInputEvent({ type: "keyDown", keyCode: "M", modifiers });
        main.webContents.sendInputEvent({ type: "keyUp", keyCode: "M", modifiers });
    });

/** Starts the shell, finds the stand-in, and stops at the question how to sign in. */
async function reach(profile: string, server: StandIn): Promise<Page> {
    app = await launch(profile);
    const page = await chooser(app);
    await page.fill("#address", server.url);
    await page.click("#connect");
    await page.click("#continue");
    await expect(page.locator("h1")).toHaveText("Sign in on this computer");
    return page;
}

test("a new server asks how to sign in: with a keychain this computer is linked and its key kept sealed, without one the shell says so and the window signs in", async () => {
    const profile = emptyProfile();
    const server = await standIn();
    try {
        const first = await reach(profile, server);
        await expect(first.locator("#use-window")).toBeVisible();
        // Playwright starts the application with the engine's fixed-password store on Linux and its
        // stand-in keychain on a Mac. So on Linux this test always finds no keychain, and on Windows
        // (DPAPI) and macOS it links; the real keychain of a Mac and a Linux keyring are tried by hand.
        const keychain = (await first.locator("#link").count()) > 0;
        test.info().annotations.push({ type: "keychain", description: keychain ? "present: this computer was linked" : "absent: the window signed in" });

        if (!keychain) {
            await expect(first.locator("#no-keychain")).toContainText("no keychain that Kima Hub can use");
            await first.click("#use-window");
            const page = await windowAt(app!, server.url);
            await expect(page.locator("#home")).toHaveText("Stand-in");
            // As in a browser: the shell adds nothing to the page's requests, and keeps no key.
            expect(await ask(page, "/api/auth/me")).toBe(401);
            expect(server.asked.filter((request) => request.key !== null || request.client !== null)).toEqual([]);
            expect(savedKeys(profile)).toBeNull();
            return;
        }

        await first.click("#link");
        await first.fill("#code", "zzz999");
        await first.click("#start");
        await expect(first.locator("#error")).toHaveText("The server does not know this code. Check it and try again.");

        await first.fill("#code", "abc-234");
        await first.fill("#device-name", "Test computer");
        await first.click("#start");
        const waiting = await server.waiting();
        expect(waiting).toMatchObject({ code: LINK_CODE, deviceName: "Test computer" });
        expect(waiting.pairingNumber).toMatch(/^\d{4}$/);
        await expect(first.locator("#pairing")).toContainText(waiting.pairingNumber);
        const key = server.approve();

        const page = await windowAt(app!, server.url);
        await expect(page.locator("#home")).toHaveText("Stand-in");
        expect(app!.windows()).toHaveLength(1);
        // The key signs the page's requests to the API, added outside the page; pages themselves carry none.
        expect(await ask(page, "/api/auth/me")).toBe(200);
        const me = server.asked.filter((request) => request.path === "/api/auth/me").at(-1)!;
        expect(me.key).toBe(key);
        expect(me.client).toMatch(/^desktop; \S+; \d+$/);
        expect(server.asked.filter((request) => !request.path.startsWith("/api/") && request.key !== null)).toEqual([]);
        // The cover the shell fetches for the mini player is signed in the same way, and the mini player gets the picture.
        await page.evaluate(() => (globalThis as unknown as { startPlaying: () => void }).startPlaying());
        await shortcut();
        const mini = await miniPlayer(app!);
        await expect.poll(() => mini.locator("#cover img").getAttribute("src")).toMatch(/^data:image\/png;base64,/);
        expect(server.asked.filter((request) => request.path === "/api/library/cover-art/1").at(-1)!.key).toBe(key);
        await mini.click("#close");
        await expect.poll(() => app!.windows().length).toBe(1);
        // On disk the key is only what the keychain made of it.
        expect(savedKeys(profile)).toContain(server.url);
        expect(savedKeys(profile)).not.toContain(key);
        expect(JSON.stringify(savedSettings(profile))).not.toContain(key);

        // A token an earlier sign-in in the window left behind does not survive a linked start; the rest does.
        const part = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
        const token = `${part({ alg: "HS256", typ: "JWT" })}.${part({ userId: "stand-in-user", tokenVersion: 1 })}.${"s1G_n-".repeat(8)}`;
        await page.evaluate((left) => {
            localStorage.setItem("auth_token", left);
            localStorage.setItem("volume", "0.8");
        }, token);
        await app!.close();
        app = await launch(profile);
        const again = await windowAt(app, server.url);
        await expect(again.locator("#home")).toHaveText("Stand-in");
        expect(await ask(again, "/api/auth/me")).toBe(200);
        expect(await again.evaluate(() => [localStorage.getItem("auth_token"), localStorage.getItem("volume")])).toEqual([null, "0.8"]);

        // The key is removed from the account on the server: back to the question, with nothing kept.
        server.keys.clear();
        await ask(again, "/api/auth/me").catch(() => undefined);
        const removed = await chooser(app);
        await expect(removed.locator("#notice")).toHaveText("This device was removed from your account. Link it again to continue.");
        expect(app.windows()).toHaveLength(1);
        expect(JSON.parse(savedKeys(profile)!)).toMatchObject({ keys: {}, leaving: [] });

        // Linked again, then "sign out" as the web app does it: the key goes from the account and from here.
        await removed.click("#link");
        await removed.fill("#code", LINK_CODE);
        await removed.click("#start");
        await server.waiting();
        const second = server.approve();
        const third = await windowAt(app, server.url);
        expect(await ask(third, "/api/auth/me")).toBe(200);
        await ask(third, "/api/auth/logout", "POST").catch(() => undefined);
        const out = await chooser(app);
        await expect(out.locator("h1")).toHaveText("Sign in on this computer");
        await expect.poll(() => server.keys.has(second)).toBe(false);
        expect(server.asked.some((request) => request.method === "DELETE" && request.path === "/api/api-keys/current" && request.key === second)).toBe(true);
        await expect.poll(() => JSON.parse(savedKeys(profile)!)).toMatchObject({ keys: {}, leaving: [] });
        expect(savedKeys(profile)).not.toContain(second);
    } finally {
        await server.close();
    }
});

test("the mini player shows what the page plays, presses the page's own buttons, and is a local page that reaches nothing", async () => {
    const profile = emptyProfile();
    const server = await standIn();
    try {
        const first = await reach(profile, server);
        await first.click("#use-window");
        const page = await windowAt(app!, server.url);
        await expect(page.locator("#home")).toHaveText("Stand-in");
        await page.evaluate(() => (globalThis as unknown as { startPlaying: () => void }).startPlaying());

        await shortcut();
        const mini = await miniPlayer(app!);
        await expect(mini.locator("#title")).toHaveText("Track 1");
        await expect(mini.locator("#artist")).toHaveText("Stand-in Band");
        await expect(mini.locator("#toggle")).toHaveAttribute("aria-label", "Pause");
        // The cover arrives as the picture itself: the shell fetched it, the mini player loads nothing.
        await expect.poll(() => mini.locator("#cover img").getAttribute("src")).toMatch(/^data:image\/png;base64,/);

        const facts = await app!.evaluate(({ BrowserWindow }) => {
            const window = BrowserWindow.getAllWindows().find((candidate) => candidate.webContents.getURL().endsWith("/mini.html"))!;
            return { onTop: window.isAlwaysOnTop(), resizable: window.isResizable() };
        });
        expect(facts).toEqual({ onTop: true, resizable: false });
        expect(await mini.evaluate(() => [typeof (globalThis as Record<string, unknown>).require, typeof (globalThis as Record<string, unknown>).process])).toEqual(["undefined", "undefined"]);
        const before = server.asked.length;
        expect(await mini.evaluate((url) => fetch(url).then(() => "reached", () => "refused"), `${server.url}/api/client/info`)).toBe("refused");
        expect(server.asked.length).toBe(before);

        await mini.click("#next");
        await expect(mini.locator("#title")).toHaveText("Track 2");
        await mini.click("#previous");
        await expect(mini.locator("#title")).toHaveText("Track 1");
        await mini.click("#toggle");
        await expect.poll(() => page.evaluate(() => navigator.mediaSession.playbackState)).toBe("paused");
        await expect(mini.locator("#toggle")).toHaveAttribute("aria-label", "Play");

        // Nothing loaded in the player: the mini player says so, and its buttons rest.
        await page.evaluate(() => {
            navigator.mediaSession.metadata = null;
        });
        await expect(mini.locator("#title")).toHaveText("Nothing playing");
        await expect(mini.locator("#toggle")).toBeDisabled();

        await mini.click("#close");
        await expect.poll(() => app!.windows().length).toBe(1);
        // The same key opens it again and closes it.
        await shortcut();
        await miniPlayer(app!);
        await shortcut();
        await expect.poll(() => app!.windows().length).toBe(1);
        expect(page.url().startsWith(server.url)).toBe(true);
    } finally {
        await server.close();
    }
});
