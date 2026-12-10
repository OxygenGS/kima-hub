/**
 * The main process's side of a linked computer: the system's keychain, the file the sealed keys are
 * in, and the shell's own few requests about a key. The rules are in `shared/vault.ts` and
 * `shared/link.ts`.
 */
import fs from "node:fs";
import path from "node:path";
import { safeStorage, type Session } from "electron";
import { CLIENT_HEADER, KEY_HEADER, type LinkWire } from "../shared/link";
import { keychainUsable, type KeyStore, type Seal } from "../shared/vault";
import { firstBytes } from "./wire";

/** Electron's `safeStorage`: DPAPI on Windows, Keychain on macOS, the Secret Service or KWallet on Linux. */
export const keychain: Seal = {
    async usable() {
        try {
            const available = await safeStorage.isAsyncEncryptionAvailable();
            const backend = process.platform === "linux" ? safeStorage.getSelectedStorageBackend() : null;
            return keychainUsable(process.platform, available, backend);
        } catch {
            return false;
        }
    },
    seal: (text) => safeStorage.encryptStringAsync(text),
    async open(sealed) {
        const opened = await safeStorage.decryptStringAsync(Buffer.from(sealed));
        return { text: opened.result, reseal: opened.shouldReEncrypt === true };
    },
};

/** `keys.json` in the profile. Written beside the file and moved over it, readable by this user only. */
export function keyFile(file: string): KeyStore {
    return {
        read() {
            try {
                return fs.readFileSync(file, "utf8");
            } catch {
                return null;
            }
        },
        write(text) {
            fs.mkdirSync(path.dirname(file), { recursive: true });
            const beside = `${file}.new`;
            fs.writeFileSync(beside, text, { mode: 0o600 });
            fs.renameSync(beside, file);
        },
    };
}

/**
 * The shell's own requests about a key, through the engine's network stack so the certificate rule
 * is the window's. No cookies, no cache, and a redirect is an error: a key is never carried along to
 * wherever a server points.
 */
export function keyWire(session: Session, identity: string): LinkWire {
    return {
        async send({ method, url, key, body, waitMillis, signal }) {
            const timeout = AbortSignal.timeout(waitMillis);
            const response = await session.fetch(url, {
                method,
                headers: {
                    Accept: "application/json",
                    [CLIENT_HEADER]: identity,
                    ...(body === undefined ? {} : { "Content-Type": "application/json" }),
                    ...(key ? { [KEY_HEADER]: key } : {}),
                },
                ...(body === undefined ? {} : { body: JSON.stringify(body) }),
                credentials: "omit",
                cache: "no-store",
                redirect: "error",
                signal: signal ? AbortSignal.any([timeout, signal]) : timeout,
            });
            const text = await firstBytes(response);
            let json: unknown = null;
            try {
                json = JSON.parse(text);
            } catch {
                // Not JSON: the status alone is the answer.
            }
            return { status: response.status, json };
        },
    };
}
