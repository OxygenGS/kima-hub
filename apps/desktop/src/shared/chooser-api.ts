/** What the chooser page may ask of the shell. Nothing else crosses from a page to the system. */
import type { Exposure } from "./address";
import type { LinkOutcome } from "./link";
import type { ProbeResult } from "./probe";
import type { Language, Strings } from "./strings";

/** Why the chooser asks how to sign in on a server, when it is not simply a new one. */
export type SignInNotice =
    /** The key of this computer was removed from the account. */
    | "revoked"
    /** A key is kept, but the system's keychain did not give it back. */
    | "unreadable"
    | null;

export interface ChooserState {
    language: Language;
    strings: Strings;
    version: string;
    requiredServer: string;
    servers: { address: string; name: string; linked: boolean }[];
    /** Set when the chooser opened because this server could not be shown. */
    unreachable: string | null;
    /** False when that server was looked at a moment ago and still could not be shown: wait for the person. */
    lookAgain: boolean;
    /** Set when the chooser opened to ask how to sign in on this server. `link` goes to the code at once. */
    signIn: { address: string; notice: SignInNotice; link: boolean } | null;
    /** Which settings this system has. */
    canStartAtLogin: boolean;
    canUpdate: boolean;
    settings: { closeToTray: boolean; startAtLogin: boolean; checkUpdates: boolean };
}

export type FindResult =
    | { kind: "problem"; problem: "empty" | "invalid" | "scheme" | "credentials" }
    | (ProbeResult & { exposure?: Exposure });

export type SettingName = keyof ChooserState["settings"];

/** What the link screen needs before it asks for the code. */
export interface LinkOffer {
    /** False when this system has no keychain to keep a key in: then the person signs in in the window. */
    keychain: boolean;
    /** Shown here and on the page where the person approves. */
    pairingNumber: string;
    /** A first suggestion for the name in the device list. */
    deviceName: string;
}

/** How a link ended. The key itself never comes back to the page. */
export type LinkResult =
    | { kind: Exclude<LinkOutcome["kind"], "linked"> | "linked" | "no-keychain" | "store-failed" }
    /** The server was looked at again first, and that did not find it as before. */
    | { kind: "server"; result: FindResult };

export interface ChooserApi {
    state(): Promise<ChooserState>;
    /** Looks for a server at what was typed. `trust` is a certificate the person just accepted for it. */
    find(input: string, trust?: string): Promise<FindResult>;
    /**
     * Opens a server that `find` found. The shell looks again itself: the page's word is not taken for it.
     * A linked server opens with its key; `inWindow` opens it for a sign-in in its own pages instead.
     */
    open(address: string, trust?: string, inWindow?: boolean): Promise<FindResult>;
    remove(address: string): Promise<ChooserState>;
    set(name: SettingName, value: boolean): Promise<ChooserState>;
    /** A new pairing number, and whether a key can be kept at all. */
    offer(): Promise<LinkOffer>;
    /** Links this computer with a code from Kima on the web, and opens the server. Waits for the approval. */
    link(address: string, code: string, deviceName: string, trust?: string): Promise<LinkResult>;
    /** Stops waiting for an approval. */
    cancel(): Promise<void>;
}

export const CHANNELS = ["state", "find", "open", "remove", "set", "offer", "link", "cancel"] as const;
export const channel = (name: (typeof CHANNELS)[number]) => `kimahub-chooser:${name}`;
