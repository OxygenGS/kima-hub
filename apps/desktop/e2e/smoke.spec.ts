// About the shell alone, with a stand-in for the server: runs on every system the shell is built
// for, also against the packaged build (KIMAHUB_EXECUTABLE).
import { expect, test, type ElectronApplication } from "@playwright/test";
import { chooser, emptyProfile, launch, openedOutside, savedSettings, standIn, stranger, windowAt } from "./support";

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
