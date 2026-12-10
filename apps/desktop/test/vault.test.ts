import { describe, expect, it } from "vitest";
import type { DeviceKey } from "../src/shared/link";
import { keychainUsable, Vault, type KeyStore, type Seal } from "../src/shared/vault";

const home = "https://music.example.org/";
const nas = "http://192.168.1.20:3030/";
const key: DeviceKey = { key: "ab12".repeat(16), keyId: "key-1", username: "listener", deviceName: "Study PC" };

/** A keychain for the tests: what it seals cannot be read without it, and another keychain cannot open it. */
function keychain(secret = 0x5a): Seal & { there: boolean; reseal: boolean } {
    const turn = (bytes: Uint8Array) => Uint8Array.from(bytes, (byte) => byte ^ secret);
    return {
        there: true,
        reseal: false,
        async usable() {
            return this.there;
        },
        seal: async (text) => turn(Buffer.from(`sealed:${text}`, "utf8")),
        async open(sealed) {
            const text = Buffer.from(turn(sealed)).toString("utf8");
            if (!text.startsWith("sealed:")) throw new Error("Not sealed by this keychain");
            return { text: text.slice("sealed:".length), reseal: this.reseal };
        },
    };
}

function file(text: string | null = null): KeyStore & { text: string | null; writes: number; broken: boolean } {
    return {
        text,
        writes: 0,
        broken: false,
        read() {
            return this.text;
        },
        write(next) {
            if (this.broken) throw new Error("Disk full");
            this.text = next;
            this.writes += 1;
        },
    };
}

describe("where a keychain counts as one", async () => {
    it("trusts the system's own keychain on Windows and macOS", async () => {
        expect(keychainUsable("win32", true, null)).toBe(true);
        expect(keychainUsable("darwin", true, null)).toBe(true);
        expect(keychainUsable("win32", false, null)).toBe(false);
    });

    it("does not take Linux's fixed-password fallback for a keychain", async () => {
        expect(keychainUsable("linux", true, "gnome_libsecret")).toBe(true);
        expect(keychainUsable("linux", true, "kwallet6")).toBe(true);
        expect(keychainUsable("linux", true, "basic_text")).toBe(false);
        expect(keychainUsable("linux", true, "unknown")).toBe(false);
        expect(keychainUsable("linux", true, null)).toBe(false);
        expect(keychainUsable("linux", false, "gnome_libsecret")).toBe(false);
    });
});

describe("the keys of linked servers", async () => {
    it("keeps a key sealed, and gives it back", async () => {
        const store = file();
        const vault = new Vault(keychain(), store);
        expect(await vault.read(home)).toEqual({ kind: "none" });

        expect(await vault.keep(home, key)).toBe(true);
        expect(vault.has(home)).toBe(true);
        expect(vault.has(nas)).toBe(false);
        expect(await vault.read(home)).toEqual({ kind: "key", key });
        // What is on disk is not the key, and not the name it was linked under.
        expect(store.text).not.toContain(key.key);
        expect(store.text).not.toContain("listener");
        expect(store.text).toContain(home);
    });

    it("finds the key again after a restart", async () => {
        const store = file();
        await new Vault(keychain(), store).keep(home, key);
        expect(await new Vault(keychain(), store).read(home)).toEqual({ kind: "key", key });
    });

    it("writes nothing at all without a keychain", async () => {
        const store = file();
        const none = keychain();
        none.there = false;
        const vault = new Vault(none, store);

        expect(await vault.keep(home, key)).toBe(false);
        expect(vault.has(home)).toBe(false);
        expect(store.writes).toBe(0);
        expect(store.text).toBeNull();
    });

    it("refuses a keychain that hands the key back unsealed, or fails", async () => {
        const store = file();
        const plain: Seal = { usable: async () => true, seal: async (text) => Buffer.from(text, "utf8"), open: async (sealed) => ({ text: Buffer.from(sealed).toString("utf8"), reseal: false }) };
        expect(await new Vault(plain, store).keep(home, key)).toBe(false);
        const failing: Seal = { ...keychain(), seal: async () => { throw new Error("Keychain said no"); } };
        expect(await new Vault(failing, store).keep(home, key)).toBe(false);
        expect(store.writes).toBe(0);
    });

    it("says so when the file cannot be written, and then holds no key", async () => {
        const store = file();
        store.broken = true;
        const vault = new Vault(keychain(), store);
        expect(await vault.keep(home, key)).toBe(false);
        expect(vault.has(home)).toBe(false);
    });

    it("keeps an entry it cannot read right now: a locked keychain is not a lost key", async () => {
        const store = file();
        const system = keychain();
        const vault = new Vault(system, store);
        await vault.keep(home, key);
        const before = store.text;

        system.there = false;
        expect(await vault.read(home)).toEqual({ kind: "unreadable" });
        expect(vault.has(home)).toBe(true);
        expect(store.text).toBe(before);
        system.there = true;
        expect(await vault.read(home)).toEqual({ kind: "key", key });

        // Another keychain (a moved profile, a reset keyring) cannot open it either.
        expect(await new Vault(keychain(0x33), store).read(home)).toEqual({ kind: "unreadable" });
        expect(store.text).toBe(before);
    });

    it("seals a key again when the keychain says its own key changed", async () => {
        const store = file();
        const system = keychain();
        const vault = new Vault(system, store);
        await vault.keep(home, key);
        expect(store.writes).toBe(1);

        expect(await vault.read(home)).toEqual({ kind: "key", key });
        expect(store.writes).toBe(1);
        system.reseal = true;
        expect(await vault.read(home)).toEqual({ kind: "key", key });
        expect(store.writes).toBe(2);
        expect(store.text).not.toContain(key.key);
    });

    it("forgets a key the server no longer knows, and leaves the others", async () => {
        const store = file();
        const vault = new Vault(keychain(), store);
        await vault.keep(home, key);
        await vault.keep(nas, { ...key, key: "cd34".repeat(16) });

        vault.forget(home);
        expect(await vault.read(home)).toEqual({ kind: "none" });
        expect((await vault.read(nas)).kind).toBe("key");
        expect(await vault.leaving()).toEqual([]);
    });

    it("on sign-out stops using the key at once and keeps it, sealed, only until the server has removed it", async () => {
        const store = file();
        const vault = new Vault(keychain(), store);
        await vault.keep(home, key);

        vault.leave(home);
        expect(vault.has(home)).toBe(false);
        expect(await vault.read(home)).toEqual({ kind: "none" });
        expect(store.text).not.toContain(key.key);

        // Survives a restart while the server could not be asked.
        const later = new Vault(keychain(), store);
        const waiting = await later.leaving();
        expect(waiting.map(({ address, key: secret }) => ({ address, secret }))).toEqual([{ address: home, secret: key.key }]);
        waiting[0]!.done();
        expect(await later.leaving()).toEqual([]);
        expect(await new Vault(keychain(), store).leaving()).toEqual([]);
        expect(JSON.parse(store.text!)).toEqual({ version: 1, keys: {}, leaving: [] });
    });

    it("drops a key to remove that no keychain can open any more, but not while the keychain is merely away", async () => {
        const store = file();
        const system = keychain();
        const vault = new Vault(system, store);
        await vault.keep(home, key);
        vault.leave(home);

        system.there = false;
        expect(await vault.leaving()).toEqual([]);
        expect(JSON.parse(store.text!).leaving).toHaveLength(1);

        const other = new Vault(keychain(0x33), store);
        expect(await other.leaving()).toEqual([]);
        expect(JSON.parse(store.text!).leaving).toHaveLength(0);
    });

    it("leaving a server that was never linked changes nothing", async () => {
        const store = file();
        const vault = new Vault(keychain(), store);
        vault.leave(home);
        vault.forget(home);
        expect(store.writes).toBe(0);
    });

    it("reads a damaged file as an empty one, piece by piece", async () => {
        expect(new Vault(keychain(), file("{ not json")).has(home)).toBe(false);
        expect(new Vault(keychain(), file("[]")).has(home)).toBe(false);
        const odd = JSON.stringify({ keys: { [home]: 12, [nas]: "not base64 !" , constructor: "QUJD" }, leaving: ["x", { address: home }, { address: home, sealed: "QUJD" }] });
        const vault = new Vault(keychain(), file(odd));
        expect(vault.has(home)).toBe(false);
        expect(vault.has(nas)).toBe(false);
        expect(vault.has("toString")).toBe(false);
        expect(await vault.read("constructor")).toEqual({ kind: "unreadable" });
        expect(await vault.leaving()).toEqual([]);
    });
});
