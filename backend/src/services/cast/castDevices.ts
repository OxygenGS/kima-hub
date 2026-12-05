import dns from "dns/promises";
import net from "net";
import { prisma } from "../../utils/db";
import { discoverCastDevices } from "./castDiscovery";

export interface CastDevice {
    id: string;
    name: string;
    host: string;
    port: number;
    /** "added" by an admin, or "found" on the network. */
    source: "added" | "found";
    model: string | null;
}

interface StoredDevice {
    id: string;
    name: string;
    host: string;
    port: number;
}

const MAX_ADDED_DEVICES = 32;
const DISCOVERY_CACHE_MS = 30_000;

/** Only devices on the home network: RFC 1918, link-local and carrier-grade NAT IPv4, and ULA/link-local IPv6. */
export function isPrivateAddress(address: string): boolean {
    if (net.isIPv4(address)) {
        const [a, b] = address.split(".").map(Number);
        return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) ||
            (a === 169 && b === 254) || (a === 100 && b >= 64 && b <= 127);
    }
    if (net.isIPv6(address)) {
        const lower = address.toLowerCase();
        return /^f[cd][0-9a-f]{2}:/.test(lower) || /^fe[89ab][0-9a-f]:/.test(lower);
    }
    return false;
}

/** Resolves a host the admin typed and refuses anything outside the home network. */
export async function resolvePrivateHost(host: string): Promise<string> {
    const trimmed = host.trim();
    if (!trimmed || trimmed.length > 253 || !/^[a-zA-Z0-9.:-]+$/.test(trimmed)) throw new Error("Enter an IP address or host name");
    const address = net.isIP(trimmed) ? trimmed : (await dns.lookup(trimmed)).address;
    if (!isPrivateAddress(address)) throw new Error("Only speakers on your own network can be added");
    return address;
}

async function addedDevices(): Promise<StoredDevice[]> {
    return prisma.castDevice.findMany({
        orderBy: { createdAt: "asc" },
        select: { id: true, name: true, host: true, port: true },
    });
}

/** Asks the device its own name (Cast devices answer on port 8008); null when it does not. */
export async function probeDeviceName(host: string): Promise<string | null> {
    try {
        const url = `http://${net.isIPv6(host) ? `[${host}]` : host}:8008/setup/eureka_info?params=name`;
        const res = await fetch(url, { signal: AbortSignal.timeout(2500), redirect: "error" });
        if (!res.ok) return null;
        const body = (await res.json()) as { name?: unknown };
        return typeof body.name === "string" && body.name.trim() ? body.name.trim().slice(0, 80) : null;
    } catch {
        return null;
    }
}

let discoveryCache: { at: number; devices: CastDevice[] } | null = null;
let discovering: Promise<CastDevice[]> | null = null;

async function found(refresh: boolean): Promise<CastDevice[]> {
    if (!refresh && discoveryCache && Date.now() - discoveryCache.at < DISCOVERY_CACHE_MS) return discoveryCache.devices;
    if (!discovering) {
        discovering = discoverCastDevices().then((list) => {
            const devices = list
                .filter((d) => isPrivateAddress(d.host))
                .map((d) => ({ id: `mdns:${d.id}`, name: d.name, host: d.host, port: d.port, source: "found" as const, model: d.model }));
            discoveryCache = { at: Date.now(), devices };
            return devices;
        }).finally(() => {
            discovering = null;
        });
    }
    return discovering;
}

/** Every device Kima can cast to: added ones first, then ones found on the network that were not added. */
export async function listCastDevices(refresh = false): Promise<CastDevice[]> {
    const [added, discovered] = await Promise.all([addedDevices(), found(refresh)]);
    const addedHosts = new Set(added.map((d) => d.host));
    return [
        ...added.map((d) => ({ ...d, source: "added" as const, model: null })),
        ...discovered.filter((d) => !addedHosts.has(d.host)),
    ];
}

export async function findCastDevice(id: string): Promise<CastDevice | null> {
    const added = (await addedDevices()).find((d) => d.id === id);
    if (added) return { ...added, source: "added", model: null };
    return (discoveryCache?.devices ?? []).find((d) => d.id === id) ?? (await found(true)).find((d) => d.id === id) ?? null;
}

export async function addCastDevice(host: string, name?: string): Promise<CastDevice> {
    const address = await resolvePrivateHost(host);
    const existing = await prisma.castDevice.findUnique({ where: { host: address } });
    if (existing) return { id: existing.id, name: existing.name, host: existing.host, port: existing.port, source: "added", model: null };
    if ((await prisma.castDevice.count()) >= MAX_ADDED_DEVICES) throw new Error("Too many speakers added");
    const label = name?.trim().slice(0, 80) || (await probeDeviceName(address)) || address;
    const device = await prisma.castDevice.create({ data: { name: label, host: address, port: 8009 } });
    return { id: device.id, name: device.name, host: device.host, port: device.port, source: "added", model: null };
}

export async function removeCastDevice(id: string): Promise<boolean> {
    const { count } = await prisma.castDevice.deleteMany({ where: { id } });
    return count > 0;
}
