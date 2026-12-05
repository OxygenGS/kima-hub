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
const CONCURRENCY = 64;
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

/** True when something accepts a TCP connection on the Cast port. */
function castPortOpen(host: string): Promise<boolean> {
    return new Promise((resolve) => {
        const socket = net.connect({ host, port: CAST_PORT });
        const done = (open: boolean) => {
            socket.removeAllListeners();
            socket.destroy();
            resolve(open);
        };
        socket.setTimeout(CONNECT_TIMEOUT_MS, () => done(false));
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

async function scanNetwork(prefix: string): Promise<ScannedDevice[]> {
    const hosts = Array.from({ length: 254 }, (_, i) => `${prefix}.${i + 1}`);
    const open: string[] = [];
    let next = 0;
    await Promise.all(Array.from({ length: CONCURRENCY }, async () => {
        while (next < hosts.length) {
            const host = hosts[next++];
            if (await castPortOpen(host)) open.push(host);
        }
    }));
    open.sort((a, b) => Number(a.split(".")[3]) - Number(b.split(".")[3]));
    return Promise.all(open.map(async (host) => ({ host, name: await castDeviceName(host) })));
}

/** Scans the given home networks (cached for a minute each); never throws. */
export async function scanHomeNetworks(prefixes: string[], refresh = false): Promise<ScannedDevice[]> {
    const results = await Promise.all(prefixes.map((prefix) => {
        const cached = cache.get(prefix);
        if (!refresh && cached && Date.now() - cached.at < CACHE_MS) return cached.devices;
        let job = running.get(prefix);
        if (!job) {
            job = scanNetwork(prefix)
                .then((devices) => {
                    cache.set(prefix, { at: Date.now(), devices });
                    return devices;
                })
                .catch(() => [] as ScannedDevice[])
                .finally(() => running.delete(prefix));
            running.set(prefix, job);
        }
        return job;
    }));
    return results.flat();
}

/** For tests. */
export function clearScanCache() {
    cache.clear();
    running.clear();
}
