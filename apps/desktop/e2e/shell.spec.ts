import { expect, test, type ElectronApplication, type Page } from "@playwright/test";
import { CLIENT_HEADER, clientIdentity, KEY_HEADER, keyState, link, readCode, removeKey, signs, type LinkWire } from "../src/shared/link";
import { chooser, emptyProfile, firstAlbum, KIMA, launch, LISTENER, openedOutside, savedSettings, seedSettings, selfSigned, signIn, stranger, windowAt } from "./support";

let app: ElectronApplication | null = null;

test.afterEach(async () => {
    await app?.close().catch(() => undefined);
    app = null;
});

/** Chooses the test server in a fresh shell and returns its window. */
async function connect(profile: string) {
    app = await launch(profile);
    const page = await chooser(app);
    await page.fill("#address", KIMA.replace(/^http:\/\//, ""));
    await page.click("#connect");
    // No scheme was typed: https is tried, nothing answers there, http is found and asked about.
    await expect(page.locator("#plain-body")).toContainText(`${KIMA} uses http`);
    await page.click("#continue");
    // A new server asks how to sign in. These tests sign in in the window, as in a browser.
    await page.click("#use-window");
    return windowAt(app, KIMA);
}

/** Kima's own page is on screen: its document arrived over this connection and was accepted. */
const shows = (page: Page) => expect.poll(() => page.title(), { timeout: 60_000 }).toContain("Kima");

test("first run: the chooser explains what is wrong with an address and asks before using http", async () => {
    const profile = emptyProfile();
    app = await launch(profile);
    const page = await chooser(app);
    await expect(page.locator("h1")).toHaveText("Connect to your Kima server");

    await page.click("#connect");
    await expect(page.locator("#error")).toHaveText("Enter the address of your server.");
    await page.fill("#address", "ftp://example.org");
    await page.click("#connect");
    await expect(page.locator("#error")).toHaveText("The address must start with http:// or https://.");

    const other = await stranger();
    try {
        await page.fill("#address", other.url);
        await page.click("#connect");
        await expect(page.locator("#error")).toHaveText("This is not a Kima Hub server.");
    } finally {
        await other.close();
    }

    await page.fill("#address", KIMA);
    await page.keyboard.press("Enter");
    await expect(page.locator("h1")).toHaveText("This connection is not encrypted");
    await page.click("#back");
    await expect(page.locator("#address")).toHaveValue(KIMA);
    expect(app.windows()).toHaveLength(1);

    await page.click("#connect");
    await page.click("#continue");
    await expect(page.locator("h1")).toHaveText("Sign in on this computer");
    await page.click("#use-window");
    const server = await windowAt(app, KIMA);
    await server.waitForURL((url) => url.pathname.startsWith("/login"));
    expect(savedSettings(profile)).toMatchObject({ servers: [{ address: `${KIMA}/`, name: expect.any(String) }], current: `${KIMA}/` });
    expect(savedSettings(profile).servers[0]).not.toHaveProperty("pin");
});

test("signs in, plays, and the tray's buttons press the page's own; the next start is signed in at once", async () => {
    const profile = emptyProfile();
    const page = await connect(profile);
    await signIn(page);

    await page.goto(`${KIMA}/album/${await firstAlbum()}`);
    await page.waitForSelector("[data-track-row]", { timeout: 120_000 });
    for (let i = 0; i < 3 && (await page.locator('[role="dialog"]').count()) > 0; i += 1) await page.keyboard.press("Escape");
    await page.locator("[data-track-row]").first().dblclick();
    await expect.poll(() => page.evaluate(() => navigator.mediaSession.playbackState), { timeout: 60_000 }).toBe("playing");

    // What the tray's Play / Pause and Next do, short of the click on the menu itself.
    const press = (action: string) =>
        app!.evaluate(({ BrowserWindow }, wanted) => BrowserWindow.getAllWindows()[0]!.webContents.executeJavaScript(`window.__kimahubTransport(${JSON.stringify(wanted)})`, true), action);
    expect(await press("toggle")).toBe(true);
    await expect.poll(() => page.evaluate(() => navigator.mediaSession.playbackState)).toBe("paused");
    expect(await press("toggle")).toBe(true);
    await expect.poll(() => page.evaluate(() => navigator.mediaSession.playbackState)).toBe("playing");
    const first = await page.evaluate(() => navigator.mediaSession.metadata?.title);
    expect(await press("nexttrack")).toBe(true);
    await expect.poll(() => page.evaluate(() => navigator.mediaSession.metadata?.title)).not.toBe(first);

    await app!.close();
    app = await launch(profile);
    const again = await windowAt(app, KIMA);
    await again.waitForLoadState("domcontentloaded");
    await expect.poll(() => new URL(again.url()).pathname.startsWith("/login"), { timeout: 60_000 }).toBe(false);
    expect(app.windows()).toHaveLength(1);
});

test("a page gets nothing from the shell, and can go nowhere but its own server", async () => {
    const page = await connect(emptyProfile());
    await page.waitForURL((url) => url.pathname.startsWith("/login"));
    const other = await stranger();
    try {
        expect(await page.evaluate(() => ({
            require: typeof (globalThis as Record<string, unknown>).require,
            process: typeof (globalThis as Record<string, unknown>).process,
            bridge: typeof (globalThis as Record<string, unknown>).kimahub,
            electron: navigator.userAgent.includes("Electron"),
        }))).toMatchObject({ require: "undefined", process: "undefined", bridge: "undefined" });

        // A link to somewhere else: the window stays, the system's browser gets the address.
        await page.evaluate((url) => {
            location.href = `${url}/elsewhere`;
        }, other.url);
        await expect.poll(() => openedOutside(app!)).toContain(`${other.url}/elsewhere`);
        expect(page.url().startsWith(KIMA)).toBe(true);

        // A new window is never made; a web address goes outside, anything else nowhere.
        await page.evaluate((url) => {
            window.open(`${url}/popup`);
            window.open("file:///etc/passwd");
            window.open("javascript:alert(1)");
        }, other.url);
        await expect.poll(() => openedOutside(app!)).toContain(`${other.url}/popup`);
        expect(await openedOutside(app!)).toHaveLength(2);
        expect(app!.windows()).toHaveLength(1);

        // A frame from somewhere else stays empty, whatever the page's own rules say.
        const framed = await page.evaluate(async (url) => {
            const frame = document.createElement("iframe");
            frame.src = `${url}/frame`;
            document.body.append(frame);
            await new Promise((resolve) => setTimeout(resolve, 1500));
            try {
                return frame.contentDocument?.getElementById("stranger") ? "loaded" : "empty";
            } catch {
                return "other origin";
            }
        }, other.url);
        expect(framed).not.toBe("loaded");

        // The engine itself is asked to load the address, as a redirect or a compromised page might.
        // The refused load never shows, so the page is still at /login: wait for the shell's own
        // load of the server, or the page is checked while that load replaces it.
        const back = page.waitForEvent("framenavigated", { predicate: (frame) => frame === page.mainFrame() && frame.url().startsWith(KIMA) });
        await app!.evaluate(({ BrowserWindow }, url) => BrowserWindow.getAllWindows()[0]!.webContents.loadURL(`${url}/direct`).catch(() => undefined), other.url);
        expect(other.hits()).toBe(0);
        // And the window finds its way back to the server by itself.
        await back;
        await page.waitForURL((url) => url.href.startsWith(KIMA) && url.pathname.startsWith("/login"));
        expect(app!.windows()).toHaveLength(1);

        // Asking for the camera or for notifications is answered with no, without a question.
        expect(await page.evaluate(() => Notification.requestPermission())).toBe("denied");
        expect(await page.evaluate(() => navigator.mediaDevices.getUserMedia({ audio: true }).then(() => "granted", () => "refused"))).toBe("refused");
    } finally {
        await other.close();
    }
});

test("a home-made certificate is shown and asked about, remembered, and asked about again when it changes", async () => {
    const profile = emptyProfile();
    let proxy = await selfSigned();
    const port = proxy.port;
    try {
        app = await launch(profile);
        let page = await chooser(app);
        await page.fill("#address", proxy.url);
        await page.click("#connect");
        await expect(page.locator("h1")).toHaveText("Do you trust this server?");
        await expect(page.locator("#cert-body")).toContainText("was not issued by an authority this device knows");
        const shown = (await page.locator("#fingerprint").innerText()).replace(/:/g, "").toLowerCase();
        expect(shown).toBe(proxy.sha256);

        // Saying no leaves nothing behind.
        await page.click("#cancel");
        await page.click("#connect");
        await expect(page.locator("h1")).toHaveText("Do you trust this server?");
        await page.click("#trust");
        await page.click("#use-window");
        await shows(await windowAt(app, proxy.url));
        expect(savedSettings(profile).servers[0]).toEqual({ address: `${proxy.url}/`, name: expect.any(String), pin: proxy.sha256 });

        // The next start goes straight there, with the accepted certificate.
        await app.close();
        app = await launch(profile);
        const second = await windowAt(app, proxy.url);
        await shows(second);
        // The web app would install a service worker that answers "offline" when the server cannot
        // be reached. Given the time one needs, none is there: the shell's own pages must show instead.
        await second.waitForTimeout(6000);
        expect(await second.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length)).toBe(0);
        await app.close();

        // The same address now presents another certificate: nothing loads until the person has seen it.
        await proxy.close();
        const before = proxy.sha256;
        proxy = await selfSigned(port);
        app = await launch(profile);
        page = await chooser(app);
        await expect(page.locator("#cert-body")).toContainText("is not the one you accepted earlier");
        expect((await page.locator("#fingerprint").innerText()).replace(/:/g, "").toLowerCase()).toBe(proxy.sha256);
        expect(app.windows()).toHaveLength(1);
        expect(savedSettings(profile).servers[0]!.pin).toBe(before);
        await page.click("#trust");
        await shows(await windowAt(app, proxy.url));
        expect(savedSettings(profile).servers[0]!.pin).toBe(proxy.sha256);
    } finally {
        await proxy.close();
    }
});

test("a server that does not answer gets a page with Try again, in the system's language", async () => {
    const profile = emptyProfile();
    const gone = await stranger();
    await gone.close();
    seedSettings(profile, { servers: [{ address: `${gone.url}/`, name: "Home" }, { address: `${KIMA}/`, name: "Test" }], current: `${gone.url}/` });

    app = await launch(profile, "nl-NL");
    const page = await chooser(app);
    await expect(page.locator("h1")).toHaveText("De server is niet bereikbaar.");
    await expect(page.locator("#unreachable-body")).toContainText(`${gone.url} geeft geen antwoord`);
    await page.click("#retry");
    await expect(page.locator("#retry")).toHaveText("Opnieuw proberen");

    // The other saved server is one click away, without the http question it was already asked.
    await page.click("#other");
    await expect(page.locator("#servers li")).toHaveCount(2);
    await page.locator("#servers .open", { hasText: "Test" }).click();
    await (await windowAt(app, KIMA)).waitForURL((url) => url.pathname.startsWith("/login"));
    expect(savedSettings(profile).current).toBe(`${KIMA}/`);
});

/** The shell's own requests about a key, sent from here instead of through the engine: the same words on the wire. */
const plainWire: LinkWire = {
    async send({ method, url, key, body, waitMillis, signal }) {
        const timeout = AbortSignal.timeout(waitMillis);
        const response = await fetch(url, {
            method,
            headers: {
                Accept: "application/json",
                [CLIENT_HEADER]: clientIdentity("0.0.0-test"),
                ...(body === undefined ? {} : { "Content-Type": "application/json" }),
                ...(key ? { [KEY_HEADER]: key } : {}),
            },
            ...(body === undefined ? {} : { body: JSON.stringify(body) }),
            redirect: "error",
            signal: signal ? AbortSignal.any([timeout, signal]) : timeout,
        });
        const text = await response.text();
        let json: unknown = null;
        try {
            json = JSON.parse(text);
        } catch {
            // The status alone is the answer.
        }
        return { status: response.status, json };
    },
};

// The test runner gives the application no keychain on Linux, so the window cannot link here. What
// the shell says to a real server when it links, asks about its key and signs out is tried directly:
// the rules of `src/shared/link.ts`, against the server's own routes.
test("linking as the shell does it: a real server gives a key after the approval, the key alone signs in, and signing out removes it", async () => {
    const server = `${KIMA}/`;
    const login = await fetch(`${KIMA}/api/auth/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(LISTENER) });
    const person = { Authorization: `Bearer ${((await login.json()) as { token: string }).token}` };
    const made = await fetch(`${KIMA}/api/device-link/generate`, { method: "POST", headers: person });
    const { code } = (await made.json()) as { code: string };

    // A wrong code is told apart from the right one.
    expect(await link(server, "ZZZZZ9", "Desktop test", "4821", plainWire)).toEqual({ kind: "wrong-code" });

    // Typed in lower case; the shell waits, and the person sees the name and the number before approving.
    const waiting = link(server, readCode(code.toLowerCase())!, "Desktop test", "4821", plainWire);
    const status = async () => (await fetch(`${KIMA}/api/device-link/status/${code}`, { headers: person })).json();
    await expect.poll(status, { timeout: 30_000 }).toMatchObject({ status: "waiting", deviceName: "Desktop test", pairingNumber: "4821" });
    expect((await fetch(`${KIMA}/api/device-link/approve/${code}`, { method: "POST", headers: person })).status).toBe(200);
    const outcome = await waiting;
    if (outcome.kind !== "linked") throw new Error(`Not linked: ${outcome.kind}`);
    expect(outcome.key).toMatchObject({ username: LISTENER.username, deviceName: "Desktop test" });
    expect(outcome.key.keyId).not.toBe("");

    // With nothing but the key in its header, the questions the web app asks are answered.
    const signed = { [KEY_HEADER]: outcome.key.key, [CLIENT_HEADER]: clientIdentity("0.0.0-test") };
    const me = await fetch(`${KIMA}/api/auth/me`, { headers: signed });
    expect(me.status).toBe(200);
    expect(await me.json()).toMatchObject({ username: LISTENER.username });
    expect((await fetch(`${KIMA}/api/library/albums?limit=1`, { headers: signed })).status).toBe(200);
    expect(await keyState(server, outcome.key.key, plainWire)).toBe("valid");
    expect(signs(`${KIMA}/api/auth/me`, server)).toBe(true);

    // Signing out removes the key from the account; after that the server says no to it, plainly.
    expect(await removeKey(server, outcome.key.key, plainWire)).toBe("gone");
    expect(await keyState(server, outcome.key.key, plainWire)).toBe("revoked");
    expect((await fetch(`${KIMA}/api/auth/me`, { headers: signed })).status).toBe(401);
    // And a key the server never knew is "revoked" too, not "unknown": the shell would drop it.
    expect(await keyState(server, "0".repeat(64), plainWire)).toBe("revoked");
});
