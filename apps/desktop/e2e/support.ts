import { execFileSync } from "node:child_process";
import { X509Certificate } from "node:crypto";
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

export const chooser = (app: ElectronApplication) => windowAt(app, "file://");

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

/**
 * Something that answers as a Kima Hub does to the one question the shell asks, and serves one page.
 * For the tests that are about the shell alone, so they run where no Kima can: on Windows and macOS runners.
 */
export async function standIn(): Promise<{ url: string; close: () => Promise<void> }> {
    const server = http.createServer((request, response) => {
        if (request.url === "/api/client/info") {
            response.setHeader("Content-Type", "application/json");
            response.end(JSON.stringify({ product: "kima-hub", version: "1.44.0", apiLevel: 2, minClientApiLevel: 1, instanceName: "Stand-in" }));
        } else {
            response.setHeader("Content-Type", "text/html");
            response.end("<!doctype html><title>Stand-in Kima</title><h1 id=home>Stand-in</h1>");
        }
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    return {
        url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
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
