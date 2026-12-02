/**
 * Command palette plumbing shared by the eager opener and the lazy palette:
 * the open event, the keyboard shortcut test, fuzzy matching and the per-device
 * list of recently opened items. No React and no UI here, so the opener stays tiny.
 */

import { STORAGE_KEYS } from "./storage-keys";

/** Dispatch on `window` to open the palette from anywhere (search buttons, menus). */
export const COMMAND_PALETTE_OPEN_EVENT = "kima:open-command-palette";

export interface CommandPaletteOpenDetail {
    /** Optional text to start with. */
    query?: string;
}

export function openCommandPalette(detail: CommandPaletteOpenDetail = {}): void {
    if (typeof window === "undefined") return;
    window.dispatchEvent(new CustomEvent<CommandPaletteOpenDetail>(COMMAND_PALETTE_OPEN_EVENT, { detail }));
}

/** Opens a create form on /playlists without a navigation (the page listens). */
export const PLAYLIST_CREATE_EVENT = "kima:create-playlist";
export type PlaylistCreateKind = "playlist" | "smart";

/** Opens the playlist create form: by event on /playlists, otherwise via ?new=. */
export function openPlaylistCreate(kind: PlaylistCreateKind, navigate: (href: string) => void): void {
    if (window.location.pathname === "/playlists") {
        window.dispatchEvent(new CustomEvent<PlaylistCreateKind>(PLAYLIST_CREATE_EVENT, { detail: kind }));
    } else {
        navigate(`/playlists?new=${kind}`);
    }
}

function isTypingTarget(target: EventTarget | null): boolean {
    if (!(target instanceof Element)) return false;
    return Boolean(target.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"], [role="textbox"], [role="combobox"]'));
}

/**
 * "mod" for ⌘K / Ctrl+K (works everywhere, also in text fields), "slash" for a
 * bare "/" outside text fields, or null. Events another handler already took
 * (defaultPrevented) are left alone, so existing "/" handlers keep priority.
 */
export function commandPaletteShortcut(e: KeyboardEvent): "mod" | "slash" | null {
    if (e.defaultPrevented || e.isComposing) return null;
    if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "k") return "mod";
    if (e.key === "/" && !e.metaKey && !e.ctrlKey && !e.altKey && !isTypingTarget(e.target)) return "slash";
    return null;
}

/** Lower case without diacritics, so "cafe" finds "Café" and "e" finds "é". */
export function normalizeForMatch(value: string): string {
    return value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
}

/**
 * Small fuzzy score: higher is better, null when the query letters do not all
 * appear in order. Prefix and word-start matches outrank scattered letters.
 */
export function fuzzyScore(query: string, text: string): number | null {
    const q = normalizeForMatch(query);
    const s = normalizeForMatch(text);
    if (!q) return 0;
    if (!s) return null;
    if (s.startsWith(q)) return 1000 - s.length;
    const wordIndex = s.search(new RegExp(`(^|[\\s/·:(-])${q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`));
    if (wordIndex >= 0) return 800 - wordIndex;
    const index = s.indexOf(q);
    if (index >= 0) return 600 - index;
    // Every query letter (spaces ignored) in order, close together: "nwpl"
    // finds "New playlist", but two letters do not match half the catalog.
    const letters = q.replace(/\s+/g, "");
    if (letters.length < 3) return null;
    let score = 0;
    let at = -1;
    let first = -1;
    let previous = -2;
    for (const char of letters) {
        at = s.indexOf(char, at + 1);
        if (at < 0) return null;
        if (first < 0) first = at;
        const wordStart = at === 0 || /[\s/·:(-]/.test(s[at - 1]);
        score += (at === previous + 1 ? 6 : 1) + (wordStart ? 8 : 0);
        previous = at;
    }
    if (at - first > letters.length * 4) return null;
    return Math.min(400, score * 4);
}

/** Best score over several texts (English label, Dutch label, keywords). */
export function bestFuzzyScore(query: string, texts: readonly string[]): number | null {
    let best: number | null = null;
    for (const text of texts) {
        const score = fuzzyScore(query, text);
        if (score !== null && (best === null || score > best)) best = score;
    }
    return best;
}

/* ---------- Recent items (per device) ---------- */

export const COMMAND_PALETTE_RECENT_KEY = STORAGE_KEYS.COMMAND_PALETTE_RECENT;
export const COMMAND_PALETTE_RECENT_LIMIT = 5;

export type MusicEntityType = "artist" | "album" | "track" | "playlist";

export interface RecentTrack {
    id: string;
    title: string;
    duration: number;
    artist: { id?: string; name: string };
    album: { id?: string; title: string; coverArt?: string };
}

export type RecentCommand =
    | { kind: "action"; id: string }
    | {
        kind: "music";
        type: MusicEntityType;
        id: string;
        title: string;
        subtitle: string;
        href: string;
        image?: string;
        track?: RecentTrack;
    };

export function recentKey(item: RecentCommand): string {
    return item.kind === "action" ? `action:${item.id}` : `${item.type}:${item.id}`;
}

function isRecent(value: unknown): value is RecentCommand {
    if (!value || typeof value !== "object") return false;
    const item = value as Record<string, unknown>;
    if (item.kind === "action") return typeof item.id === "string";
    return item.kind === "music" &&
        typeof item.id === "string" &&
        typeof item.title === "string" &&
        typeof item.subtitle === "string" &&
        typeof item.href === "string" &&
        item.href.startsWith("/") && !item.href.startsWith("//") &&
        ["artist", "album", "track", "playlist"].includes(item.type as string);
}

export function readRecentCommands(): RecentCommand[] {
    try {
        const parsed: unknown = JSON.parse(window.localStorage.getItem(COMMAND_PALETTE_RECENT_KEY) ?? "[]");
        return Array.isArray(parsed) ? parsed.filter(isRecent).slice(0, COMMAND_PALETTE_RECENT_LIMIT) : [];
    } catch {
        return [];
    }
}

export function rememberRecentCommand(item: RecentCommand): RecentCommand[] {
    const key = recentKey(item);
    const next = [item, ...readRecentCommands().filter((entry) => recentKey(entry) !== key)]
        .slice(0, COMMAND_PALETTE_RECENT_LIMIT);
    try {
        window.localStorage.setItem(COMMAND_PALETTE_RECENT_KEY, JSON.stringify(next));
    } catch {
        // Storage may be blocked (private mode); the palette works without history.
    }
    return next;
}
