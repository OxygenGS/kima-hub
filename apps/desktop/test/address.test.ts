import { describe, expect, it } from "vitest";
import { display, exposure, isHomeNetwork, readAddress } from "../src/shared/address";

describe("reading a typed address", () => {
    it("tries https first and then http when no scheme was typed", () => {
        expect(readAddress(" music.example.org ")).toEqual({ ok: true, candidates: ["https://music.example.org/", "http://music.example.org/"] });
        expect(readAddress("192.168.1.20:3030")).toEqual({ ok: true, candidates: ["https://192.168.1.20:3030/", "http://192.168.1.20:3030/"] });
    });

    it("keeps a typed scheme, a port and a path prefix, and drops query and fragment", () => {
        expect(readAddress("http://nas.local:3030/kima?x=1#y")).toEqual({ ok: true, candidates: ["http://nas.local:3030/kima/"] });
        expect(readAddress("HTTPS://Music.Example.org//")).toEqual({ ok: true, candidates: ["https://music.example.org/"] });
    });

    it("says what is wrong with an address it cannot use", () => {
        expect(readAddress("   ")).toEqual({ ok: false, problem: "empty" });
        expect(readAddress("my server")).toEqual({ ok: false, problem: "invalid" });
        expect(readAddress("ftp://example.org")).toEqual({ ok: false, problem: "scheme" });
        expect(readAddress("file:///etc/passwd")).toEqual({ ok: false, problem: "scheme" });
        expect(readAddress("https://me:secret@example.org")).toEqual({ ok: false, problem: "credentials" });
        expect(readAddress("me:secret@example.org")).toEqual({ ok: false, problem: "credentials" });
        expect(readAddress("https://")).toEqual({ ok: false, problem: "invalid" });
    });

    it("shows an address without its trailing slash", () => {
        expect(display("http://nas.local:3030/kima/")).toBe("http://nas.local:3030/kima");
    });
});

describe("how much care an address asks for", () => {
    it("knows the networks that can only be near", () => {
        for (const host of ["10.0.0.5", "172.16.0.1", "172.31.255.255", "192.168.1.20", "127.0.0.1", "169.254.1.1", "100.64.0.1", "100.127.255.255",
            "localhost", "nas", "nas.local", "kima.lan", "box.home.arpa", "srv.internal", "[::1]", "[fd12:3456::1]", "[fe80::1]"]) {
            expect(isHomeNetwork(host), host).toBe(true);
        }
        for (const host of ["8.8.8.8", "172.32.0.1", "100.128.0.1", "192.169.1.1", "music.example.org", "local.example.org", "[2001:db8::1]", "1.2.3"]) {
            expect(isHomeNetwork(host), host).toBe(false);
        }
    });

    it("tells encrypted, plain at home and plain over the internet apart", () => {
        expect(exposure("https://music.example.org/")).toBe("encrypted");
        expect(exposure("http://192.168.1.20:3030/")).toBe("plain-home");
        expect(exposure("http://music.example.org/")).toBe("plain-internet");
    });
});
