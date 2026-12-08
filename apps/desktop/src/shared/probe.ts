/**
 * Asks an address who it is, before anything is shown from it. The same search as the Android app's
 * (`ServerProbe` there): candidates in order, stop at the first Kima Hub, and stop at an `https`
 * address whose certificate is not trusted, so `http` is never tried behind the person's back.
 */
import { normalize } from "./address";
import { judge, readClientInfo, readHealthVersion, type ClientInfo, type Compat } from "./compat";

/** What the shell shows about a certificate before it asks whether to accept it. */
export interface ShownCertificate {
    /** SHA-256 of the certificate, lowercase hex. This is the pin. */
    sha256: string;
    /** The host names and addresses the certificate says it is for. */
    names: string[];
    /** Milliseconds since 1970, or null when the date could not be read. */
    validUntil: number | null;
}

export type ProbeResult =
    /** A Kima Hub this shell can show. `address` is where it really lives, after any redirect. */
    | { kind: "found"; address: string; info: ClientInfo }
    | { kind: "incompatible"; address: string; why: Exclude<Compat, { kind: "works" }> }
    /** `changed` is true when another certificate had been accepted for this server before. */
    | { kind: "untrusted"; address: string; certificate: ShownCertificate | null; changed: boolean }
    | { kind: "unreachable"; address: string };

export interface Answer {
    status: number;
    /** The body read as JSON, or null when it is not JSON. */
    json: unknown;
    finalUrl: string;
}

export interface Wire {
    /** Fetches a small JSON document. Rejects when no answer came; see `aboutTrust`. */
    get(url: string): Promise<Answer>;
    /** Whether a rejection of `get` means the server's certificate was not accepted. */
    aboutTrust(error: unknown): boolean;
    /** The certificate the host last presented, if one was seen. */
    certificateOf(address: string): ShownCertificate | null;
}

const INFO_PATH = "api/client/info";

export async function check(address: string, wire: Wire, pinned: boolean): Promise<ProbeResult> {
    try {
        const answer = await wire.get(new URL(INFO_PATH, address).href);
        const info = answer.status === 200 ? readClientInfo(answer.json) : null;
        const health = info ? null : await healthVersion(address, wire);
        const compat = judge(info, health);
        if (compat.kind !== "works" || !info) return { kind: "incompatible", address, why: compat as Exclude<Compat, { kind: "works" }> };
        return { kind: "found", address: homeOf(answer.finalUrl) ?? address, info };
    } catch (error) {
        if (wire.aboutTrust(error)) return { kind: "untrusted", address, certificate: wire.certificateOf(address), changed: pinned };
        return { kind: "unreachable", address };
    }
}

export async function find(candidates: string[], wire: Wire, pinned: (address: string) => boolean): Promise<ProbeResult> {
    let best: ProbeResult | null = null;
    for (const candidate of candidates) {
        const result = await check(candidate, wire, pinned(candidate));
        if (result.kind === "found" || result.kind === "untrusted") return result;
        if (result.kind === "incompatible") {
            if (result.why.kind !== "not-kima") return result;
            if (best?.kind !== "incompatible") best = result;
        } else if (!best) {
            best = result;
        }
    }
    if (!best) throw new Error("No address to try");
    return best;
}

async function healthVersion(address: string, wire: Wire): Promise<string | null> {
    try {
        return readHealthVersion((await wire.get(new URL("api/health", address).href)).json);
    } catch {
        return null;
    }
}

/** A server that redirects (to `https`, or to its real name) is kept under the address it ended on. */
function homeOf(finalUrl: string): string | null {
    try {
        const url = new URL(finalUrl);
        if (url.protocol !== "http:" && url.protocol !== "https:") return null;
        if (!url.pathname.endsWith(`/${INFO_PATH}`)) return null;
        url.pathname = url.pathname.slice(0, -INFO_PATH.length);
        return normalize(url);
    } catch {
        return null;
    }
}
