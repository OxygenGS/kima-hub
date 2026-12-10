/**
 * Linking this computer as a device, and what follows from it. The flow is the Android app's
 * (`DeviceLinker` there): the person makes a code in Kima on the web, the shell sends it with a
 * device name and a pairing number, and the server answers only once the person approved or denied.
 * The shell never sees a password; what it receives is a key of its own, which the person can remove
 * from their account at any time.
 */
import { originOf } from "./address";
import { API_LEVEL } from "./compat";

/** The header the key travels in. It is never put in an address. */
export const KEY_HEADER = "X-API-Key";
/** What the shell says it is, so the device list can name it. */
export const CLIENT_HEADER = "X-Kima-Client";

/** `desktop; 0.2.0; 2`: kind, version and contract level, in the form the server reads. */
export function clientIdentity(version: string): string {
    const clean = version.replace(/[^0-9A-Za-z.+_-]/g, "").slice(0, 32);
    return `desktop; ${/^[0-9A-Za-z]/.test(clean) ? clean : "0"}; ${API_LEVEL}`;
}

/**
 * Whether a request gets the key: only a request to the API of the server the key belongs to. Never
 * another origin, never the same host over another scheme or port, never a path beside the server's
 * own (behind a reverse proxy), and never the pages, scripts and pictures that need no sign-in.
 */
export function signs(target: string, server: string): boolean {
    let url: URL;
    try {
        url = new URL(target);
    } catch {
        return false;
    }
    if (url.protocol !== "http:" && url.protocol !== "https:") return false;
    if (url.username || url.password) return false;
    if (url.origin !== originOf(server)) return false;
    return url.pathname.startsWith(`${new URL(server).pathname}api/`);
}

/** Whether this is the request the web app makes when the person chooses "sign out" in it. */
export function isSignOut(method: string, target: string, server: string): boolean {
    if (method.toUpperCase() !== "POST" || !signs(target, server)) return false;
    return new URL(target).pathname === `${new URL(server).pathname}api/auth/logout`;
}

/** A link code as the server knows it: six letters and digits. Null when what was typed is not one. */
export function readCode(typed: unknown): string | null {
    if (typeof typed !== "string") return null;
    const code = typed.replace(/[\s-]/g, "").toUpperCase();
    return /^[A-Z0-9]{6}$/.test(code) ? code : null;
}

/** The name the person reads in their device list. At most what the server keeps. */
export function readDeviceName(typed: unknown, fallback: string): string {
    const clean = (value: string) => value.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, 100).trim();
    const name = typeof typed === "string" ? clean(typed) : "";
    return name || clean(fallback) || "Kima Hub desktop";
}

/** Four digits shown here and on the approving page, so the person approves this computer and not a stranger's. */
export function newPairingNumber(random: (below: number) => number): string {
    return String(random(10_000)).padStart(4, "0");
}

/** What the shell keeps of a link. `key` is the secret; the rest is for showing and for naming the key. */
export interface DeviceKey {
    key: string;
    keyId: string;
    username: string;
    deviceName: string;
}

export interface LinkRequest {
    method: "GET" | "POST" | "DELETE";
    url: string;
    /** Sent in the key header when given. */
    key?: string;
    body?: unknown;
    /** How long to wait for the answer. */
    waitMillis: number;
    signal?: AbortSignal;
}

export interface LinkWire {
    /** Rejects when no answer came. Never follows a redirect: the key goes to the server it is for, or nowhere. */
    send(request: LinkRequest): Promise<{ status: number; json: unknown }>;
}

export type LinkOutcome =
    | { kind: "linked"; key: DeviceKey }
    /** No such code on this server, or not a code at all. */
    | { kind: "wrong-code" }
    | { kind: "denied" }
    /** Past its five minutes or used already. */
    | { kind: "code-spent" }
    /** Another device is waiting on the same code. */
    | { kind: "busy" }
    /** Nobody approved in the time the shell was willing to wait. */
    | { kind: "no-answer" }
    | { kind: "unreachable" }
    | { kind: "unexpected" }
    | { kind: "cancelled" };

/** The server holds a request for about 45 seconds; a little more is allowed for the way there and back. */
export const VERIFY_WAIT_MILLIS = 75_000;
const ANSWER_MILLIS = 16_000;
const KEY = /^[A-Za-z0-9._~+/=-]{16,512}$/;

function readLinked(json: unknown, deviceName: string): DeviceKey | null {
    if (typeof json !== "object" || json === null || Array.isArray(json)) return null;
    const fields = json as Record<string, unknown>;
    if (typeof fields.apiKey !== "string" || !KEY.test(fields.apiKey)) return null;
    return {
        key: fields.apiKey,
        keyId: typeof fields.apiKeyId === "string" ? fields.apiKeyId.slice(0, 100) : "",
        username: typeof fields.username === "string" ? fields.username.slice(0, 80) : "",
        deviceName,
    };
}

/**
 * Waits until the person approves or denies. The server ends each wait after about 45 seconds; the
 * shell asks again until `patienceMillis` have passed, which is as long as a code lives.
 */
export async function link(
    server: string,
    code: string,
    deviceName: string,
    pairingNumber: string,
    wire: LinkWire,
    options: { patienceMillis?: number; now?: () => number; signal?: AbortSignal } = {},
): Promise<LinkOutcome> {
    const { patienceMillis = 5 * 60_000, now = Date.now, signal } = options;
    const started = now();
    const url = new URL("api/device-link/verify", server).href;
    for (;;) {
        if (signal?.aborted) return { kind: "cancelled" };
        let answer: { status: number; json: unknown };
        try {
            answer = await wire.send({ method: "POST", url, body: { code, deviceName, pairingNumber }, waitMillis: VERIFY_WAIT_MILLIS, signal });
        } catch {
            return signal?.aborted ? { kind: "cancelled" } : { kind: "unreachable" };
        }
        switch (answer.status) {
            case 200: {
                const key = readLinked(answer.json, deviceName);
                return key ? { kind: "linked", key } : { kind: "unexpected" };
            }
            case 408:
                if (now() - started >= patienceMillis) return { kind: "no-answer" };
                break;
            case 404:
                return { kind: "wrong-code" };
            case 403:
                return { kind: "denied" };
            case 409:
                return { kind: "busy" };
            case 400:
                return { kind: "code-spent" };
            default:
                return { kind: "unexpected" };
        }
    }
}

/**
 * Asks the server whether the key still counts. Only a plain "no" (401) means it was removed; a
 * server that is down or answers something else says nothing about the key, and the key is kept.
 */
export async function keyState(server: string, key: string, wire: LinkWire): Promise<"valid" | "revoked" | "unknown"> {
    try {
        const answer = await wire.send({ method: "GET", url: new URL("api/api-keys/current", server).href, key, waitMillis: ANSWER_MILLIS });
        if (answer.status === 200) return "valid";
        return answer.status === 401 ? "revoked" : "unknown";
    } catch {
        return "unknown";
    }
}

/**
 * Removes the key from the person's account. "gone" also when the server no longer knows it; "later"
 * when the server could not be asked, so the removal is tried again.
 */
export async function removeKey(server: string, key: string, wire: LinkWire): Promise<"gone" | "later"> {
    try {
        const answer = await wire.send({ method: "DELETE", url: new URL("api/api-keys/current", server).href, key, waitMillis: ANSWER_MILLIS });
        return answer.status === 200 || answer.status === 401 || answer.status === 404 ? "gone" : "later";
    } catch {
        return "later";
    }
}

/**
 * What a sign-in token of the web app looks like (a JSON Web Token). A linked window needs none: one
 * left behind by an earlier sign-in in the window is removed, so no credential stays in a plain file.
 */
export const TOKEN_SHAPE = "^eyJ[A-Za-z0-9_-]{8,}\\.eyJ[A-Za-z0-9_-]{8,}\\.[A-Za-z0-9_-]{16,}$";
