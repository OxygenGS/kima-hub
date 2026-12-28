import { randomInt } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
    app,
    BrowserWindow,
    dialog,
    ipcMain,
    Menu,
    nativeImage,
    net,
    Notification,
    screen,
    session,
    shell,
    Tray,
    type IpcMainInvokeEvent,
    type MenuItemConstructorOptions,
    type Session,
    type WebContents,
} from "electron";
import { exposure, originOf, readAddress } from "../shared/address";
import { AUTOSTART_FILE, autostartEntry } from "../shared/autostart";
import { channel, type ChooserState, type FindResult, type LinkOffer, type LinkResult, type SettingName, type SignInNotice } from "../shared/chooser-api";
import { FIRST_SERVER_VERSION } from "../shared/compat";
import { CLIENT_HEADER, clientIdentity, isSignOut, KEY_HEADER, keyState, link, newPairingNumber, readCode, readDeviceName, removeKey, signs, type DeviceKey } from "../shared/link";
import { allowsPermission, judgeNavigation, readAppLink } from "../shared/navigation";
import { coverData, MOST_COVER_BYTES } from "../shared/nowplaying";
import { find } from "../shared/probe";
import {
    currentServer,
    MIN_HEIGHT,
    MIN_WIDTH,
    placeOnScreens,
    withoutServer,
    withServer,
    type SavedServer,
    type Settings,
} from "../shared/settings";
import { shortcutFor } from "../shared/shortcuts";
import { fill, stringsFor } from "../shared/strings";
import { pickUpdate } from "../shared/updates";
import { Vault } from "../shared/vault";
import { SettingsFile } from "./files";
import { keychain, keyFile, keyWire } from "./keys";
import { MiniPlayer, type Transport } from "./mini";
import { Trust } from "./trust";
import { wireOver } from "./wire";

const APP_ID = "io.github.oxygengs.kimahub.desktop";
const SCHEME = "kimahub";
const RELEASES = "https://api.github.com/repos/OxygenGS/kima-hub/releases?per_page=50";
const DOWNLOADS = "https://github.com/OxygenGS/kima-hub/releases/download";
const RELEASE_PAGES = "https://github.com/OxygenGS/kima-hub/releases/tag";
const BACKGROUND = "#0a0a0a";
const PIN = /^[0-9a-f]{64}$/;

const startHidden = process.argv.includes("--hidden");
const mac = process.platform === "darwin";
const asset = (name: string) => path.join(__dirname, name);

let settingsFile: SettingsFile;
let settings: Settings;
const trust = new Trust();
let serverWindow: BrowserWindow | null = null;
let shownServer: SavedServer | null = null;
let chooserWindow: BrowserWindow | null = null;
let chooserUnreachable: string | null = null;
let openedAt = 0;
let lookAgain = true;
let tray: Tray | null = null;
let quitting = false;
let readyUpdate: string | null = null;
let probes = 0;
let text = stringsFor("en").strings;
let vault: Vault;
let mini: MiniPlayer | null = null;
/** The key the shown server's window signs in with, when this computer is linked to it. Only ever in memory. */
let linked: { address: string; key: DeviceKey } | null = null;
/** Set while the chooser asks how to sign in on a server. */
let chooserSignIn: ChooserState["signIn"] = null;
let pairingNumber: string | null = null;
let linking: AbortController | null = null;
let keyAskedAt = 0;
/** How many servers are being opened right now: the keychain may ask the person before it answers. */
let opening = 0;

function save(next: Settings): void {
    settings = next;
    settingsFile.write(settings);
    trust.setSaved(settings.servers);
}

// ---------------------------------------------------------------------------------------------
// The window that shows the server

function pageSession(): Session {
    return session.fromPartition("persist:kima");
}

/** Called once per session: what its pages may load and ask for. */
function lockDown(pages: Session): void {
    trust.install(pages);
    const mine = (url: string) => shownServer !== null && judgeNavigation(url, shownServer.address) === "load";
    const fromServer = (url: string) => {
        try {
            return shownServer !== null && new URL(url).origin === originOf(shownServer.address);
        } catch {
            return false;
        }
    };
    pages.setPermissionRequestHandler((contents, permission, callback, details) => {
        callback(allowsPermission(permission) && fromServer(details.requestingUrl || contents.getURL()));
    });
    pages.setPermissionCheckHandler((_contents, permission, origin) => allowsPermission(permission) && fromServer(origin));
    // The last line of defence behind the navigation rules below: no frame of this window ever
    // receives a document from anywhere but the chosen server.
    pages.webRequest.onBeforeRequest((details, callback) => {
        const document = details.resourceType === "mainFrame" || details.resourceType === "subFrame";
        callback({ cancel: document && !mine(details.url) });
    });
    // The web app's service worker has one job: a page that says "offline" when the server does not
    // answer. Here that page would hide what the shell has to show instead: its own page with
    // "Try again", and the question about a certificate that changed. So no service worker is
    // installed, and one left by an earlier version is removed at the start.
    // On a linked computer the key travels here, in a header, added outside the page: no page script
    // ever holds it. Only requests to the API of the server the key belongs to get it (see `signs`).
    pages.webRequest.onBeforeSendHeaders((details, callback) => {
        const header = Object.entries(details.requestHeaders).find(([name]) => name.toLowerCase() === "service-worker");
        if (header?.[1] === "script") return callback({ cancel: true });
        const key = keyFor(details.url);
        const requestHeaders: Record<string, string> = {};
        const ours = [KEY_HEADER.toLowerCase(), CLIENT_HEADER.toLowerCase()];
        let carried = false;
        for (const [name, value] of Object.entries(details.requestHeaders)) {
            if (ours.includes(name.toLowerCase())) carried = true;
            else requestHeaders[name] = value;
        }
        // Any other address never gets the key, also not when the request arrives here with the header
        // already on it: the server redirects covers and episodes to their publishers' hosts, and a
        // redirect can carry the headers of the request it follows.
        if (!key) return carried ? callback({ cancel: false, requestHeaders }) : callback({ cancel: false });
        requestHeaders[KEY_HEADER] = key;
        requestHeaders[CLIENT_HEADER] = clientIdentity(app.getVersion());
        callback({ cancel: false, requestHeaders });
    });
    pages.webRequest.onCompleted((details) => {
        if (!linked || !shownServer || shownServer.address !== linked.address || !signs(details.url, linked.address)) return;
        // The server said no to a request that carried the key: ask it whether the key still counts.
        if (details.statusCode === 401) void confirmKey();
        // "Sign out" in the web app on a linked computer means: unlink this computer.
        else if (details.statusCode < 400 && isSignOut(details.method, details.url, linked.address)) void signOut(linked.address);
    });
    void pages.clearStorageData({ storages: ["serviceworkers"] }).catch(() => undefined);
}

/** The key for a request of the shown server's window, or null when the request gets none. */
function keyFor(url: string): string | null {
    if (!linked || !shownServer || shownServer.address !== linked.address) return null;
    return signs(url, linked.address) ? linked.key.key : null;
}

function leave(target: string): void {
    if (!shownServer) return;
    if (judgeNavigation(target, shownServer.address) === "external") void shell.openExternal(target);
}

function guard(contents: WebContents): void {
    contents.setWindowOpenHandler(({ url }) => {
        leave(url);
        return { action: "deny" };
    });
    const stay = (event: { preventDefault(): void; url: string; isMainFrame: boolean }) => {
        if (shownServer && judgeNavigation(event.url, shownServer.address) === "load") return;
        // An empty frame a page makes for itself holds nothing from anywhere else.
        if (!event.isMainFrame && (event.url === "about:blank" || event.url === "about:srcdoc")) return;
        event.preventDefault();
        // A link in the page opens in the browser; a frame inside the page never opens anything.
        if (event.isMainFrame) leave(event.url);
    };
    // A page cannot keep the window open: closing and quitting always work.
    contents.on("will-prevent-unload", (event) => event.preventDefault());
    contents.on("will-frame-navigate", stay);
    contents.on("will-redirect", stay);
    contents.on("before-input-event", (event, input) => {
        const shortcut = shortcutFor(input, mac);
        if (!shortcut) return;
        event.preventDefault();
        if (shortcut === "reload") contents.reload();
        else if (shortcut === "hard-reload") contents.reloadIgnoringCache();
        else if (shortcut === "zoom-in") contents.setZoomLevel(Math.min(contents.getZoomLevel() + 0.5, 4));
        else if (shortcut === "zoom-out") contents.setZoomLevel(Math.max(contents.getZoomLevel() - 0.5, -3));
        else if (shortcut === "zoom-reset") contents.setZoomLevel(0);
        else if (shortcut === "back") contents.navigationHistory.goBack();
        else if (shortcut === "forward") contents.navigationHistory.goForward();
        else if (shortcut === "fullscreen") serverWindow?.setFullScreen(!serverWindow.isFullScreen());
        else if (shortcut === "mini") mini?.toggle();
    });
}

function rememberPlace(window: BrowserWindow): void {
    if (window.isDestroyed() || window.isMinimized() || window.isFullScreen()) return;
    const bounds = window.getNormalBounds();
    settings = { ...settings, window: { ...bounds, maximized: window.isMaximized() } };
}

/**
 * Opens a server: with this computer's key when it is linked, and otherwise for a sign-in in the
 * server's own pages. When a key is kept but the keychain does not give it back, the person is asked.
 */
async function openServer(server: SavedServer, visible = true, inWindow = false): Promise<void> {
    opening += 1;
    try {
        const kept = inWindow ? { kind: "none" as const } : await vault.read(server.address);
        if (kept.kind === "unreadable") return askSignIn(server.address, "unreadable");
        linked = kept.kind === "key" ? { address: server.address, key: kept.key } : null;
        showServer(server, visible);
    } finally {
        opening -= 1;
    }
    void settleLeaving();
}

function showServer(server: SavedServer, visible = true): void {
    const old = serverWindow;
    serverWindow = null;
    old?.destroy();
    shownServer = server;
    if (linked && linked.address !== server.address) linked = null;

    const place = placeOnScreens(settings.window, screen.getAllDisplays().map((display) => display.workArea));
    const window = new BrowserWindow({
        x: place.x,
        y: place.y,
        width: place.width,
        height: place.height,
        minWidth: MIN_WIDTH,
        minHeight: MIN_HEIGHT,
        show: false,
        backgroundColor: BACKGROUND,
        title: "Kima Hub",
        icon: asset("icons/window.png"),
        autoHideMenuBar: true,
        webPreferences: {
            session: pageSession(),
            preload: asset("preload-page.js"),
            // Tells the preload that this window signs in with the key, so it clears tokens of an earlier sign-in.
            additionalArguments: linked ? ["--kimahub-linked"] : [],
            contextIsolation: true,
            sandbox: true,
            nodeIntegration: false,
            webviewTag: false,
            spellcheck: false,
        },
    });
    serverWindow = window;
    if (place.maximized) window.maximize();
    guard(window.webContents);

    let saving: NodeJS.Timeout | null = null;
    const placeChanged = () => {
        if (saving) clearTimeout(saving);
        saving = setTimeout(() => {
            rememberPlace(window);
            settingsFile.write(settings);
        }, 800);
    };
    window.on("resize", placeChanged);
    window.on("move", placeChanged);
    window.on("maximize", placeChanged);
    window.on("unmaximize", placeChanged);

    window.once("ready-to-show", () => {
        if (visible && serverWindow === window) window.show();
    });
    window.on("close", (event) => {
        if (saving) clearTimeout(saving);
        rememberPlace(window);
        settingsFile.write(settings);
        if (quitting || !settings.closeToTray || !tray) return;
        event.preventDefault();
        window.hide();
        tellAboutTray();
    });
    window.on("closed", () => {
        if (serverWindow !== window) return;
        serverWindow = null;
        if (!chooserWindow && !mac) app.quit();
    });

    const failed = () => {
        if (serverWindow !== window) return;
        const wasVisible = window.isVisible() || visible;
        // Found a moment ago and still not shown: looking again by itself would go round in circles.
        lookAgain = Date.now() - openedAt > 20_000;
        serverWindow = null;
        window.destroy();
        // Started hidden at login with the server still down: stay in the tray until someone asks.
        if (wasVisible || !tray) showChooser(server.address);
        else chooserUnreachable = server.address;
    };
    let returns = 0;
    window.webContents.on("did-fail-load", (_event, code, _description, _url, isMainFrame) => {
        if (!isMainFrame || serverWindow !== window) return;
        // -3 is a load that was replaced by another one, not a failure.
        if (code === -3) return;
        // -20 is a document the shell itself refused (see `lockDown`): the server is fine, so go back to it.
        if (code === -20 && returns < 3) {
            returns += 1;
            setTimeout(() => (returns = 0), 10_000);
            void window.loadURL(server.address).catch(() => undefined);
            return;
        }
        failed();
    });
    window.webContents.on("did-navigate", (_event, url) => {
        if (judgeNavigation(url, server.address) !== "load") failed();
    });
    // A page that crashed is loaded again, but not for ever: a page that crashes every time it loads
    // used to be reloaded without end. After three crashes in a minute the shell's own page takes over.
    const crashes: number[] = [];
    window.webContents.on("render-process-gone", (_event, details) => {
        if (details.reason === "clean-exit" || serverWindow !== window) return;
        const now = Date.now();
        crashes.push(now);
        while (crashes.length > 0 && now - (crashes[0] ?? now) > 60_000) crashes.shift();
        if (crashes.length >= 3) failed();
        else window.webContents.reload();
    });

    void window.loadURL(server.address).catch(() => undefined);
    buildTray();
}

let started = false;

function reveal(): void {
    // Asked before the start has finished (a second launch right behind the first, at sign-in to the
    // computer): there are no settings to read yet. The start shows the window by itself.
    if (!started) return;
    if (serverWindow) {
        if (serverWindow.isMinimized()) serverWindow.restore();
        serverWindow.show();
        serverWindow.focus();
    } else if (chooserWindow) {
        chooserWindow.show();
        chooserWindow.focus();
    } else {
        const server = chooserUnreachable || chooserSignIn ? null : currentServer(settings);
        // Already on its way: a second click on the tray must not ask the keychain a second time.
        if (server && opening > 0) return;
        if (server) void openServer(server);
        else showChooser(chooserUnreachable, chooserSignIn);
    }
}

function tellAboutTray(): void {
    if (settings.toldAboutTray) return;
    save({ ...settings, toldAboutTray: true });
    if (Notification.isSupported()) new Notification({ title: "Kima Hub", body: text.desktop_still_running, silent: true }).show();
}

/** Presses the page's own media buttons: the handlers it registered for media keys. */
function transport(action: Transport): void {
    const contents = serverWindow?.webContents;
    if (!contents || contents.isDestroyed()) return;
    void contents.executeJavaScript(`window.__kimahubTransport?.(${JSON.stringify(action)})`, true).catch(() => undefined);
}

// ---------------------------------------------------------------------------------------------
// The server chooser

function showChooser(unreachable: string | null = null, signIn: ChooserState["signIn"] = null): void {
    chooserUnreachable = unreachable;
    chooserSignIn = signIn;
    // The chooser starts over: nobody is left on the screen that waits for an approval.
    linking?.abort();
    if (chooserWindow) {
        chooserWindow.reload();
        chooserWindow.show();
        chooserWindow.focus();
        return;
    }
    const pages = session.fromPartition("chooser");
    // The chooser is a local page and stays one: it loads nothing from any network.
    pages.webRequest.onBeforeRequest((details, callback) => callback({ cancel: !/^(file|devtools):/.test(details.url) }));
    pages.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
    const window = new BrowserWindow({
        width: 560,
        height: 720,
        minWidth: 400,
        minHeight: 480,
        show: false,
        backgroundColor: BACKGROUND,
        title: "Kima Hub",
        icon: asset("icons/window.png"),
        autoHideMenuBar: true,
        webPreferences: {
            session: pages,
            preload: asset("preload-chooser.js"),
            contextIsolation: true,
            sandbox: true,
            nodeIntegration: false,
            webviewTag: false,
            spellcheck: false,
        },
    });
    chooserWindow = window;
    window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    window.webContents.on("will-navigate", (event) => event.preventDefault());
    window.once("ready-to-show", () => window.show());
    window.on("closed", () => {
        if (chooserWindow === window) chooserWindow = null;
        // Nobody is left to see an approval arrive.
        linking?.abort();
        if (!serverWindow && !chooserWindow && !quitting && !mac) app.quit();
    });
    void window.loadFile(asset("chooser.html"));
}

function chooserState(): ChooserState {
    return {
        language: stringsFor(app.getLocale()).language,
        strings: text,
        version: app.getVersion(),
        requiredServer: FIRST_SERVER_VERSION,
        servers: settings.servers.map(({ address, name }) => ({ address, name, linked: vault.has(address) })),
        unreachable: chooserUnreachable,
        lookAgain,
        signIn: chooserSignIn,
        canStartAtLogin: canStartAtLogin(),
        canUpdate: canUpdate(),
        settings: { closeToTray: settings.closeToTray, startAtLogin: settings.startAtLogin, checkUpdates: settings.checkUpdates },
    };
}

/** A fresh, memoryless session for each search, so an earlier refusal is never remembered. */
function freshSession(): Session {
    probes += 1;
    const fresh = session.fromPartition(`probe-${probes}`, { cache: false });
    trust.install(fresh);
    return fresh;
}

const probeWire = () => wireOver(freshSession(), trust);
/** For the shell's own few requests about a key. The certificate rule is the window's. */
const linkWire = () => keyWire(freshSession(), clientIdentity(app.getVersion()));

async function look(input: string, accepted: unknown): Promise<FindResult> {
    const typed = readAddress(typeof input === "string" ? input.slice(0, 2048) : "");
    if (!typed.ok) return { kind: "problem", problem: typed.problem };
    if (typeof accepted === "string" && PIN.test(accepted)) {
        for (const candidate of typed.candidates) if (candidate.startsWith("https:")) trust.offer(candidate, accepted);
    }
    const result = await find(typed.candidates, probeWire(), (address) => trust.hasSavedPin(address));
    return result.kind === "found" ? { ...result, exposure: exposure(result.address) } : result;
}

function fromChooser(event: IpcMainInvokeEvent): boolean {
    return chooserWindow !== null && event.sender === chooserWindow.webContents && event.senderFrame?.url.startsWith("file:") === true;
}

function answerChooser(): void {
    const handle = <T>(name: Parameters<typeof channel>[0], action: (...args: unknown[]) => T | Promise<T>) => {
        ipcMain.handle(channel(name), (event, ...args: unknown[]) => {
            if (!fromChooser(event)) throw new Error("Not the chooser");
            return action(...args);
        });
    };
    handle("state", chooserState);
    handle("find", (input, accepted) => look(input as string, accepted));
    handle("open", async (address, accepted, inWindow) => {
        const result = await look(address as string, accepted);
        if (result.kind !== "found") return result;
        await enter(result, inWindow === true);
        return result;
    });
    handle("offer", async (): Promise<LinkOffer> => {
        pairingNumber = newPairingNumber(randomInt);
        return { keychain: await keychain.usable(), pairingNumber, deviceName: readDeviceName(os.hostname(), "") };
    });
    handle("link", (address, code, deviceName, accepted) => linkThisComputer(address, code, deviceName, accepted));
    handle("cancel", () => linking?.abort());
    handle("remove", async (address) => {
        const known = settings.servers.find((server) => server.address === address);
        if (known) {
            if (shownServer?.address === known.address && serverWindow) {
                const window = serverWindow;
                serverWindow = null;
                window.destroy();
            }
            // A linked computer is unlinked: its key leaves the person's account too.
            if (linked?.address === known.address) linked = null;
            vault.leave(known.address);
            void settleLeaving();
            if (chooserSignIn?.address === known.address) chooserSignIn = null;
            save(withoutServer(settings, known.address));
            // What the server's pages kept here (the sign-in among it) goes with the server.
            await pageSession().clearStorageData({ origin: originOf(known.address) }).catch(() => undefined);
            buildTray();
        }
        return chooserState();
    });
    handle("set", (name, value) => {
        if (typeof value === "boolean" && (name === "closeToTray" || name === "startAtLogin" || name === "checkUpdates")) {
            change(name, value);
        }
        return chooserState();
    });
}

/** Saves a server the shell just found and shows it. Closes the chooser. */
async function enter(found: Extract<FindResult, { kind: "found" }>, inWindow: boolean): Promise<void> {
    const server: SavedServer = { address: found.address, name: found.info.instanceName };
    const pin = trust.pinInUse(found.address);
    if (pin && found.address.startsWith("https:")) server.pin = pin;
    save(withServer(settings, server));
    chooserUnreachable = null;
    chooserSignIn = null;
    openedAt = Date.now();
    await openServer(server, true, inWindow);
    // The keychain did not give the key back: the chooser stays, and asks.
    if (chooserSignIn) return;
    const chooser = chooserWindow;
    chooserWindow = null;
    chooser?.destroy();
}

// ---------------------------------------------------------------------------------------------
// A linked computer: its key, kept by the system's keychain

/**
 * Links this computer with a code the person made in Kima on the web, keeps the key in the keychain
 * and opens the server with it. Without a keychain nothing is asked of the server at all.
 */
async function linkThisComputer(address: unknown, typedCode: unknown, typedName: unknown, accepted: unknown): Promise<LinkResult> {
    if (!(await keychain.usable())) return { kind: "no-keychain" };
    const code = readCode(typedCode);
    if (!code) return { kind: "wrong-code" };
    const found = await look(address as string, accepted);
    if (found.kind !== "found") return { kind: "server", result: found };

    linking?.abort();
    const mine = new AbortController();
    linking = mine;
    const number = pairingNumber ?? newPairingNumber(randomInt);
    const wire = linkWire();
    const outcome = await link(found.address, code, readDeviceName(typedName, os.hostname()), number, wire, { signal: mine.signal });
    if (linking === mine) linking = null;
    if (outcome.kind !== "linked") return { kind: outcome.kind };
    pairingNumber = null;

    // A key from an earlier link of this computer is removed from the account, not left behind.
    vault.leave(found.address);
    if (mine.signal.aborted || !(await vault.keep(found.address, outcome.key))) {
        // Not kept, so not used: the server is told to forget it again.
        await removeKey(found.address, outcome.key.key, wire);
        void settleLeaving();
        return { kind: mine.signal.aborted ? "cancelled" : "store-failed" };
    }
    await enter(found, false);
    return { kind: "linked" };
}

/** Opens the chooser on the question how to sign in on this server. */
function askSignIn(address: string, notice: SignInNotice, link = false): void {
    showChooser(null, { address, notice, link });
}

/** Everything of a server's sign-in that is on this computer goes: the window, and what its pages kept. */
async function dropSignIn(address: string): Promise<void> {
    if (linked?.address === address) linked = null;
    if (shownServer?.address === address && serverWindow) {
        const window = serverWindow;
        serverWindow = null;
        window.destroy();
    }
    await pageSession().clearStorageData({ origin: originOf(address) }).catch(() => undefined);
    buildTray();
}

/** A request that carried the key was refused. Only the server's plain "no" to the key itself ends the link. */
async function confirmKey(): Promise<void> {
    const mine = linked;
    if (!mine || Date.now() - keyAskedAt < 5_000) return;
    keyAskedAt = Date.now();
    if ((await keyState(mine.address, mine.key.key, linkWire())) !== "revoked" || linked !== mine) return;
    vault.forget(mine.address);
    await dropSignIn(mine.address);
    askSignIn(mine.address, "revoked");
}

/**
 * Signs out on a linked computer: the key is gone from here at once, and is removed from the
 * person's account. When the server cannot be asked right now, that removal is tried again later.
 */
async function signOut(address: string): Promise<void> {
    if (!vault.has(address)) return;
    vault.leave(address);
    await dropSignIn(address);
    void settleLeaving();
    askSignIn(address, null);
}

let settling = false;

async function settleLeaving(): Promise<void> {
    if (settling) return;
    settling = true;
    try {
        for (const entry of await vault.leaving()) {
            if ((await removeKey(entry.address, entry.key, linkWire())) === "gone") entry.done();
        }
    } finally {
        settling = false;
    }
}

async function askToSignOut(): Promise<void> {
    const address = linked?.address;
    if (!address) return;
    const options = {
        type: "question" as const,
        title: "Kima Hub",
        message: text.sign_out_title,
        detail: text.sign_out_body,
        buttons: [text.settings_sign_out, text.action_cancel],
        defaultId: 1,
        cancelId: 1,
        noLink: true,
    };
    const answer = serverWindow && serverWindow.isVisible() ? await dialog.showMessageBox(serverWindow, options) : await dialog.showMessageBox(options);
    if (answer.response === 0) await signOut(address);
}

/** The cover of what is playing, for the mini player: fetched here, as the page's window would fetch it. */
async function fetchCover(address: string): Promise<string | null> {
    if (!shownServer || judgeNavigation(address, shownServer.address) !== "load") return null;
    try {
        // Through the page's own session: its sign-in applies, and so does the rule which requests get the key.
        const response = await pageSession().fetch(address, { credentials: "include", signal: AbortSignal.timeout(15_000) });
        const reader = response.ok ? response.body?.getReader() : undefined;
        if (!reader) return null;
        // Read no further than a cover may be large, whatever the answer says about its size.
        const parts: Uint8Array[] = [];
        let size = 0;
        for (;;) {
            const { done, value } = await reader.read();
            if (done || !value) break;
            parts.push(value);
            size += value.byteLength;
            if (size > MOST_COVER_BYTES) {
                await reader.cancel().catch(() => undefined);
                return null;
            }
        }
        return coverData(response.headers.get("content-type"), Buffer.concat(parts));
    } catch {
        return null;
    }
}

function change(name: SettingName, value: boolean): void {
    save({ ...settings, [name]: value });
    if (name === "startAtLogin") applyStartAtLogin();
    if (name === "checkUpdates" && value) void lookForUpdate();
    buildTray();
}

// ---------------------------------------------------------------------------------------------
// Start at login

function canStartAtLogin(): boolean {
    return app.isPackaged && (process.platform === "win32" || mac || process.platform === "linux");
}

function applyStartAtLogin(): void {
    if (!canStartAtLogin()) return;
    try {
        if (process.platform === "linux") {
            const file = path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), ".config"), "autostart", AUTOSTART_FILE);
            if (settings.startAtLogin) {
                fs.mkdirSync(path.dirname(file), { recursive: true });
                // An AppImage runs from a mount that changes each time; the file itself is what must start.
                fs.writeFileSync(file, autostartEntry(process.env.APPIMAGE || process.execPath));
            } else {
                fs.rmSync(file, { force: true });
            }
        } else {
            app.setLoginItemSettings({ openAtLogin: settings.startAtLogin, args: ["--hidden"] });
        }
    } catch (error) {
        console.error("Could not change start at login:", error instanceof Error ? error.message : error);
    }
}

// ---------------------------------------------------------------------------------------------
// Updates

/** Only where an update can install itself: the Windows installer and the Linux AppImage. */
function canUpdate(): boolean {
    return app.isPackaged && (process.platform === "win32" || (process.platform === "linux" && Boolean(process.env.APPIMAGE)));
}

/** A look that is going on: a second one asked meanwhile waits for nothing and does nothing. */
let looking = false;

/**
 * Asks GitHub whether there is a newer desktop version. By itself only where an update can install
 * itself and the person left the looking on; `byHand` is the tray item, which asks whatever the
 * setting says, on every platform, and always says what came of it.
 */
async function lookForUpdate(byHand = false): Promise<void> {
    if (!byHand && (!canUpdate() || !settings.checkUpdates || readyUpdate)) return;
    if (readyUpdate) return tellUpdateReady(readyUpdate);
    if (looking) return;
    looking = true;
    try {
        const answer = await net.fetch(RELEASES, { headers: { Accept: "application/vnd.github+json" }, signal: AbortSignal.timeout(30_000) });
        if (!answer.ok) {
            if (byHand) tell(text.desktop_update_failed);
            return;
        }
        const update = pickUpdate(await answer.json(), app.getVersion());
        if (!update) {
            if (byHand) tell(fill(text.desktop_update_none, { version: app.getVersion() }));
            return;
        }
        if (!canUpdate()) {
            // A Mac, or a Linux package the system installs: the release page is where the newer one is.
            if (byHand) tell(fill(text.desktop_update_view, { version: update.version }), () => void shell.openExternal(`${RELEASE_PAGES}/${update.tag}`));
            return;
        }
        const { autoUpdater } = await import("electron-updater");
        autoUpdater.logger = null;
        autoUpdater.autoDownload = true;
        autoUpdater.autoInstallOnAppQuit = true;
        autoUpdater.allowDowngrade = false;
        autoUpdater.setFeedURL({ provider: "generic", url: `${DOWNLOADS}/${update.tag}` });
        autoUpdater.removeAllListeners("update-downloaded");
        autoUpdater.on("update-downloaded", (info) => {
            readyUpdate = info.version;
            buildTray();
            tellUpdateReady(info.version);
        });
        autoUpdater.removeAllListeners("error");
        autoUpdater.on("error", () => undefined);
        if (byHand) tell(fill(text.desktop_update_downloading, { version: update.version }));
        await autoUpdater.checkForUpdates();
    } catch (error) {
        console.error("Looking for an update failed:", error instanceof Error ? error.message : error);
        if (byHand) tell(text.desktop_update_failed);
    } finally {
        looking = false;
    }
}

/** Says something about updates out loud; a click does `onClick`. */
function tell(body: string, onClick?: () => void): void {
    if (!Notification.isSupported()) return;
    const note = new Notification({ title: "Kima Hub", body });
    if (onClick) note.on("click", onClick);
    note.show();
}

/** The tray item alone goes unseen: say once, out loud, that the update is waiting. */
function tellUpdateReady(version: string): void {
    if (!Notification.isSupported()) return;
    const note = new Notification({ title: "Kima Hub", body: fill(text.desktop_update_ready_note, { version }) });
    note.on("click", () => void restartToUpdate());
    note.show();
}

async function restartToUpdate(): Promise<void> {
    const { autoUpdater } = await import("electron-updater");
    quitting = true;
    autoUpdater.quitAndInstall(true, true);
}

// ---------------------------------------------------------------------------------------------
// Tray and menu

function buildTray(): void {
    if (!tray) return;
    const playing = serverWindow !== null;
    const items: MenuItemConstructorOptions[] = [
        { label: text.desktop_show, click: reveal },
        { type: "separator" },
        { label: `${text.action_play} / ${text.action_pause}`, enabled: playing, click: () => transport("toggle") },
        { label: text.action_next, enabled: playing, click: () => transport("nexttrack") },
        { label: text.action_previous, enabled: playing, click: () => transport("previoustrack") },
        { label: text.desktop_mini_player, type: "checkbox", checked: mini?.isOpen === true, click: () => mini?.toggle() },
        { type: "separator" },
        ...signInItems(),
        { label: text.link_other_server, click: () => showChooser() },
        { label: text.desktop_close_to_tray, type: "checkbox", checked: settings.closeToTray, click: (item) => change("closeToTray", item.checked) },
    ];
    if (canStartAtLogin()) {
        items.push({ label: text.desktop_start_at_login, type: "checkbox", checked: settings.startAtLogin, click: (item) => change("startAtLogin", item.checked) });
    }
    if (canUpdate()) {
        items.push({ label: text.desktop_check_updates, type: "checkbox", checked: settings.checkUpdates, click: (item) => change("checkUpdates", item.checked) });
    }
    if (app.isPackaged) items.push({ label: text.desktop_look_now, click: () => void lookForUpdate(true) });
    items.push({ type: "separator" });
    if (readyUpdate) items.push({ label: fill(text.desktop_update_ready, { version: readyUpdate }), click: () => void restartToUpdate() });
    items.push({ label: fill(text.desktop_version, { version: app.getVersion() }), enabled: false });
    items.push({ label: text.desktop_quit, click: () => app.quit() });
    tray.setContextMenu(Menu.buildFromTemplate(items));
}

/** Linked: who as, and sign out. Not linked, with a server shown: the offer to link this computer. */
function signInItems(): MenuItemConstructorOptions[] {
    if (!serverWindow || !shownServer) return [];
    const address = shownServer.address;
    if (linked?.address === address) {
        return [
            { label: fill(text.desktop_linked_as, { username: linked.key.username || linked.key.deviceName }), enabled: false },
            { label: text.settings_sign_out, click: () => void askToSignOut() },
        ];
    }
    return [{ label: text.desktop_link_computer, click: () => askSignIn(address, null, true) }];
}

function makeTray(): void {
    try {
        tray = new Tray(nativeImage.createFromPath(asset("icons/tray.png")));
        tray.setToolTip("Kima Hub");
        tray.on("click", reveal);
        buildTray();
    } catch (error) {
        // Without a tray, closing the window quits, as it would in any other program.
        tray = null;
        console.error("No tray on this system:", error instanceof Error ? error.message : error);
    }
}

function makeMenu(): void {
    if (!mac) {
        // No menu bar: the shortcuts a browser has are handled in `guard`.
        Menu.setApplicationMenu(null);
        return;
    }
    Menu.setApplicationMenu(
        Menu.buildFromTemplate([
            { role: "appMenu" },
            { role: "editMenu" },
            { role: "viewMenu", submenu: [{ role: "reload" }, { role: "resetZoom" }, { role: "zoomIn" }, { role: "zoomOut" }, { type: "separator" }, { role: "togglefullscreen" }] },
            { role: "windowMenu" },
        ]),
    );
}

// ---------------------------------------------------------------------------------------------
// Start

function openLink(link: string | undefined): void {
    if (link && readAppLink(link)) reveal();
}

function start(): void {
    text = stringsFor(app.getLocale()).strings;
    settingsFile = new SettingsFile(path.join(app.getPath("userData"), "settings.json"));
    settings = settingsFile.read();
    trust.setSaved(settings.servers);
    vault = new Vault(keychain, keyFile(path.join(app.getPath("userData"), "keys.json")));
    lockDown(pageSession());
    answerChooser();
    mini = new MiniPlayer({
        asset,
        background: BACKGROUND,
        mac,
        language: () => stringsFor(app.getLocale()).language,
        labels: () => ({
            play: text.action_play,
            pause: text.action_pause,
            next: text.action_next,
            previous: text.action_previous,
            close: text.action_close,
            show: text.desktop_show,
            nothing: text.mini_nothing,
        }),
        page: () => (serverWindow && shownServer ? { contents: serverWindow.webContents, server: shownServer.address } : null),
        cover: fetchCover,
        transport,
        show: reveal,
        spot: () => settings.mini,
        moved: (spot) => {
            settings = { ...settings, mini: spot };
            settingsFile.write(settings);
        },
        changed: buildTray,
    });
    makeMenu();
    makeTray();
    if (app.isPackaged) app.setAsDefaultProtocolClient(SCHEME);

    const server = currentServer(settings);
    if (server) void openServer(server, !(startHidden && tray));
    else showChooser();

    started = true;

    setTimeout(() => void lookForUpdate(), 30_000);
    setInterval(() => void lookForUpdate(), 6 * 60 * 60 * 1000);
    // A key that could not be removed from its account when the person signed out is tried again.
    setInterval(() => void settleLeaving(), 10 * 60 * 1000);
}

app.setAppUserModelId(APP_ID);
if (!app.requestSingleInstanceLock()) {
    app.quit();
} else {
    app.on("second-instance", (_event, argv) => {
        const link = argv.find((argument) => argument.startsWith(`${SCHEME}:`));
        if (link) openLink(link);
        else reveal();
    });
    app.on("open-url", (event, link) => {
        event.preventDefault();
        if (app.isReady()) openLink(link);
    });
    app.on("before-quit", () => {
        quitting = true;
    });
    app.on("activate", reveal);
    app.on("window-all-closed", () => {
        if (!mac && !tray) app.quit();
    });
    // A certificate error in the server's window is let through for one certificate only: the one
    // the person accepted for that server. Everything else stays refused.
    app.on("certificate-error", (event, contents, url, _error, certificate, callback) => {
        if (contents.session !== pageSession() || !trust.accepts(url, certificate.data)) return;
        event.preventDefault();
        callback(true);
    });
    // Nothing the shell did not open itself: no web views, and no window a page asks for.
    app.on("web-contents-created", (_event, contents) => {
        contents.on("will-attach-webview", (event) => event.preventDefault());
    });
    void app.whenReady().then(start);
}
