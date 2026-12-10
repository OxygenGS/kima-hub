/**
 * Where the keys of linked servers are kept: in a file of their own, and in that file only as what
 * the operating system's keychain made of them (DPAPI on Windows, Keychain on macOS, the Secret
 * Service or KWallet on Linux). Nothing in here ever writes a key as it is: without a keychain a key
 * is not stored at all, and the person signs in in the window instead.
 */
import type { DeviceKey } from "./link";

/** The operating system's keychain, as far as the vault needs it. */
export interface Seal {
    /** False when the system has no keychain to use right now. */
    usable(): Promise<boolean>;
    seal(text: string): Promise<Uint8Array>;
    /**
     * Rejects when the bytes were not sealed by this keychain. `reseal` says the keychain has a newer
     * key of its own, and what was opened should be sealed again.
     */
    open(sealed: Uint8Array): Promise<{ text: string; reseal: boolean }>;
}

export interface KeyStore {
    read(): string | null;
    /** Throws when the file could not be written. */
    write(text: string): void;
}

/**
 * Whether the system's keychain is one to trust a key to. On Linux the engine falls back to a fixed
 * password when no keyring runs (`basic_text`): that hides a key from a glance and from nothing else,
 * so it counts as no keychain.
 */
export function keychainUsable(platform: string, available: boolean, backend: string | null): boolean {
    if (!available) return false;
    if (platform !== "linux") return true;
    return backend !== null && backend !== "basic_text" && backend !== "unknown";
}

export type ReadKey =
    | { kind: "key"; key: DeviceKey }
    | { kind: "none" }
    /** A key is kept, but the keychain is locked, gone or another one. The entry stays as it is. */
    | { kind: "unreadable" };

interface Leaving {
    address: string;
    sealed: string;
}

interface Contents {
    keys: Record<string, string>;
    leaving: Leaving[];
}

const MAX_LEAVING = 20;
const SEALED = /^[A-Za-z0-9+/]+={0,2}$/;

function readContents(text: string | null): Contents {
    const contents: Contents = { keys: {}, leaving: [] };
    if (!text) return contents;
    let json: unknown;
    try {
        json = JSON.parse(text);
    } catch {
        return contents;
    }
    if (typeof json !== "object" || json === null || Array.isArray(json)) return contents;
    const fields = json as Record<string, unknown>;
    const sealed = (value: unknown): value is string => typeof value === "string" && value.length <= 8192 && SEALED.test(value);
    if (typeof fields.keys === "object" && fields.keys !== null && !Array.isArray(fields.keys)) {
        contents.keys = Object.fromEntries(Object.entries(fields.keys).filter((entry): entry is [string, string] => sealed(entry[1])));
    }
    if (Array.isArray(fields.leaving)) {
        for (const entry of fields.leaving.slice(0, MAX_LEAVING)) {
            if (typeof entry !== "object" || entry === null) continue;
            const { address, sealed: value } = entry as Record<string, unknown>;
            if (typeof address === "string" && sealed(value)) contents.leaving.push({ address, sealed: value });
        }
    }
    return contents;
}

function readKey(text: string): DeviceKey | null {
    try {
        const fields = JSON.parse(text) as Record<string, unknown>;
        if (typeof fields.key !== "string" || !fields.key) return null;
        const word = (value: unknown) => (typeof value === "string" ? value : "");
        return { key: fields.key, keyId: word(fields.keyId), username: word(fields.username), deviceName: word(fields.deviceName) };
    } catch {
        return null;
    }
}

export class Vault {
    private contents: Contents;

    constructor(
        private readonly seal: Seal,
        private readonly store: KeyStore,
    ) {
        this.contents = readContents(store.read());
    }

    private write(next: Contents): boolean {
        try {
            this.store.write(`${JSON.stringify({ version: 1, ...next }, null, 2)}\n`);
            this.contents = next;
            return true;
        } catch {
            return false;
        }
    }

    private async open(sealed: string): Promise<{ key: DeviceKey; reseal: boolean } | null> {
        try {
            if (!(await this.seal.usable())) return null;
            const opened = await this.seal.open(Buffer.from(sealed, "base64"));
            const key = readKey(opened.text);
            return key ? { key, reseal: opened.reseal } : null;
        } catch {
            return null;
        }
    }

    /** Whether a key is kept for this server. Does not touch the keychain. */
    has(address: string): boolean {
        return Object.hasOwn(this.contents.keys, address);
    }

    async read(address: string): Promise<ReadKey> {
        const sealed = this.has(address) ? this.contents.keys[address] : undefined;
        if (sealed === undefined) return { kind: "none" };
        const opened = await this.open(sealed);
        if (!opened) return { kind: "unreadable" };
        // The keychain moved on to a newer key of its own: seal again with that one. Failing changes nothing.
        if (opened.reseal && this.contents.keys[address] === sealed) await this.keep(address, opened.key);
        return { kind: "key", key: opened.key };
    }

    /** False when the key could not be kept safely. Then nothing was written, and the key must not be used. */
    async keep(address: string, key: DeviceKey): Promise<boolean> {
        let sealed: string;
        try {
            if (!(await this.seal.usable())) return false;
            const text = JSON.stringify(key);
            const bytes = await this.seal.seal(text);
            // A keychain that hands the text back as it was is no keychain.
            if (Buffer.from(bytes).includes(Buffer.from(key.key, "utf8"))) return false;
            sealed = Buffer.from(bytes).toString("base64");
        } catch {
            return false;
        }
        return this.write({ ...this.contents, keys: { ...this.contents.keys, [address]: sealed } });
    }

    /** Forgets a key the server no longer knows. */
    forget(address: string): void {
        if (!this.has(address)) return;
        const keys = { ...this.contents.keys };
        delete keys[address];
        this.write({ ...this.contents, keys });
    }

    /**
     * Signing out: the key stops being this server's key at once, and stays, still sealed, only on
     * the list of keys to remove from the person's account until the server has confirmed that.
     */
    leave(address: string): void {
        const sealed = this.has(address) ? this.contents.keys[address] : undefined;
        if (sealed === undefined) return;
        const keys = { ...this.contents.keys };
        delete keys[address];
        this.write({ keys, leaving: [...this.contents.leaving, { address, sealed }].slice(-MAX_LEAVING) });
    }

    /**
     * The keys still to remove on their servers. One that cannot be read any more is dropped: nothing
     * can be done with it. While the keychain is not there, nothing is dropped and nothing returned.
     */
    async leaving(): Promise<{ address: string; key: string; done: () => void }[]> {
        if (!(await this.seal.usable())) return [];
        const readable: { address: string; key: string; done: () => void }[] = [];
        const lost: Leaving[] = [];
        for (const entry of [...this.contents.leaving]) {
            const opened = await this.open(entry.sealed);
            if (!opened) lost.push(entry);
            else readable.push({ address: entry.address, key: opened.key.key, done: () => this.left(entry) });
        }
        // Only when the keychain is still there: an entry it could not open then is lost for good.
        if (lost.length > 0 && (await this.seal.usable())) {
            this.write({ ...this.contents, leaving: this.contents.leaving.filter((entry) => !lost.some((gone) => gone.sealed === entry.sealed)) });
        }
        return readable;
    }

    private left(entry: Leaving): void {
        this.write({ ...this.contents, leaving: this.contents.leaving.filter((other) => other.sealed !== entry.sealed) });
    }
}
