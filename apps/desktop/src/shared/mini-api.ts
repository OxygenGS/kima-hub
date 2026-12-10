/** What the mini player may ask of the shell: what is playing, and five buttons. */
import type { Language } from "./strings";

export interface MiniNow {
    /** False when no server is shown or nothing is loaded in its player. */
    active: boolean;
    title: string;
    artist: string;
    playing: boolean;
    /** The cover as a `data:` address, or null. */
    cover: string | null;
}

export interface MiniLabels {
    play: string;
    pause: string;
    next: string;
    previous: string;
    close: string;
    show: string;
    nothing: string;
}

export interface MiniState {
    language: Language;
    labels: MiniLabels;
    now: MiniNow;
}

export const MINI_ACTIONS = ["toggle", "nexttrack", "previoustrack", "show", "close"] as const;
export type MiniAction = (typeof MINI_ACTIONS)[number];

export function readMiniAction(value: unknown): MiniAction | null {
    return typeof value === "string" && (MINI_ACTIONS as readonly string[]).includes(value) ? (value as MiniAction) : null;
}

export interface MiniApi {
    state(): Promise<MiniState>;
    press(action: MiniAction): Promise<void>;
    /** Called whenever what is playing changed. */
    onNow(listener: (now: MiniNow) => void): void;
}

export const MINI_STATE = "kimahub-mini:state";
export const MINI_PRESS = "kimahub-mini:press";
export const MINI_NOW = "kimahub-mini:now";

export const NOTHING_PLAYING: MiniNow = { active: false, title: "", artist: "", playing: false, cover: null };

/** A message from the shell, read again in the mini player's own script. */
export function readMiniNow(value: unknown): MiniNow {
    if (typeof value !== "object" || value === null) return NOTHING_PLAYING;
    const fields = value as Record<string, unknown>;
    const text = (field: unknown) => (typeof field === "string" ? field : "");
    const cover = typeof fields.cover === "string" && fields.cover.startsWith("data:image/") ? fields.cover : null;
    return { active: fields.active === true, title: text(fields.title), artist: text(fields.artist), playing: fields.playing === true, cover };
}
