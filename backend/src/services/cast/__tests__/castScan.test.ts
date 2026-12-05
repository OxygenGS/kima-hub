import net from "net";
import { homeNetworksFromHints } from "../castScan";

describe("homeNetworksFromHints", () => {
    it("takes the /24 of private home addresses, deduplicated, IPv4-mapped included", () => {
        expect(homeNetworksFromHints(["192.168.1.23", "::ffff:192.168.1.40", "10.0.5.9", undefined, null])).toEqual(["192.168.1", "10.0.5"]);
    });

    it("never scans public, loopback or Docker bridge networks", () => {
        expect(homeNetworksFromHints(["8.8.8.8", "127.0.0.1", "172.17.0.1", "172.20.3.4", "fe80::1", "music.example"])).toEqual([]);
    });

    it("scans at most three networks per request", () => {
        expect(homeNetworksFromHints(["10.0.1.1", "10.0.2.1", "10.0.3.1", "10.0.4.1"])).toHaveLength(3);
    });
});

describe("scanHomeNetworks", () => {
    it("reports only addresses where the Cast port answers, with their names", async () => {
        jest.resetModules();
        const open = new Set(["192.168.7.20", "192.168.7.31"]);
        jest.doMock("net", () => {
            const real = jest.requireActual("net");
            const { EventEmitter } = jest.requireActual("events");
            return {
                ...real,
                connect: ({ host }: { host: string }) => {
                    const socket = Object.assign(new EventEmitter(), {
                        setTimeout: () => socket, destroy: () => {}, removeAllListeners: () => socket,
                    });
                    setImmediate(() => socket.emit(open.has(host) ? "connect" : "error", new Error("closed")));
                    return socket;
                },
            };
        });
        const realFetch = global.fetch;
        global.fetch = (async (url: string) => ({
            ok: true,
            json: async () => ({ name: String(url).includes("192.168.7.20") ? "Living room soundbar" : "" }),
        })) as unknown as typeof fetch;
        try {
            const { scanHomeNetworks } = await import("../castScan");
            const found = await scanHomeNetworks(["192.168.7"]);
            expect(found[0]).toEqual({ host: "192.168.7.20", name: "Living room soundbar" });
            expect(found.map((d) => d.host)).toEqual(["192.168.7.20", "192.168.7.31"]);
        } finally {
            global.fetch = realFetch;
            jest.dontMock("net");
        }
    }, 20_000);
});

describe("scanCommonHomeNetworks", () => {
    it("tries the usual router networks, stops at the first with speakers and remembers it", async () => {
        jest.resetModules();
        const tried = new Set<string>();
        jest.doMock("net", () => {
            const real = jest.requireActual("net");
            const { EventEmitter } = jest.requireActual("events");
            return {
                ...real,
                connect: ({ host }: { host: string }) => {
                    tried.add(host.split(".").slice(0, 3).join("."));
                    const socket = Object.assign(new EventEmitter(), {
                        setTimeout: () => socket, destroy: () => {}, removeAllListeners: () => socket,
                    });
                    setImmediate(() => socket.emit(host === "192.168.178.44" ? "connect" : "error", new Error("closed")));
                    return socket;
                },
            };
        });
        const realFetch = global.fetch;
        global.fetch = (async () => ({ ok: true, json: async () => ({ name: "Soundbar" }) })) as unknown as typeof fetch;
        try {
            const scan = await import("../castScan");
            const found = await scan.scanCommonHomeNetworks(["192.168.0"]);
            expect(found).toEqual([{ host: "192.168.178.44", name: "Soundbar" }]);
            expect(tried.has("192.168.0")).toBe(false);
            expect(tried.has("10.0.0")).toBe(false);
            expect(scan.rememberedNetworks()).toEqual(["192.168.178"]);
        } finally {
            global.fetch = realFetch;
            jest.dontMock("net");
        }
    }, 20_000);
});

void net;
