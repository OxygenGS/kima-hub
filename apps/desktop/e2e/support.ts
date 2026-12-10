import { execFileSync } from "node:child_process";
import { randomBytes, X509Certificate } from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import https from "node:https";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { _electron, type ElectronApplication, type Page } from "@playwright/test";

/** The throwaway Kima of apps/testing. Never a real server. */
export const KIMA = (process.env.KIMA_URL ?? "http://127.0.0.1:3140").replace(/\/+$/, "");
export const LISTENER = { username: "test-listener", password: "kima-test-listener-only" };

const ROOT = path.resolve(__dirname, "..");

export function emptyProfile(): string {
    return fs.mkdtempSync(path.join(os.tmpdir(), "kimahub-desktop-"));
}

export function savedSettings(profile: string): { servers: { address: string; name: string; pin?: string }[]; current: string | null } {
    return JSON.parse(fs.readFileSync(path.join(profile, "settings.json"), "utf8"));
}

/** The file the sealed keys of linked servers are in, as text. Null when there is none. */
export function savedKeys(profile: string): string | null {
    const file = path.join(profile, "keys.json");
    return fs.existsSync(file) ? fs.readFileSync(file, "utf8") : null;
}

export function seedSettings(profile: string, settings: unknown): void {
    fs.writeFileSync(path.join(profile, "settings.json"), JSON.stringify(settings));
}

const told = new WeakMap<ElectronApplication, string[]>();

export async function launch(profile: string, language = "en-US"): Promise<ElectronApplication> {
    // KIMAHUB_EXECUTABLE runs the tests against a packaged build instead of the sources.
    const packaged = process.env.KIMAHUB_EXECUTABLE;
    const app = await _electron.launch({
        cwd: ROOT,
        ...(packaged ? { executablePath: packaged } : {}),
        args: [...(packaged ? [] : [ROOT]), "--no-sandbox", `--user-data-dir=${profile}`, `--lang=${language}`],
        env: { ...process.env, LANGUAGE: language.replace("-", "_") },
    });
    // What the application said and whether it still runs, for the message of a test that finds no window.
    const said: string[] = [];
    app.process().stderr?.on("data", (chunk) => said.push(String(chunk)));
    app.process().on("exit", (code, signal) => said.push(`[exited: code ${code}, signal ${signal}]`));
    told.set(app, said);
    // Links that leave the server go to the system's browser; here they are written down instead.
    await app.evaluate(({ shell }) => {
        const opened: string[] = [];
        (globalThis as unknown as { opened: string[] }).opened = opened;
        shell.openExternal = async (url: string) => {
            opened.push(url);
        };
    });
    return app;
}

export const openedOutside = (app: ElectronApplication) => app.evaluate(() => (globalThis as unknown as { opened: string[] }).opened);

/** The window showing a page whose address starts with `start`, waiting for it if need be. */
export async function windowAt(app: ElectronApplication, start: string): Promise<Page> {
    const deadline = Date.now() + 60_000;
    while (Date.now() < deadline) {
        for (const page of app.windows()) if (page.url().startsWith(start)) return page;
        await new Promise((resolve) => setTimeout(resolve, 250));
    }
    const open = app.windows().map((page) => page.url()).join(", ") || "none";
    throw new Error(`No window at ${start}; open: ${open}; the application said: ${(told.get(app) ?? []).join("").slice(-1500) || "nothing"}`);
}

/** The window showing the shell's own page with this file name. */
async function localWindow(app: ElectronApplication, file: string): Promise<Page> {
    const deadline = Date.now() + 60_000;
    while (Date.now() < deadline) {
        for (const page of app.windows()) if (page.url().startsWith("file://") && page.url().endsWith(`/${file}`)) return page;
        await new Promise((resolve) => setTimeout(resolve, 250));
    }
    throw new Error(`No window shows ${file}; open: ${app.windows().map((page) => page.url()).join(", ") || "none"}; the application said: ${(told.get(app) ?? []).join("").slice(-1500) || "nothing"}`);
}

export const chooser = (app: ElectronApplication) => localWindow(app, "chooser.html");
export const miniPlayer = (app: ElectronApplication) => localWindow(app, "mini.html");

export async function signIn(page: Page): Promise<void> {
    await page.waitForURL((url) => url.pathname.startsWith("/login"), { timeout: 120_000 });
    await page.fill('input[autocomplete="username"], input[name="username"], input[type="text"]', LISTENER.username);
    await page.fill('input[type="password"]', LISTENER.password);
    await page.keyboard.press("Enter");
    await page.waitForURL((url) => !url.pathname.startsWith("/login"), { timeout: 120_000 });
}

export async function firstAlbum(): Promise<string> {
    const login = await fetch(`${KIMA}/api/auth/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(LISTENER) });
    const { token } = (await login.json()) as { token: string };
    const albums = await fetch(`${KIMA}/api/library/albums?limit=1`, { headers: { Authorization: `Bearer ${token}` } });
    return ((await albums.json()) as { albums: { id: string }[] }).albums[0]!.id;
}

/** A one-pixel picture: the stand-in's album cover. */
const COVER = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");

/** The stand-in's one page: a player that tells the system what it plays, as Kima's does, and plays nothing. */
const PAGE = `<!doctype html><title>Stand-in Kima</title><h1 id=home>Stand-in</h1>
<script>
    let track = 1;
    const session = navigator.mediaSession;
    const show = () => {
        session.metadata = new MediaMetadata({ title: "Track " + track, artist: "Stand-in Band", album: "Stand-in",
            artwork: [{ src: location.origin + "/api/library/cover-art/1", sizes: "512x512", type: "image/png" }] });
    };
    session.setActionHandler("play", () => { session.playbackState = "playing"; });
    session.setActionHandler("pause", () => { session.playbackState = "paused"; });
    session.setActionHandler("nexttrack", () => { track += 1; show(); });
    session.setActionHandler("previoustrack", () => { track -= 1; show(); });
    window.startPlaying = () => { show(); session.playbackState = "playing"; };
    window.ask = (path, method = "GET") => fetch(path, { method }).then((answer) => answer.status);
</script>`;

export interface Asked {
    method: string;
    path: string;
    /** The headers a linked shell adds. */
    key: string | null;
    client: string | null;
}

export interface StandIn {
    url: string;
    close: () => Promise<void>;
    /** Every request the stand-in received, in order. */
    asked: Asked[];
    /** The keys the stand-in gave out and still accepts. */
    keys: Set<string>;
    /** The link request that waits for the person's answer: what the shell sent. */
    waiting: () => Promise<{ code: string; deviceName: string; pairingNumber: string }>;
    /** Answers the waiting link request as the person would on the link page. Returns the key given out. */
    approve: () => string;
    deny: () => void;
}

/** The only code the stand-in knows. */
export const LINK_CODE = "ABC234";

/**
 * Something that answers as a Kima Hub does to the few questions the shell itself asks (who are you,
 * link this device, is this key still good, remove this key), and serves one page. For the tests that
 * are about the shell alone, so they run where no Kima can: on Windows and macOS runners.
 */
export async function standIn(): Promise<StandIn> {
    const asked: Asked[] = [];
    const keys = new Set<string>();
    let held: { body: { code: string; deviceName: string; pairingNumber: string }; answer: (status: number, body: unknown) => void } | null = null;
    const server = http.createServer((request, response) => {
        const path = (request.url ?? "/").split("?")[0]!;
        const header = (name: string) => (typeof request.headers[name] === "string" ? (request.headers[name] as string) : null);
        const key = header("x-api-key");
        asked.push({ method: request.method ?? "GET", path, key, client: header("x-kima-client") });
        const json = (status: number, body: unknown) => {
            response.writeHead(status, { "Content-Type": "application/json" });
            response.end(JSON.stringify(body));
        };
        const signedIn = key !== null && keys.has(key);
        if (path === "/api/client/info") {
            json(200, { product: "kima-hub", version: "1.46.0", apiLevel: 2, minClientApiLevel: 1, instanceName: "Stand-in" });
        } else if (path === "/api/device-link/verify" && request.method === "POST") {
            const parts: Buffer[] = [];
            request.on("data", (part: Buffer) => parts.push(part));
            request.on("end", () => {
                const body = JSON.parse(Buffer.concat(parts).toString("utf8"));
                if (body.code !== LINK_CODE) return json(404, { error: "Invalid code" });
                held = { body, answer: json };
            });
        } else if (path === "/api/api-keys/current" && request.method === "DELETE") {
            if (signedIn) keys.delete(key);
            json(signedIn ? 200 : 401, signedIn ? { success: true } : { error: "Not authenticated" });
        } else if (path === "/api/api-keys/current" || path === "/api/auth/me") {
            json(signedIn ? 200 : 401, signedIn ? { id: "stand-in-key", username: "stand-in-listener" } : { error: "Not authenticated" });
        } else if (path === "/api/auth/logout") {
            json(200, { message: "Logged out" });
        } else if (path === "/api/library/cover-art/1") {
            response.writeHead(200, { "Content-Type": "image/png" });
            response.end(COVER);
        } else if (path.startsWith("/api/")) {
            json(404, { error: "Not found" });
        } else {
            response.setHeader("Content-Type", "text/html");
            response.end(PAGE);
        }
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const take = () => {
        if (!held) throw new Error("No link request is waiting");
        const { answer } = held;
        held = null;
        return answer;
    };
    return {
        url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
        asked,
        keys,
        waiting: async () => {
            const deadline = Date.now() + 30_000;
            while (!held && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 100));
            if (!held) throw new Error("The shell did not ask to be linked");
            return held.body;
        },
        approve: () => {
            const key = randomBytes(32).toString("hex");
            keys.add(key);
            take()(200, { success: true, apiKey: key, apiKeyId: "stand-in-key", userId: "stand-in-user", username: "stand-in-listener" });
            return key;
        },
        deny: () => take()(403, { error: "The owner of this code denied the link" }),
        close: () =>
            new Promise((resolve) => {
                server.closeAllConnections();
                server.close(() => resolve());
            }),
    };
}

/** A web server that is not Kima and counts what it is asked. */
export async function stranger(): Promise<{ url: string; hits: () => number; close: () => Promise<void> }> {
    let hits = 0;
    const server = http.createServer((_request, response) => {
        hits += 1;
        response.setHeader("Content-Type", "text/html");
        response.end("<!doctype html><title>Stranger</title><p id=stranger>Not Kima</p>");
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    return {
        url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
        hits: () => hits,
        close: () => new Promise((resolve) => server.close(() => resolve())),
    };
}

/** Kima behind https with a certificate nobody issued: what a self-hoster with a home-made certificate has. */
export async function selfSigned(port = 0): Promise<{ url: string; port: number; sha256: string; close: () => Promise<void> }> {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), "kimahub-cert-"));
    const key = path.join(folder, "key.pem");
    const cert = path.join(folder, "cert.pem");
    execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", key, "-out", cert, "-days", "2",
        "-subj", "/CN=kima-desktop-test", "-addext", "subjectAltName=IP:127.0.0.1"], { stdio: "ignore" });
    const target = new URL(KIMA);
    const server = https.createServer({ key: fs.readFileSync(key), cert: fs.readFileSync(cert) }, (request, response) => {
        const onward = http.request(
            { host: target.hostname, port: target.port, path: request.url, method: request.method, headers: { ...request.headers, host: target.host } },
            (answer) => {
                response.writeHead(answer.statusCode ?? 502, answer.headers);
                answer.pipe(response);
            },
        );
        onward.on("error", () => response.destroy());
        request.pipe(onward);
    });
    await new Promise<void>((resolve) => server.listen(port, "127.0.0.1", resolve));
    const listening = (server.address() as AddressInfo).port;
    return {
        url: `https://127.0.0.1:${listening}`,
        port: listening,
        sha256: new X509Certificate(fs.readFileSync(cert)).fingerprint256.replace(/:/g, "").toLowerCase(),
        close: () =>
            new Promise((resolve) => {
                server.closeAllConnections();
                server.close(() => resolve());
            }),
    };
}
