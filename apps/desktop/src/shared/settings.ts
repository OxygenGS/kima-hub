/**
 * What the shell remembers between runs. No password, no session and no key is ever in here: signing
 * in happens in the server's own pages or by linking this computer, and the key of a linked computer
 * is kept by the system's keychain (see `vault.ts`).
 */
import { normalize } from "./address";

export interface SavedServer {
    /** Normalized address, ending in a slash. */
    address: string;
    /** The name the server gave itself, to show in the list. */
    name: string;
    /** SHA-256 (lowercase hex) of the one certificate the person accepted for this server, if any. */
    pin?: string;
}

export interface WindowPlace {
    x?: number;
    y?: number;
    width: number;
    height: number;
    maximized: boolean;
}

export interface Settings {
    servers: SavedServer[];
    /** Address of the server the window opens on. */
    current: string | null;
    closeToTray: boolean;
    startAtLogin: boolean;
    checkUpdates: boolean;
    /** Whether the "keeps running" notice was shown once. */
    toldAboutTray: boolean;
    window: WindowPlace | null;
    /** Where the mini player was left. */
    mini: Spot | null;
}

export interface Spot {
    x: number;
    y: number;
}

export const DEFAULT_WINDOW: WindowPlace = { width: 1280, height: 820, maximized: false };
export const MIN_WIDTH = 420;
export const MIN_HEIGHT = 520;
const MAX_SERVERS = 20;

export function defaults(): Settings {
    return { servers: [], current: null, closeToTray: true, startAtLogin: false, checkUpdates: true, toldAboutTray: false, window: null, mini: null };
}

const PIN = /^[0-9a-f]{64}$/;

function readServer(value: unknown): SavedServer | null {
    if (typeof value !== "object" || value === null) return null;
    const fields = value as Record<string, unknown>;
    if (typeof fields.address !== "string") return null;
    let address: string;
    try {
        const url = new URL(fields.address);
        if (url.protocol !== "http:" && url.protocol !== "https:") return null;
        address = normalize(url);
    } catch {
        return null;
    }
    const server: SavedServer = { address, name: typeof fields.name === "string" ? fields.name.slice(0, 80) : "" };
    if (typeof fields.pin === "string" && PIN.test(fields.pin) && address.startsWith("https:")) server.pin = fields.pin;
    return server;
}

function readWindow(value: unknown): WindowPlace | null {
    if (typeof value !== "object" || value === null) return null;
    const fields = value as Record<string, unknown>;
    const whole = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? Math.round(v) : undefined);
    const width = whole(fields.width);
    const height = whole(fields.height);
    if (width === undefined || height === undefined) return null;
    const place: WindowPlace = { width: Math.max(width, MIN_WIDTH), height: Math.max(height, MIN_HEIGHT), maximized: fields.maximized === true };
    const x = whole(fields.x);
    const y = whole(fields.y);
    if (x !== undefined && y !== undefined) {
        place.x = x;
        place.y = y;
    }
    return place;
}

function readSpot(value: unknown): Spot | null {
    if (typeof value !== "object" || value === null) return null;
    const { x, y } = value as Record<string, unknown>;
    const whole = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && Math.abs(v) < 1_000_000;
    return whole(x) && whole(y) ? { x: Math.round(x), y: Math.round(y) } : null;
}

/** Reads a settings file. Whatever is damaged or unknown falls back to the default, piece by piece. */
export function readSettings(text: string | null): Settings {
    const settings = defaults();
    if (!text) return settings;
    let json: unknown;
    try {
        json = JSON.parse(text);
    } catch {
        return settings;
    }
    if (typeof json !== "object" || json === null) return settings;
    const fields = json as Record<string, unknown>;
    if (Array.isArray(fields.servers)) {
        for (const entry of fields.servers) {
            const server = readServer(entry);
            if (server && !settings.servers.some((known) => known.address === server.address) && settings.servers.length < MAX_SERVERS) {
                settings.servers.push(server);
            }
        }
    }
    if (typeof fields.current === "string" && settings.servers.some((server) => server.address === fields.current)) {
        settings.current = fields.current;
    }
    for (const flag of ["closeToTray", "startAtLogin", "checkUpdates", "toldAboutTray"] as const) {
        if (typeof fields[flag] === "boolean") settings[flag] = fields[flag] as boolean;
    }
    settings.window = readWindow(fields.window);
    settings.mini = readSpot(fields.mini);
    return settings;
}

/** Adds a server or replaces the one at the same address, and makes it the current one. Newest first. */
export function withServer(settings: Settings, server: SavedServer): Settings {
    const servers = [server, ...settings.servers.filter((known) => known.address !== server.address)].slice(0, MAX_SERVERS);
    return { ...settings, servers, current: server.address };
}

export function withoutServer(settings: Settings, address: string): Settings {
    return {
        ...settings,
        servers: settings.servers.filter((server) => server.address !== address),
        current: settings.current === address ? null : settings.current,
    };
}

export function currentServer(settings: Settings): SavedServer | null {
    return settings.servers.find((server) => server.address === settings.current) ?? null;
}

export interface Area {
    x: number;
    y: number;
    width: number;
    height: number;
}

/**
 * Where the window opens. A remembered place is used only while enough of it is on a screen that is
 * still there: a window that opens out of sight looks like an app that does not start.
 */
export function placeOnScreens(place: WindowPlace | null, screens: Area[]): WindowPlace {
    if (!place) return { ...DEFAULT_WINDOW };
    const size = { width: place.width, height: place.height, maximized: place.maximized };
    if (place.x === undefined || place.y === undefined) return size;
    const { x, y } = place;
    const visible = screens.some((screen) => {
        const across = Math.min(x + place.width, screen.x + screen.width) - Math.max(x, screen.x);
        const down = Math.min(y + place.height, screen.y + screen.height) - Math.max(y, screen.y);
        // The title bar must be reachable: a good part of the width, and the top edge on the screen.
        return across >= 120 && down >= 80 && y >= screen.y - 10;
    });
    return visible ? { ...size, x, y } : size;
}

export const MINI_WIDTH = 360;
export const MINI_HEIGHT = 104;

/**
 * Where the mini player opens: where it was left while all of it is still on a screen, and otherwise
 * in the bottom right corner of the first screen, clear of the edge.
 */
export function placeMini(spot: Spot | null, screens: Area[]): Spot {
    const fits = (screen: Area, at: Spot) =>
        at.x >= screen.x && at.y >= screen.y && at.x + MINI_WIDTH <= screen.x + screen.width && at.y + MINI_HEIGHT <= screen.y + screen.height;
    if (spot && screens.some((screen) => fits(screen, spot))) return spot;
    const first = screens[0];
    if (!first) return { x: 0, y: 0 };
    return { x: Math.max(first.x, first.x + first.width - MINI_WIDTH - 24), y: Math.max(first.y, first.y + first.height - MINI_HEIGHT - 24) };
}
