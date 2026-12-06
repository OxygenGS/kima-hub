// Prepares a freshly started, empty Kima for app tests, through its own API, the way a person would:
// first account (the administrator), a second account with no extra rights, a library scan.
//
//   node apps/testing/seed.mjs [http://127.0.0.1:3140]
//
// Refuses a server that already has accounts: this is for throwaway servers only.
// The accounts and passwords below are public test values. Never use them on a real server.

import path from "node:path";
import { fileURLToPath } from "node:url";
import { albumCount, trackCount } from "./library.mjs";

export const ACCOUNTS = {
    admin: { username: "test-admin", password: "kima-test-admin-only" },
    listener: { username: "test-listener", password: "kima-test-listener-only" },
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function call(base, method, route, { token, body } = {}) {
    const response = await fetch(`${base}${route}`, {
        method,
        headers: {
            ...(body ? { "Content-Type": "application/json" } : {}),
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
    });
    const text = await response.text();
    let json = null;
    try {
        json = JSON.parse(text);
    } catch {
        // Not every answer is JSON; the status decides.
    }
    return { status: response.status, json, text };
}

async function must(base, method, route, options, expected = [200, 201]) {
    const answer = await call(base, method, route, options);
    if (!expected.includes(answer.status)) {
        throw new Error(`${method} ${route} answered ${answer.status}: ${answer.text.slice(0, 300)}`);
    }
    return answer.json;
}

async function waitUntil(what, check, { tries = 120, pause = 2000 } = {}) {
    for (let attempt = 0; attempt < tries; attempt++) {
        const result = await check().catch(() => null);
        if (result) return result;
        await sleep(pause);
    }
    throw new Error(`Gave up waiting for ${what}`);
}

export async function seed(base, { log = console.log, patience } = {}) {
    const info = await waitUntil(
        "the server to answer",
        async () => {
            const answer = await call(base, "GET", "/api/client/info");
            return answer.status === 200 ? answer.json : null;
        },
        patience,
    );
    log(`Server: ${info.product} ${info.version}, API level ${info.apiLevel}`);

    const registered = await call(base, "POST", "/api/onboarding/register", { body: ACCOUNTS.admin });
    if (registered.status !== 200 && registered.status !== 201) {
        throw new Error(
            `This server already has accounts (or refused the first one: ${registered.status} ${registered.text.slice(0, 200)}). ` +
                "The seed only prepares an empty, throwaway server.",
        );
    }
    const admin = registered.json.token;
    await must(base, "POST", "/api/onboarding/complete", { token: admin, body: {} });
    await must(base, "POST", "/api/auth/create-user", { token: admin, body: { ...ACCOUNTS.listener, role: "user" } });
    log(`Accounts: ${ACCOUNTS.admin.username} (administrator), ${ACCOUNTS.listener.username} (no extra rights)`);

    const scan = await must(base, "POST", "/api/library/scan", { token: admin, body: {} });
    log(`Scan: ${scan.message}`);
    const library = await waitUntil(
        "the library scan to find every generated track",
        async () => {
            const tracks = await call(base, "GET", "/api/library/tracks?limit=1", { token: admin });
            const albums = await call(base, "GET", "/api/library/albums?limit=1", { token: admin });
            return tracks.json?.total === trackCount() && albums.json?.total === albumCount()
                ? { tracks: tracks.json.total, albums: albums.json.total }
                : null;
        },
        patience,
    );
    log(`Library: ${library.tracks} tracks on ${library.albums} albums`);

    // The second account sees the same library, and is not an administrator.
    const listener = await must(base, "POST", "/api/auth/login", { body: ACCOUNTS.listener });
    const bootstrap = await must(base, "GET", "/api/client/bootstrap", { token: listener.token });
    if (bootstrap.permissions.admin) throw new Error("The listener account came out as an administrator");
    const seen = await must(base, "GET", "/api/library/tracks?limit=1", { token: listener.token });
    if (seen.total !== trackCount()) throw new Error(`The listener sees ${seen.total} tracks, not ${trackCount()}`);

    return { base, info, library, accounts: ACCOUNTS };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const base = (process.argv[2] ?? "http://127.0.0.1:3140").replace(/\/$/, "");
    seed(base).then(
        () => console.log(`Ready: ${base}`),
        (error) => {
            console.error(error.message);
            process.exit(1);
        },
    );
}
