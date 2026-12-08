/** What the chooser page may ask of the shell. Nothing else crosses from a page to the system. */
import type { Exposure } from "./address";
import type { ProbeResult } from "./probe";
import type { Language, Strings } from "./strings";

export interface ChooserState {
    language: Language;
    strings: Strings;
    version: string;
    requiredServer: string;
    servers: { address: string; name: string }[];
    /** Set when the chooser opened because this server could not be shown. */
    unreachable: string | null;
    /** False when that server was looked at a moment ago and still could not be shown: wait for the person. */
    lookAgain: boolean;
    /** Which settings this system has. */
    canStartAtLogin: boolean;
    canUpdate: boolean;
    settings: { closeToTray: boolean; startAtLogin: boolean; checkUpdates: boolean };
}

export type FindResult =
    | { kind: "problem"; problem: "empty" | "invalid" | "scheme" | "credentials" }
    | (ProbeResult & { exposure?: Exposure });

export type SettingName = keyof ChooserState["settings"];

export interface ChooserApi {
    state(): Promise<ChooserState>;
    /** Looks for a server at what was typed. `trust` is a certificate the person just accepted for it. */
    find(input: string, trust?: string): Promise<FindResult>;
    /** Opens a server that `find` found. The shell looks again itself: the page's word is not taken for it. */
    open(address: string, trust?: string): Promise<FindResult>;
    remove(address: string): Promise<ChooserState>;
    set(name: SettingName, value: boolean): Promise<ChooserState>;
}

export const CHANNELS = ["state", "find", "open", "remove", "set"] as const;
export const channel = (name: (typeof CHANNELS)[number]) => `kimahub-chooser:${name}`;
