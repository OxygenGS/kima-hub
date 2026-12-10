/**
 * The mini player: a small window that stays on top and shows what the server's page is playing.
 * It is a local page with the same restrictions as the chooser, and it loads nothing from anywhere:
 * the shell reads title, artist and cover from the page's Media Session, fetches the cover itself and
 * hands the mini player the bytes. Its buttons press the page's own media buttons, as the tray's do.
 */
import { BrowserWindow, ipcMain, screen, session, type IpcMainInvokeEvent, type WebContents } from "electron";
import { MINI_NOW, MINI_PRESS, MINI_STATE, NOTHING_PLAYING, readMiniAction, type MiniLabels, type MiniNow, type MiniState } from "../shared/mini-api";
import { readNowPlaying } from "../shared/nowplaying";
import { MINI_HEIGHT, MINI_WIDTH, placeMini, type Spot } from "../shared/settings";
import { shortcutFor } from "../shared/shortcuts";
import type { Language } from "../shared/strings";

export type Transport = "toggle" | "nexttrack" | "previoustrack";

export interface MiniHost {
    asset(name: string): string;
    background: string;
    mac: boolean;
    language(): Language;
    labels(): MiniLabels;
    /** The page that shows the server, and that server's address. Null when no server is shown. */
    page(): { contents: WebContents; server: string } | null;
    /** The cover at this address as a `data:` address, or null. */
    cover(address: string): Promise<string | null>;
    transport(action: Transport): void;
    /** Brings the main window forward. */
    show(): void;
    spot(): Spot | null;
    moved(spot: Spot): void;
    /** The mini player opened or closed. */
    changed(): void;
}

/** What the page's preload leaves behind for this question; see `preload/page.ts`. */
const ASK = "window.__kimahubNowPlaying ? window.__kimahubNowPlaying() : null";
const LOOK_EVERY_MILLIS = 1000;

export class MiniPlayer {
    private window: BrowserWindow | null = null;
    private timer: NodeJS.Timeout | null = null;
    private looking = false;
    private now: MiniNow = NOTHING_PLAYING;
    private coverAddress: string | null = null;
    private coverBytes: string | null = null;

    constructor(private readonly host: MiniHost) {
        const mine = (event: IpcMainInvokeEvent) =>
            this.window !== null && event.sender === this.window.webContents && event.senderFrame?.url.startsWith("file:") === true;
        ipcMain.handle(MINI_STATE, (event): MiniState => {
            if (!mine(event)) throw new Error("Not the mini player");
            return { language: host.language(), labels: host.labels(), now: this.now };
        });
        ipcMain.handle(MINI_PRESS, (event, wanted: unknown) => {
            if (!mine(event)) throw new Error("Not the mini player");
            const action = readMiniAction(wanted);
            if (action === "close") this.close();
            else if (action === "show") host.show();
            else if (action) {
                host.transport(action);
                // The page needs a moment to act; do not wait for the next regular look.
                setTimeout(() => void this.look(), 200);
                setTimeout(() => void this.look(), 700);
            }
        });
    }

    get isOpen(): boolean {
        return this.window !== null;
    }

    toggle(): void {
        if (this.window) this.close();
        else this.open();
    }

    close(): void {
        const window = this.window;
        if (!window) return;
        this.window = null;
        if (this.timer) clearInterval(this.timer);
        this.timer = null;
        this.now = NOTHING_PLAYING;
        this.coverAddress = null;
        this.coverBytes = null;
        if (!window.isDestroyed()) window.destroy();
        this.host.changed();
    }

    private open(): void {
        const pages = session.fromPartition("mini");
        // A local page that stays one: it loads nothing from any network. The cover arrives as bytes.
        pages.webRequest.onBeforeRequest((details, callback) => callback({ cancel: !/^(file:|devtools:|data:image\/)/.test(details.url) }));
        pages.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
        pages.setPermissionCheckHandler(() => false);
        const spot = placeMini(this.host.spot(), screen.getAllDisplays().map((display) => display.workArea));
        const window = new BrowserWindow({
            x: spot.x,
            y: spot.y,
            width: MINI_WIDTH,
            height: MINI_HEIGHT,
            useContentSize: true,
            frame: false,
            resizable: false,
            maximizable: false,
            minimizable: false,
            fullscreenable: false,
            alwaysOnTop: true,
            skipTaskbar: true,
            show: false,
            backgroundColor: this.host.background,
            title: "Kima Hub",
            icon: this.host.asset("icons/window.png"),
            webPreferences: {
                session: pages,
                preload: this.host.asset("preload-mini.js"),
                contextIsolation: true,
                sandbox: true,
                nodeIntegration: false,
                webviewTag: false,
                spellcheck: false,
            },
        });
        this.window = window;
        window.setAlwaysOnTop(true, "floating");
        window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
        window.webContents.on("will-navigate", (event) => event.preventDefault());
        window.webContents.on("before-input-event", (event, input) => {
            if (shortcutFor(input, this.host.mac) !== "mini") return;
            event.preventDefault();
            this.close();
        });
        // Shown without taking the keyboard away from whatever the person is working in.
        window.once("ready-to-show", () => {
            if (this.window === window) window.showInactive();
        });
        let saving: NodeJS.Timeout | null = null;
        window.on("move", () => {
            if (saving) clearTimeout(saving);
            saving = setTimeout(() => {
                if (window.isDestroyed()) return;
                const [x, y] = window.getPosition();
                if (x !== undefined && y !== undefined) this.host.moved({ x, y });
            }, 600);
        });
        window.on("closed", () => {
            if (saving) clearTimeout(saving);
            if (this.window === window) this.close();
        });
        void window.loadFile(this.host.asset("mini.html"));
        this.timer = setInterval(() => void this.look(), LOOK_EVERY_MILLIS);
        void this.look();
        this.host.changed();
    }

    /** Asks the page what it is playing. The page is never trusted with more than the answer. */
    private async look(): Promise<void> {
        if (this.looking || !this.window) return;
        this.looking = true;
        try {
            const page = this.host.page();
            let raw: unknown = null;
            if (page && !page.contents.isDestroyed() && !page.contents.isLoadingMainFrame()) {
                raw = await Promise.race([
                    page.contents.executeJavaScript(ASK, false),
                    new Promise((resolve) => setTimeout(() => resolve(null), 3000)),
                ]);
            }
            const playing = page ? readNowPlaying(raw, page.server) : null;
            if (!playing) {
                this.coverAddress = null;
                this.coverBytes = null;
                this.tell(NOTHING_PLAYING);
                return;
            }
            if (playing.artwork !== this.coverAddress) {
                const wanted = playing.artwork;
                this.coverAddress = wanted;
                this.coverBytes = null;
                if (wanted) {
                    void this.host.cover(wanted).then((bytes) => {
                        if (this.coverAddress !== wanted || !this.window) return;
                        this.coverBytes = bytes;
                        this.tell({ ...this.now, cover: bytes });
                    });
                }
            }
            this.tell({ active: true, title: playing.title, artist: playing.artist, playing: playing.playing, cover: this.coverBytes });
        } catch {
            // A page that is navigating or gone answers nothing; the next look asks again.
        } finally {
            this.looking = false;
        }
    }

    private tell(next: MiniNow): void {
        const same = (Object.keys(next) as (keyof MiniNow)[]).every((name) => next[name] === this.now[name]);
        this.now = next;
        const window = this.window;
        if (!same && window && !window.isDestroyed()) window.webContents.send(MINI_NOW, next);
    }
}
