import type { Session } from "electron";
import type { Answer, Wire } from "../shared/probe";
import type { Trust } from "./trust";

/** Asking who is there must not take long: an address that stays silent is given up on. */
const ANSWER_MILLIS = 16_000;
/** A page of any size may answer; a Kima answer is a few hundred bytes. */
const MOST_BYTES = 64 * 1024;

export async function firstBytes(response: Response): Promise<string> {
    const reader = response.body?.getReader();
    if (!reader) return "";
    const parts: Uint8Array[] = [];
    let size = 0;
    while (size < MOST_BYTES) {
        const { done, value } = await reader.read();
        if (done || !value) break;
        parts.push(value);
        size += value.byteLength;
    }
    await reader.cancel().catch(() => undefined);
    return Buffer.concat(parts).subarray(0, MOST_BYTES).toString("utf8");
}

/** Talks through the browser engine's own network stack, so a probe and the window judge a server alike. */
export function wireOver(session: Session, trust: Trust): Wire {
    return {
        async get(url: string): Promise<Answer> {
            const response = await session.fetch(url, {
                headers: { Accept: "application/json" },
                credentials: "omit",
                cache: "no-store",
                signal: AbortSignal.timeout(ANSWER_MILLIS),
            });
            const text = await firstBytes(response);
            let json: unknown = null;
            try {
                json = JSON.parse(text);
            } catch {
                // Not JSON: not a Kima answer.
            }
            return { status: response.status, json, finalUrl: response.url || url };
        },
        aboutTrust: (error) => error instanceof Error && /ERR_CERT_|ERR_SSL_PINNED|ERR_BAD_SSL_CLIENT_AUTH_CERT/.test(error.message),
        certificateOf: (address) => trust.certificateOf(address),
    };
}
