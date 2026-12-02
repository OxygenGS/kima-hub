/**
 * Download an image from an untrusted address with SSRF checks on EVERY hop.
 * Redirects are followed by hand (at most `maxRedirects`), each new address
 * validated before it is contacted, so a public host cannot bounce the server
 * to an internal one. One deadline covers the whole exchange and the body is
 * read with a byte cap, so a slow or endless response cannot hold memory.
 */
import { USER_AGENT } from "../config";
import { validateUrlForFetch } from "./ssrf";

export type SafeFetchFailure = "blocked" | "redirects" | "http" | "not_image" | "too_large" | "timeout" | "network";

export class SafeFetchError extends Error {
    constructor(message: string, readonly reason: SafeFetchFailure, readonly status?: number) {
        super(message);
        this.name = "SafeFetchError";
    }
}

export interface SafeImageFetchOptions {
    timeoutMs?: number;
    maxBytes?: number;
    maxRedirects?: number;
    /**
     * An administrator-configured origin (e.g. a LAN Audiobookshelf) that may
     * be private. Hops on exactly this origin skip the SSRF check; a redirect
     * anywhere else is checked like any other untrusted address.
     */
    trustedOrigin?: string;
    /**
     * Extra request headers. They are sent only to the first request's origin
     * and dropped once a redirect leaves it, so credentials never travel on.
     */
    headers?: Record<string, string>;
}

export async function fetchImageBytes(
    url: string,
    options: SafeImageFetchOptions = {},
): Promise<{ bytes: Buffer; contentType: string }> {
    const timeoutMs = options.timeoutMs ?? 8000;
    const maxBytes = options.maxBytes ?? 15 * 1024 * 1024;
    const maxRedirects = options.maxRedirects ?? 3;
    const signal = AbortSignal.timeout(timeoutMs);

    let current = url;
    const firstOrigin = originOf(url);
    const trustedOrigin = options.trustedOrigin ? originOf(options.trustedOrigin) : null;
    try {
        for (let hop = 0; ; hop++) {
            const origin = originOf(current);
            if (origin === null || origin !== trustedOrigin) {
                const blocked = await validateUrlForFetch(current);
                if (blocked) throw new SafeFetchError(blocked, "blocked");
            }

            const extra = origin === firstOrigin ? options.headers : undefined;
            const response = await fetch(current, {
                headers: { ...extra, "User-Agent": USER_AGENT, Accept: "image/*" },
                redirect: "manual",
                signal,
            });

            if (response.status >= 300 && response.status < 400) {
                const location = response.headers.get("location");
                await response.body?.cancel().catch(() => undefined);
                if (!location) throw new SafeFetchError("Redirect without a location", "http");
                if (hop >= maxRedirects) throw new SafeFetchError("Too many redirects", "redirects");
                current = new URL(location, current).toString();
                continue;
            }

            if (!response.ok) {
                await response.body?.cancel().catch(() => undefined);
                throw new SafeFetchError(`HTTP ${response.status}`, "http", response.status);
            }

            const contentType = (response.headers.get("content-type") ?? "").toLowerCase();
            if (!contentType.startsWith("image/")) {
                await response.body?.cancel().catch(() => undefined);
                throw new SafeFetchError("Not an image", "not_image");
            }
            const declared = Number(response.headers.get("content-length"));
            if (Number.isFinite(declared) && declared > maxBytes) {
                await response.body?.cancel().catch(() => undefined);
                throw new SafeFetchError("Image too large", "too_large");
            }

            const bytes = await readCapped(response, maxBytes);
            return { bytes, contentType };
        }
    } catch (error) {
        if (error instanceof SafeFetchError) throw error;
        if (signal.aborted) throw new SafeFetchError("Timed out", "timeout");
        throw new SafeFetchError(error instanceof Error ? error.message : String(error), "network");
    }
}

/** The http(s) origin of a URL, or null for anything else. */
function originOf(url: string): string | null {
    try {
        const parsed = new URL(url);
        return parsed.protocol === "http:" || parsed.protocol === "https:" ? parsed.origin : null;
    } catch {
        return null;
    }
}

async function readCapped(response: Response, maxBytes: number): Promise<Buffer> {
    if (!response.body) return Buffer.alloc(0);
    const reader = response.body.getReader();
    const chunks: Buffer[] = [];
    let total = 0;
    for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > maxBytes) {
            await reader.cancel().catch(() => undefined);
            throw new SafeFetchError("Image too large", "too_large");
        }
        chunks.push(Buffer.from(value));
    }
    return Buffer.concat(chunks, total);
}
