import { describe, expect, it } from "vitest";
import { judge, readClientInfo, readHealthVersion } from "../src/shared/compat";
import { find, type Answer, type ShownCertificate, type Wire } from "../src/shared/probe";

const info = { product: "kima-hub", version: "1.44.0", apiLevel: 2, minClientApiLevel: 1, instanceName: "Home" };
const certificate: ShownCertificate = { sha256: "ab".repeat(32), names: ["nas.local"], validUntil: 0 };

class TrustError extends Error {}

function wire(routes: Record<string, Answer | Error | ((url: string) => Answer)>, asked: string[] = []): Wire {
    return {
        async get(url) {
            asked.push(url);
            const route = routes[url];
            if (!route) throw new Error("connection refused");
            if (route instanceof Error) throw route;
            return typeof route === "function" ? route(url) : route;
        },
        aboutTrust: (error) => error instanceof TrustError,
        certificateOf: () => certificate,
    };
}
const ok = (url: string, json: unknown, status = 200): Answer => ({ status, json, finalUrl: url });
const never = () => false;

describe("judging who answered", () => {
    it("reads a client info answer and nothing that only looks like one", () => {
        expect(readClientInfo(info)).toEqual(info);
        expect(readClientInfo({ ...info, apiLevel: "2", instanceName: 5 })).toMatchObject({ apiLevel: 0, instanceName: "" });
        expect(readClientInfo({ version: "1" })).toBeNull();
        expect(readClientInfo([info])).toBeNull();
        expect(readClientInfo("kima-hub")).toBeNull();
        expect(readHealthVersion({ status: "ok", version: "1.40.0" })).toBe("1.40.0");
        expect(readHealthVersion({ version: "1.40.0" })).toBeNull();
    });

    it("tells a Kima that works from one too old, an app too old and something else", () => {
        expect(judge(info)).toEqual({ kind: "works" });
        expect(judge(null)).toEqual({ kind: "not-kima" });
        expect(judge(null, "1.40.0")).toEqual({ kind: "server-too-old", serverVersion: "1.40.0" });
        expect(judge({ ...info, product: "other" })).toEqual({ kind: "not-kima" });
        expect(judge({ ...info, apiLevel: 1 })).toEqual({ kind: "server-too-old", serverVersion: "1.44.0" });
        expect(judge({ ...info, minClientApiLevel: 3 })).toEqual({ kind: "app-too-old" });
    });
});

describe("looking for a server", () => {
    const https = "https://nas.local/";
    const http = "http://nas.local/";

    it("stops at the first Kima Hub", async () => {
        const asked: string[] = [];
        const result = await find([https, http], wire({ "https://nas.local/api/client/info": ok("https://nas.local/api/client/info", info) }, asked), never);
        expect(result).toEqual({ kind: "found", address: https, info });
        expect(asked).toEqual(["https://nas.local/api/client/info"]);
    });

    it("falls back to http when https does not answer", async () => {
        const result = await find([https, http], wire({ "http://nas.local/api/client/info": ok("http://nas.local/api/client/info", info) }), never);
        expect(result).toMatchObject({ kind: "found", address: http });
    });

    it("never tries http behind an https certificate that is not trusted", async () => {
        const asked: string[] = [];
        const routes = { "https://nas.local/api/client/info": new TrustError("net::ERR_CERT_AUTHORITY_INVALID"), "http://nas.local/api/client/info": ok("http://nas.local/api/client/info", info) };
        expect(await find([https, http], wire(routes, asked), never)).toEqual({ kind: "untrusted", address: https, certificate, changed: false });
        expect(asked).toEqual(["https://nas.local/api/client/info"]);
        expect(await find([https], wire(routes), () => true)).toMatchObject({ kind: "untrusted", changed: true });
    });

    it("keeps a server under the address a redirect ended on", async () => {
        const result = await find([http], wire({ "http://nas.local/api/client/info": ok("https://music.example.org/kima/api/client/info", info) }), never);
        expect(result).toMatchObject({ kind: "found", address: "https://music.example.org/kima/" });
    });

    it("recognizes a Kima from before the client contract by its health answer", async () => {
        const routes = {
            "http://nas.local/api/client/info": ok("http://nas.local/api/client/info", { error: "Not found" }, 404),
            "http://nas.local/api/health": ok("http://nas.local/api/health", { status: "ok", version: "1.40.2" }),
        };
        expect(await find([http], wire(routes), never)).toEqual({ kind: "incompatible", address: http, why: { kind: "server-too-old", serverVersion: "1.40.2" } });
    });

    it("gives the most telling answer when nothing is found", async () => {
        const page = { "http://nas.local/api/client/info": ok("http://nas.local/api/client/info", null) };
        expect(await find([https, http], wire(page), never)).toEqual({ kind: "incompatible", address: http, why: { kind: "not-kima" } });
        expect(await find([https, http], wire({}), never)).toEqual({ kind: "unreachable", address: https });
        const tooNew = { "https://nas.local/api/client/info": ok("https://nas.local/api/client/info", { ...info, minClientApiLevel: 9 }) };
        expect(await find([https, http], wire(tooNew), never)).toEqual({ kind: "incompatible", address: https, why: { kind: "app-too-old" } });
    });
});
