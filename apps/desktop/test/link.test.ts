import { describe, expect, it } from "vitest";
import {
    clientIdentity,
    isSignOut,
    keyState,
    link,
    newPairingNumber,
    readCode,
    readDeviceName,
    removeKey,
    signs,
    TOKEN_SHAPE,
    VERIFY_WAIT_MILLIS,
    type LinkRequest,
    type LinkWire,
} from "../src/shared/link";

const server = "https://music.example.org/";
const key = "ab12".repeat(16);

/** A server that gives the prepared answers in order, and remembers what it was asked. */
function wireWith(...answers: ({ status: number; json?: unknown } | Error)[]): LinkWire & { asked: LinkRequest[] } {
    const asked: LinkRequest[] = [];
    return {
        asked,
        async send(request) {
            asked.push(request);
            const answer = answers.shift();
            if (!answer) throw new Error("Asked more often than expected");
            if (answer instanceof Error) throw answer;
            return { status: answer.status, json: answer.json ?? null };
        },
    };
}

describe("which requests carry the key", () => {
    it("signs requests to the API of the linked server", () => {
        expect(signs("https://music.example.org/api/auth/me", server)).toBe(true);
        expect(signs("https://music.example.org/api/library/tracks/1/stream?x=1", server)).toBe(true);
    });

    it("never sends the key anywhere else", () => {
        for (const target of [
            "https://example.com/api/auth/me",
            "http://music.example.org/api/auth/me", // the same name without encryption is another place
            "https://music.example.org:8443/api/auth/me",
            "https://music.example.org.evil.test/api/auth/me",
            "https://evil.test/https://music.example.org/api/auth/me",
            "https://user:pw@music.example.org/api/auth/me",
            "wss://music.example.org/api/events",
            "file:///api/auth/me",
            "not a url",
            "",
        ]) {
            expect(signs(target, server), target).toBe(false);
        }
    });

    it("leaves pages, scripts and pictures without it: they need no sign-in", () => {
        for (const target of ["https://music.example.org/", "https://music.example.org/album/1", "https://music.example.org/_next/static/app.js",
            "https://music.example.org/assets/icons/icon-512.webp", "https://music.example.org/apix/1", "https://music.example.org/api",
            "https://music.example.org/x/../rest/ping"]) {
            expect(signs(target, server), target).toBe(false);
        }
    });

    it("keeps to the server's own path behind a reverse proxy", () => {
        const behind = "http://192.168.1.20:3030/kima/";
        expect(signs("http://192.168.1.20:3030/kima/api/auth/me", behind)).toBe(true);
        expect(signs("http://192.168.1.20:3030/api/auth/me", behind)).toBe(false);
        expect(signs("http://192.168.1.20:3030/kima/../api/auth/me", behind)).toBe(false);
        expect(signs("http://192.168.1.20:3030/other/api/auth/me", behind)).toBe(false);
    });

    it("recognises the web app's own sign-out, and nothing that only looks like it", () => {
        expect(isSignOut("POST", "https://music.example.org/api/auth/logout", server)).toBe(true);
        expect(isSignOut("post", "http://192.168.1.20:3030/kima/api/auth/logout", "http://192.168.1.20:3030/kima/")).toBe(true);
        expect(isSignOut("GET", "https://music.example.org/api/auth/logout", server)).toBe(false);
        expect(isSignOut("POST", "https://music.example.org/api/auth/logout/all", server)).toBe(false);
        expect(isSignOut("POST", "https://example.com/api/auth/logout", server)).toBe(false);
    });

    it("says what it is in the form the server reads", () => {
        expect(clientIdentity("0.2.0-beta.1")).toBe("desktop; 0.2.0-beta.1; 2");
        expect(clientIdentity("1.0.0 (odd; build)")).toBe("desktop; 1.0.0oddbuild; 2");
        expect(clientIdentity("")).toBe("desktop; 0; 2");
    });
});

describe("what the person types on the link screen", () => {
    it("reads a code however it was typed, and refuses what cannot be one", () => {
        expect(readCode("abc234")).toBe("ABC234");
        expect(readCode(" abc-234 ")).toBe("ABC234");
        for (const typed of ["", "abc23", "abc2345", "abc 23!", "äbc234", null, 123456]) expect(readCode(typed), String(typed)).toBeNull();
    });

    it("cuts a device name to what the server keeps, and never sends an empty one", () => {
        expect(readDeviceName("  Study\tPC ", "host")).toBe("Study PC");
        expect(readDeviceName("x".repeat(300), "host")).toHaveLength(100);
        expect(readDeviceName("   ", "work-laptop")).toBe("work-laptop");
        expect(readDeviceName(undefined, "")).toBe("Kima Hub desktop");
    });

    it("makes a pairing number of four digits, also from a small draw", () => {
        expect(newPairingNumber(() => 7)).toBe("0007");
        expect(newPairingNumber((below) => below - 1)).toBe("9999");
    });
});

describe("linking this computer", () => {
    const linked = { success: true, apiKey: key, apiKeyId: "key-1", userId: "user-1", username: "listener" };

    it("sends the code, the name and the pairing number, and keeps the key the server gives", async () => {
        const wire = wireWith({ status: 200, json: linked });
        const outcome = await link(server, "ABC234", "Study PC", "4821", wire);

        expect(outcome).toEqual({ kind: "linked", key: { key, keyId: "key-1", username: "listener", deviceName: "Study PC" } });
        expect(wire.asked).toHaveLength(1);
        expect(wire.asked[0]).toMatchObject({
            method: "POST",
            url: "https://music.example.org/api/device-link/verify",
            body: { code: "ABC234", deviceName: "Study PC", pairingNumber: "4821" },
            waitMillis: VERIFY_WAIT_MILLIS,
        });
        expect(wire.asked[0]).not.toHaveProperty("key");
    });

    it("asks under the server's own path behind a reverse proxy", async () => {
        const wire = wireWith({ status: 200, json: linked });
        await link("http://192.168.1.20:3030/kima/", "ABC234", "PC", "0001", wire);
        expect(wire.asked[0]!.url).toBe("http://192.168.1.20:3030/kima/api/device-link/verify");
    });

    it("keeps waiting while the server says nobody answered yet, until the code's five minutes are over", async () => {
        let clock = 0;
        const now = () => (clock += 50_000);
        const patient = wireWith({ status: 408 }, { status: 408 }, { status: 200, json: linked });
        expect((await link(server, "ABC234", "PC", "0001", patient, { now })).kind).toBe("linked");
        expect(patient.asked).toHaveLength(3);

        clock = 0;
        const silent = wireWith(...Array.from({ length: 5 }, () => ({ status: 408 })));
        expect(await link(server, "ABC234", "PC", "0001", silent, { now, patienceMillis: 200_000 })).toEqual({ kind: "no-answer" });
        expect(silent.asked).toHaveLength(4);
    });

    it("tells apart why a link did not happen", async () => {
        const after = async (status: number) => (await link(server, "ABC234", "PC", "0001", wireWith({ status }))).kind;
        expect(await after(404)).toBe("wrong-code");
        expect(await after(403)).toBe("denied");
        expect(await after(409)).toBe("busy");
        expect(await after(400)).toBe("code-spent");
        expect(await after(500)).toBe("unexpected");
        expect((await link(server, "ABC234", "PC", "0001", wireWith(new Error("net::ERR_CONNECTION_REFUSED")))).kind).toBe("unreachable");
    });

    it("takes nothing for a key that is not one", async () => {
        for (const json of [null, "key", [], {}, { apiKey: 12 }, { apiKey: "short" }, { apiKey: `${key}\nX-Other: 1` }, { apiKey: "k y".repeat(20) }]) {
            expect(await link(server, "ABC234", "PC", "0001", wireWith({ status: 200, json })), JSON.stringify(json)).toEqual({ kind: "unexpected" });
        }
    });

    it("stops when the person cancels, before asking and while waiting", async () => {
        const stopped = new AbortController();
        stopped.abort();
        const never = wireWith();
        expect(await link(server, "ABC234", "PC", "0001", never, { signal: stopped.signal })).toEqual({ kind: "cancelled" });
        expect(never.asked).toHaveLength(0);

        const waiting = new AbortController();
        const wire: LinkWire = {
            send: () =>
                new Promise((_resolve, reject) => {
                    waiting.signal.addEventListener("abort", () => reject(new Error("aborted")));
                    queueMicrotask(() => waiting.abort());
                }),
        };
        expect(await link(server, "ABC234", "PC", "0001", wire, { signal: waiting.signal })).toEqual({ kind: "cancelled" });
    });
});

describe("a key that may have been removed", () => {
    it("is revoked only when the server itself says no to it", async () => {
        const asked = wireWith({ status: 401 });
        expect(await keyState(server, key, asked)).toBe("revoked");
        expect(asked.asked[0]).toMatchObject({ method: "GET", url: "https://music.example.org/api/api-keys/current", key });

        expect(await keyState(server, key, wireWith({ status: 200, json: { id: "key-1" } }))).toBe("valid");
        // A server that is down, restarting or answering for something else says nothing about the key.
        for (const status of [403, 404, 429, 500, 502, 503]) expect(await keyState(server, key, wireWith({ status })), String(status)).toBe("unknown");
        expect(await keyState(server, key, wireWith(new Error("net::ERR_INTERNET_DISCONNECTED")))).toBe("unknown");
    });

    it("is removed from the account on sign-out, and tried again when the server could not be asked", async () => {
        const asked = wireWith({ status: 200, json: { success: true } });
        expect(await removeKey(server, key, asked)).toBe("gone");
        expect(asked.asked[0]).toMatchObject({ method: "DELETE", url: "https://music.example.org/api/api-keys/current", key });

        // Gone already is gone too.
        expect(await removeKey(server, key, wireWith({ status: 401 }))).toBe("gone");
        expect(await removeKey(server, key, wireWith({ status: 404 }))).toBe("gone");
        expect(await removeKey(server, key, wireWith({ status: 503 }))).toBe("later");
        expect(await removeKey(server, key, wireWith(new Error("net::ERR_NAME_NOT_RESOLVED")))).toBe("later");
    });
});

describe("tokens an earlier sign-in in the window left behind", () => {
    const token = new RegExp(TOKEN_SHAPE);
    const part = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
    const jwt = `${part({ alg: "HS256", typ: "JWT" })}.${part({ userId: "user-1", tokenVersion: 3, exp: 1_900_000_000 })}.${"s1G_n-".repeat(8)}`;

    it("are recognised by their shape", () => {
        expect(token.test(jwt)).toBe(true);
    });

    it("and nothing else the page keeps is", () => {
        for (const kept of ["", "true", "0.8", "dark", '{"volume":0.8}', JSON.stringify({ token: jwt }), `Bearer ${jwt}`, `${jwt} `, "a.b.c", "eyJhbGciOiJIUzI1NiJ9.only-two",
            "cmb1x2y3z0000abcd1234efgh", "https://music.example.org/album/1"]) {
            expect(token.test(kept), kept).toBe(false);
        }
    });
});
