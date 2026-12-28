/**
 * Axios requests to untrusted addresses (podcast feeds and enclosures) with the
 * SSRF check on EVERY hop. Axios' own redirect following would contact each
 * new address without asking, so redirects are disabled and followed here by
 * hand, each target validated before it is contacted.
 *
 * Feeds are read whole, so callers pass `maxContentLength`; episode audio is
 * streamed and can be hundreds of megabytes, so it is not capped here.
 */
import axios, { AxiosError, AxiosRequestConfig, AxiosResponse } from "axios";
import { guardedHttpAgent, guardedHttpsAgent, validateUrlForFetch } from "./ssrf";

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);
export const DEFAULT_MAX_REDIRECTS = 5;
/** A podcast feed larger than this is not a feed. */
export const MAX_FEED_BYTES = 20 * 1024 * 1024;

export class SafeHttpBlockedError extends Error {
    constructor(message: string, readonly url: string) {
        super(message);
        this.name = "SafeHttpBlockedError";
    }
}

export interface SafeRequestConfig extends AxiosRequestConfig {
    url: string;
    /** Redirect hops allowed after the first request (default 5). */
    maxRedirects?: number;
}

/**
 * Behind an outgoing proxy (HTTP_PROXY and friends) the socket goes to the proxy, which may rightly be
 * on the LAN, so the guard would refuse every request; there the check before each hop is what remains.
 */
function connectionGuard(): Pick<AxiosRequestConfig, "httpAgent" | "httpsAgent"> {
    const env = process.env;
    const proxied = env.HTTP_PROXY || env.http_proxy || env.HTTPS_PROXY || env.https_proxy || env.ALL_PROXY || env.all_proxy;
    return proxied ? {} : { httpAgent: guardedHttpAgent, httpsAgent: guardedHttpsAgent };
}

const defaultValidateStatus = (status: number) => status >= 200 && status < 300;

/** Throw away a response we are not going to hand on (a redirect hop). */
function discard(response: AxiosResponse): void {
    const data = response.data as { destroy?: () => void } | undefined;
    if (data && typeof data.destroy === "function") data.destroy();
}

/**
 * Like `axios.request`, except that the first address and every redirect
 * target pass `validateUrlForFetch` before they are contacted. A blocked hop
 * rejects with `SafeHttpBlockedError`; a status the caller's `validateStatus`
 * refuses rejects with an `AxiosError` carrying `response`, as axios would.
 */
export async function safeAxiosRequest<T = any>(config: SafeRequestConfig): Promise<AxiosResponse<T>> {
    const { maxRedirects = DEFAULT_MAX_REDIRECTS, validateStatus, ...rest } = config;
    const accept = validateStatus ?? defaultValidateStatus;
    let method = (rest.method ?? "get").toLowerCase();
    let current = rest.url;

    for (let hop = 0; ; hop++) {
        const blocked = await validateUrlForFetch(current);
        if (blocked) throw new SafeHttpBlockedError(`Blocked URL: ${blocked}`, current);

        const response = await axios.request<T>({
            // The connection resolves the name once more; these agents check that answer too.
            ...connectionGuard(),
            ...rest,
            method,
            url: current,
            maxRedirects: 0,
            // Decide on the status ourselves so a redirect reaches us.
            validateStatus: () => true,
        });

        const location = response.headers?.location;
        if (REDIRECT_STATUSES.has(response.status) && typeof location === "string" && location) {
            discard(response);
            if (hop >= maxRedirects) {
                throw new SafeHttpBlockedError("Too many redirects", current);
            }
            current = new URL(location, current).toString();
            if (response.status === 303 && method !== "head") method = "get";
            continue;
        }

        if (!accept(response.status)) {
            discard(response);
            throw new AxiosError(
                `Request failed with status code ${response.status}`,
                response.status >= 500 ? AxiosError.ERR_BAD_RESPONSE : AxiosError.ERR_BAD_REQUEST,
                response.config,
                response.request,
                response,
            );
        }
        return response;
    }
}

export function safeAxiosGet<T = any>(url: string, config: Omit<SafeRequestConfig, "url"> = {}) {
    return safeAxiosRequest<T>({ ...config, url, method: "get" });
}

export function safeAxiosHead<T = any>(url: string, config: Omit<SafeRequestConfig, "url"> = {}) {
    return safeAxiosRequest<T>({ ...config, url, method: "head" });
}
