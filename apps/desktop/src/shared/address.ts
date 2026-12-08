/**
 * The address of a Kima server as the shell keeps it: scheme, host, port and, behind a reverse proxy,
 * a path prefix. Never a user name, a password, a query or a fragment. The rules are the Android
 * app's (`AddressRules` there), so both apps judge an address the same way.
 */

export type AddressProblem = "empty" | "invalid" | "scheme" | "credentials";

export type TypedAddress =
    /** Addresses to try, in order. Two when no scheme was typed: `https` first, then `http`. */
    | { ok: true; candidates: string[] }
    | { ok: false; problem: AddressProblem };

/** How much care an address asks for before a sign-in and music travel to it. */
export type Exposure = "encrypted" | "plain-home" | "plain-internet";

/** `https://music.example.org/` or `http://192.168.1.20:3030/kima/`: always ends in a slash. */
export function normalize(url: URL): string {
    const clean = new URL(url.href);
    clean.username = "";
    clean.password = "";
    clean.search = "";
    clean.hash = "";
    clean.pathname = clean.pathname.replace(/\/+$/, "") + "/";
    return clean.href;
}

/** What a person reads: the address without its trailing slash. */
export function display(address: string): string {
    return address.replace(/\/+$/, "");
}

export function readAddress(input: string): TypedAddress {
    const text = input.trim();
    if (!text) return { ok: false, problem: "empty" };
    if (/\s/.test(text)) return { ok: false, problem: "invalid" };
    const scheme = /^([a-zA-Z][a-zA-Z0-9+.-]*):\/\//.exec(text)?.[1]?.toLowerCase();
    if (scheme && scheme !== "http" && scheme !== "https") return { ok: false, problem: "scheme" };
    const texts = scheme ? [text] : [`https://${text}`, `http://${text}`];
    const urls: URL[] = [];
    for (const candidate of texts) {
        let url: URL;
        try {
            url = new URL(candidate);
        } catch {
            return { ok: false, problem: "invalid" };
        }
        if (!url.hostname) return { ok: false, problem: "invalid" };
        if (url.username || url.password) return { ok: false, problem: "credentials" };
        urls.push(url);
    }
    return { ok: true, candidates: urls.map(normalize) };
}

export function exposure(address: string): Exposure {
    const url = new URL(address);
    if (url.protocol === "https:") return "encrypted";
    return isHomeNetwork(url.hostname) ? "plain-home" : "plain-internet";
}

const HOME_SUFFIXES = [".local", ".lan", ".home.arpa", ".internal", ".localhost"];

/**
 * True for a host that can only be on the same network as this computer: private, loopback,
 * link-local and carrier-grade NAT ranges (the last covers Tailscale), their IPv6 counterparts, and
 * names that are never public. Judged from the text alone: no lookup, because a lookup can be made to lie.
 */
export function isHomeNetwork(host: string): boolean {
    const name = host.toLowerCase().replace(/\.$/, "");
    const v4 = ipv4(name);
    if (v4) {
        const [a, b] = v4;
        return a === 10 || a === 127 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) ||
            (a === 169 && b === 254) || (a === 100 && b >= 64 && b <= 127);
    }
    if (name.includes(":")) {
        const bare = name.replace(/^\[|\]$/g, "");
        if (bare === "::1") return true;
        const first = parseInt(bare.split(":")[0] || "0", 16);
        if (Number.isNaN(first)) return false;
        return (first & 0xfe00) === 0xfc00 || (first & 0xffc0) === 0xfe80;
    }
    if (name === "localhost") return true;
    if (!name.includes(".")) return true;
    return HOME_SUFFIXES.some((suffix) => name.endsWith(suffix));
}

function ipv4(host: string): [number, number] | null {
    const parts = host.split(".");
    if (parts.length !== 4) return null;
    const numbers = parts.map((part) => (/^\d{1,3}$/.test(part) ? Number(part) : NaN));
    if (numbers.some((n) => Number.isNaN(n) || n > 255)) return null;
    return [numbers[0]!, numbers[1]!];
}

/** Scheme, host and port: what decides whether a page belongs to the chosen server. */
export function originOf(address: string): string {
    return new URL(address).origin;
}
