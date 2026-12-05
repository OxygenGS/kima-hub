import net from "net";
import https from "https";

/**
 * Finds Cast speakers without any setup, also behind Docker's default bridge network where multicast (mDNS)
 * never reaches the home network. The person's own device tells Kima which home network to look at: the
 * address their request comes from (or the address they opened Kima on) is on that network, so Kima tries
 * the Cast port (8009) on the other addresses of that /24 and asks each answering device its name.
 *
 * Only private IPv4 /24 networks are scanned, only the Cast port, and at most a few networks per request.
 */

const CAST_PORT = 8009;
const CONNECT_TIMEOUT_MS = 700;
const FALLBACK_TIMEOUT_MS = 500;
const CONCURRENCY = 64;
const FALLBACK_CONCURRENCY = 128;
const MAX_NETWORKS = 3;
const CACHE_MS = 60_000;

export interface ScannedDevice {
    host: string;
    name: string | null;
}

function toIPv4(address: string): string | null {
    const plain = address.trim().replace(/^::ffff:/i, "");
    return net.isIPv4(plain) ? plain : null;
}

/**
 * Home networks to scan: the /24 of every private IPv4 hint. 172.16.0.0/12 is left out: Docker's own
 * bridge networks live there (the gateway address is what the backend sees for local requests), and home
 * routers practically never hand out addresses from it.
 */
export function homeNetworksFromHints(hints: Array<string | undefined | null>): string[] {
    const networks: string[] = [];
    for (const hint of hints) {
        const ip = hint ? toIPv4(hint) : null;
        if (!ip) continue;
        const [a, b, c] = ip.split(".").map(Number);
        const isHome = a === 10 || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127);
        if (!isHome) continue;
        const prefix = `${a}.${b}.${c}`;
        if (!networks.includes(prefix)) networks.push(prefix);
        if (networks.length >= MAX_NETWORKS) break;
    }
    return networks;
}

/**
 * Networks home routers hand out by default, tried when the request gives no home network (Kima opened on
 * its own domain through a tunnel or proxy, so the request comes from a public or proxy address). Covers
 * the defaults of common ISP modems and routers (Fritz!Box, KPN/Ziggo, TP-Link, Google, Asus, Apple).
 */
export const COMMON_HOME_NETWORKS = [
    "192.168.1", "192.168.0", "192.168.2", "192.168.178", "192.168.68", "192.168.86",
    "192.168.50", "192.168.10", "192.168.11", "192.168.100", "10.0.0", "10.0.1",
];

/** Networks where speakers were found before; searched first next time, without needing a hint. */
const knownNetworks: string[] = [];

export function rememberNetwork(prefix: string) {
    if (!knownNetworks.includes(prefix)) knownNetworks.unshift(prefix);
    if (knownNetworks.length > MAX_NETWORKS) knownNetworks.length = MAX_NETWORKS;
}

export function rememberedNetworks(): string[] {
    return [...knownNetworks];
}

/** True when something accepts a TCP connection on the Cast port. */
function castPortOpen(host: string, timeoutMs = CONNECT_TIMEOUT_MS): Promise<boolean> {
    return new Promise((resolve) => {
        const socket = net.connect({ host, port: CAST_PORT });
        const done = (open: boolean) => {
            socket.removeAllListeners();
            socket.destroy();
            resolve(open);
        };
        socket.setTimeout(timeoutMs, () => done(false));
        socket.once("connect", () => done(true));
        socket.once("error", () => done(false));
    });
}

function getJson(url: string, secure: boolean): Promise<Record<string, unknown> | null> {
    if (!secure) {
        return fetch(url, { signal: AbortSignal.timeout(2000), redirect: "error" })
            .then((res) => (res.ok ? res.json() as Promise<Record<string, unknown>> : null))
            .catch(() => null);
    }
    // Newer Google firmware serves setup info only over HTTPS with a self-signed certificate.
    return new Promise((resolve) => {
        const req = https.get(url, { rejectUnauthorized: false, timeout: 2000 }, (res) => {
            if (res.statusCode !== 200) {
                res.resume();
                resolve(null);
                return;
            }
            let body = "";
            res.setEncoding("utf8");
            res.on("data", (chunk) => {
                body += chunk;
                if (body.length > 64_000) req.destroy();
            });
            res.on("end", () => {
                try {
                    resolve(JSON.parse(body) as Record<string, unknown>);
                } catch {
                    resolve(null);
                }
            });
        });
        req.on("timeout", () => req.destroy());
        req.on("error", () => resolve(null));
    });
}

/** The name the speaker was given in the Google Home app, when it tells. */
export async function castDeviceName(host: string): Promise<string | null> {
    for (const [url, secure] of [
        [`http://${host}:8008/setup/eureka_info?params=name`, false],
        [`https://${host}:8443/setup/eureka_info?params=name`, true],
    ] as const) {
        const body = await getJson(url, secure);
        if (body && typeof body.name === "string" && body.name.trim()) return body.name.trim().slice(0, 80);
    }
    return null;
}

const cache = new Map<string, { at: number; devices: ScannedDevice[] }>();
const running = new Map<string, Promise<ScannedDevice[]>>();

async function scanNetwork(prefix: string, quick = false): Promise<ScannedDevice[]> {
    const hosts = Array.from({ length: 254 }, (_, i) => `${prefix}.${i + 1}`);
    const open: string[] = [];
    let next = 0;
    const timeout = quick ? FALLBACK_TIMEOUT_MS : CONNECT_TIMEOUT_MS;
    await Promise.all(Array.from({ length: quick ? FALLBACK_CONCURRENCY : CONCURRENCY }, async () => {
        while (next < hosts.length) {
            const host = hosts[next++];
            if (await castPortOpen(host, timeout)) open.push(host);
        }
    }));
    open.sort((a, b) => Number(a.split(".")[3]) - Number(b.split(".")[3]));
    return Promise.all(open.map(async (host) => ({ host, name: await castDeviceName(host) })));
}

function scanCached(prefix: string, refresh: boolean, quick = false): Promise<ScannedDevice[]> | ScannedDevice[] {
    const cached = cache.get(prefix);
    if (!refresh && cached && Date.now() - cached.at < CACHE_MS) return cached.devices;
    let job = running.get(prefix);
    if (!job) {
        job = scanNetwork(prefix, quick)
            .then((devices) => {
                cache.set(prefix, { at: Date.now(), devices });
                if (devices.length > 0) rememberNetwork(prefix);
                return devices;
            })
            .catch(() => [] as ScannedDevice[])
            .finally(() => running.delete(prefix));
        running.set(prefix, job);
    }
    return job;
}

/**
 * Tries the usual home-router networks one after another (about half a second each when nothing is
 * there) and stops at the first that has speakers. Used only when nothing else found a speaker.
 */
export async function scanCommonHomeNetworks(skip: string[], refresh = false): Promise<ScannedDevice[]> {
    for (const prefix of COMMON_HOME_NETWORKS) {
        if (skip.includes(prefix)) continue;
        const devices = await scanCached(prefix, refresh, true);
        if (devices.length > 0) return devices;
    }
    return [];
}

/** Scans the given home networks (cached for a minute each); never throws. */
export async function scanHomeNetworks(prefixes: string[], refresh = false): Promise<ScannedDevice[]> {
    const results = await Promise.all(prefixes.map((prefix) => scanCached(prefix, refresh)));
    return results.flat();
}

/** For tests. */
export function clearScanCache() {
    cache.clear();
    running.clear();
    knownNetworks.length = 0;
}
