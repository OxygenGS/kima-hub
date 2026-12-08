import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
    app,
    BrowserWindow,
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
import { channel, type ChooserState, type FindResult, type SettingName } from "../shared/chooser-api";
import { FIRST_SERVER_VERSION } from "../shared/compat";
import { allowsPermission, judgeNavigation, readAppLink } from "../shared/navigation";
import { check, find } from "../shared/probe";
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
import { SettingsFile } from "./files";
import { Trust } from "./trust";
import { wireOver } from "./wire";

const APP_ID = "io.github.oxygengs.kimahub.desktop";
const SCHEME = "kimahub";
const RELEASES = "https://api.github.com/repos/OxygenGS/kima-hub/releases?per_page=50";
const DOWNLOADS = "https://github.com/OxygenGS/kima-hub/releases/download";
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
    pages.webRequest.onBeforeSendHeaders((details, callback) => {
        const header = Object.entries(details.requestHeaders).find(([name]) => name.toLowerCase() === "service-worker");
        callback({ cancel: header?.[1] === "script" });
    });
    void pages.clearStorageData({ storages: ["serviceworkers"] }).catch(() => undefined);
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
    });
}

function rememberPlace(window: BrowserWindow): void {
    if (window.isDestroyed() || window.isMinimized() || window.isFullScreen()) return;
    const bounds = window.getNormalBounds();
    settings = { ...settings, window: { ...bounds, maximized: window.isMaximized() } };
}

function showServer(server: SavedServer, visible = true): void {
    const old = serverWindow;
    serverWindow = null;
    old?.destroy();
    shownServer = server;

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
    window.webContents.on("render-process-gone", (_event, details) => {
        if (details.reason !== "clean-exit" && serverWindow === window) window.webContents.reload();
    });

    void window.loadURL(server.address).catch(() => undefined);
    buildTray();
}

function reveal(): void {
    if (serverWindow) {
        if (serverWindow.isMinimized()) serverWindow.restore();
        serverWindow.show();
        serverWindow.focus();
    } else if (chooserWindow) {
        chooserWindow.show();
        chooserWindow.focus();
    } else {
        const server = chooserUnreachable ? null : currentServer(settings);
        if (server) showServer(server);
        else showChooser(chooserUnreachable);
    }
}

function tellAboutTray(): void {
    if (settings.toldAboutTray) return;
    save({ ...settings, toldAboutTray: true });
    if (Notification.isSupported()) new Notification({ title: "Kima Hub", body: text.desktop_still_running, silent: true }).show();
}

/** Presses the page's own media buttons: the handlers it registered for media keys. */
function transport(action: "toggle" | "nexttrack" | "previoustrack"): void {
    const contents = serverWindow?.webContents;
    if (!contents || contents.isDestroyed()) return;
    void contents.executeJavaScript(`window.__kimahubTransport?.(${JSON.stringify(action)})`, true).catch(() => undefined);
}

// ---------------------------------------------------------------------------------------------
// The server chooser

function showChooser(unreachable: string | null = null): void {
    chooserUnreachable = unreachable;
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
        chooserWindow = null;
        if (!serverWindow && !quitting && !mac) app.quit();
    });
    void window.loadFile(asset("chooser.html"));
}

function chooserState(): ChooserState {
    return {
        language: stringsFor(app.getLocale()).language,
        strings: text,
        version: app.getVersion(),
        requiredServer: FIRST_SERVER_VERSION,
        servers: settings.servers.map(({ address, name }) => ({ address, name })),
        unreachable: chooserUnreachable,
        lookAgain,
        canStartAtLogin: canStartAtLogin(),
        canUpdate: canUpdate(),
        settings: { closeToTray: settings.closeToTray, startAtLogin: settings.startAtLogin, checkUpdates: settings.checkUpdates },
    };
}

/** A fresh, memoryless session for each search, so an earlier refusal is never remembered. */
function probeWire() {
    probes += 1;
    const fresh = session.fromPartition(`probe-${probes}`, { cache: false });
    trust.install(fresh);
    return wireOver(fresh, trust);
}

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
    handle("open", async (address, accepted) => {
        const result = await look(address as string, accepted);
        if (result.kind !== "found") return result;
        const server: SavedServer = { address: result.address, name: result.info.instanceName };
        const pin = trust.pinInUse(result.address);
        if (pin && result.address.startsWith("https:")) server.pin = pin;
        save(withServer(settings, server));
        chooserUnreachable = null;
        openedAt = Date.now();
        showServer(server);
        const chooser = chooserWindow;
        chooserWindow = null;
        chooser?.destroy();
        return result;
    });
    handle("remove", async (address) => {
        const known = settings.servers.find((server) => server.address === address);
        if (known) {
            if (shownServer?.address === known.address && serverWindow) {
                const window = serverWindow;
                serverWindow = null;
                window.destroy();
            }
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

async function lookForUpdate(): Promise<void> {
    if (!canUpdate() || !settings.checkUpdates || readyUpdate) return;
    try {
        const answer = await net.fetch(RELEASES, { headers: { Accept: "application/vnd.github+json" }, signal: AbortSignal.timeout(30_000) });
        if (!answer.ok) return;
        const update = pickUpdate(await answer.json(), app.getVersion());
        if (!update) return;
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
        });
        autoUpdater.on("error", () => undefined);
        await autoUpdater.checkForUpdates();
    } catch (error) {
        console.error("Looking for an update failed:", error instanceof Error ? error.message : error);
    }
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
        { type: "separator" },
        { label: text.link_other_server, click: () => showChooser() },
        { label: text.desktop_close_to_tray, type: "checkbox", checked: settings.closeToTray, click: (item) => change("closeToTray", item.checked) },
    ];
    if (canStartAtLogin()) {
        items.push({ label: text.desktop_start_at_login, type: "checkbox", checked: settings.startAtLogin, click: (item) => change("startAtLogin", item.checked) });
    }
    if (canUpdate()) {
        items.push({ label: text.desktop_check_updates, type: "checkbox", checked: settings.checkUpdates, click: (item) => change("checkUpdates", item.checked) });
    }
    items.push({ type: "separator" });
    if (readyUpdate) items.push({ label: fill(text.desktop_update_ready, { version: readyUpdate }), click: () => void restartToUpdate() });
    items.push({ label: fill(text.desktop_version, { version: app.getVersion() }), enabled: false });
    items.push({ label: text.desktop_quit, click: () => app.quit() });
    tray.setContextMenu(Menu.buildFromTemplate(items));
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
    lockDown(pageSession());
    answerChooser();
    makeMenu();
    makeTray();
    if (app.isPackaged) app.setAsDefaultProtocolClient(SCHEME);

    const server = currentServer(settings);
    if (server) showServer(server, !(startHidden && tray));
    else showChooser();

    setTimeout(() => void lookForUpdate(), 30_000);
    setInterval(() => void lookForUpdate(), 6 * 60 * 60 * 1000);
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
