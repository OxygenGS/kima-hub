import { lookup } from "dns/promises";
import { lookup as lookupCallback } from "dns";
import * as http from "http";
import * as https from "https";
import { isIP, LookupFunction } from "net";
import { logger } from "./logger";

/**
 * Private/internal IP ranges that must not be accessed via server-side fetch.
 * Prevents SSRF attacks where authenticated users could probe internal networks.
 */

/** Dotted IPv4 to its four octets, or null when it is not one. */
function ipv4Octets(ip: string): number[] | null {
  if (isIP(ip) !== 4) return null;
  return ip.split(".").map((part) => parseInt(part, 10));
}

function isBlockedIpv4(octets: number[]): boolean {
  const [a, b] = octets;
  return (
    a === 0 || // "this" network
    a === 10 || // RFC 1918
    a === 127 || // loopback
    (a === 100 && b >= 64 && b <= 127) || // RFC 6598 carrier-grade NAT (100.64.0.0/10)
    (a === 169 && b === 254) || // link-local / cloud metadata
    (a === 172 && b >= 16 && b <= 31) || // RFC 1918
    (a === 192 && b === 168) || // RFC 1918
    (a === 192 && b === 0 && octets[2] === 0) || // IETF protocol assignments
    (a === 198 && (b === 18 || b === 19)) || // benchmarking
    a >= 224 // multicast and reserved, including broadcast
  );
}

/** Expand an IPv6 address to its eight 16-bit groups, or null when unparseable. */
function ipv6Groups(ip: string): number[] | null {
  let address = ip.toLowerCase();
  const zone = address.indexOf("%");
  if (zone !== -1) address = address.slice(0, zone);

  // A trailing dotted IPv4 part (e.g. ::ffff:10.0.0.1) becomes two groups.
  const lastColon = address.lastIndexOf(":");
  const tail = address.slice(lastColon + 1);
  if (tail.includes(".")) {
    const octets = ipv4Octets(tail);
    if (!octets) return null;
    address =
      address.slice(0, lastColon + 1) +
      ((octets[0] << 8) | octets[1]).toString(16) +
      ":" +
      ((octets[2] << 8) | octets[3]).toString(16);
  }

  const halves = address.split("::");
  if (halves.length > 2) return null;
  const parse = (part: string) => (part === "" ? [] : part.split(":").map((g) => parseInt(g, 16)));
  const head = parse(halves[0]);
  const rest = halves.length === 2 ? parse(halves[1]) : [];
  const missing = 8 - head.length - rest.length;
  if (halves.length === 1 ? head.length !== 8 : missing < 0) return null;
  const groups = [...head, ...Array(Math.max(0, missing)).fill(0), ...rest];
  if (groups.length !== 8 || groups.some((g) => Number.isNaN(g) || g < 0 || g > 0xffff)) return null;
  return groups;
}

function isBlockedIpv6(groups: number[]): boolean {
  const allZeroPrefix = (n: number) => groups.slice(0, n).every((g) => g === 0);
  // :: (unspecified) and ::1 (loopback)
  if (allZeroPrefix(7) && (groups[7] === 0 || groups[7] === 1)) return true;
  // IPv4-mapped ::ffff:a.b.c.d and the deprecated IPv4-compatible ::a.b.c.d
  if (allZeroPrefix(5) && (groups[5] === 0xffff || groups[5] === 0)) {
    return isBlockedIpv4([groups[6] >> 8, groups[6] & 0xff, groups[7] >> 8, groups[7] & 0xff]);
  }
  // NAT64 64:ff9b::/96 embeds an IPv4 address too.
  if (groups[0] === 0x64 && groups[1] === 0xff9b && groups.slice(2, 6).every((g) => g === 0)) {
    return isBlockedIpv4([groups[6] >> 8, groups[6] & 0xff, groups[7] >> 8, groups[7] & 0xff]);
  }
  const first = groups[0];
  if ((first & 0xfe00) === 0xfc00) return true; // unique local fc00::/7
  if ((first & 0xffc0) === 0xfe80) return true; // link-local fe80::/10
  if ((first & 0xffc0) === 0xfec0) return true; // deprecated site-local fec0::/10
  if ((first & 0xff00) === 0xff00) return true; // multicast ff00::/8
  return false;
}

/** Whether a resolved address is internal. Unparseable addresses are blocked. */
export function isBlockedIp(ip: string): boolean {
  const octets = ipv4Octets(ip);
  if (octets) return isBlockedIpv4(octets);
  const groups = ipv6Groups(ip);
  if (!groups) return true;
  return isBlockedIpv6(groups);
}

/**
 * Validate a URL is safe to fetch server-side (no SSRF risk).
 * Returns null if safe, or an error string if blocked.
 *
 * Every address the hostname resolves to must be public: a name that answers
 * with one public and one private address could otherwise reach the private
 * one. Callers that follow redirects must validate each hop again.
 */
export async function validateUrlForFetch(url: string): Promise<string | null> {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return "Invalid URL";
  }

  // Only allow http/https schemes
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return `Blocked scheme: ${parsed.protocol}`;
  }

  // URL keeps IPv6 literals bracketed; DNS lookup wants them bare.
  const hostname = parsed.hostname.replace(/^\[(.*)\]$/, "$1");

  // Block obvious internal hostnames
  const lowered = hostname.toLowerCase().replace(/\.$/, "");
  if (lowered === "localhost" || lowered.endsWith(".localhost") || hostname === "0.0.0.0") {
    return "Blocked hostname: localhost";
  }

  try {
    const addresses = await lookup(hostname, { all: true, verbatim: true });
    if (addresses.length === 0) return "DNS resolution failed";
    const blocked = addresses.find(({ address }) => isBlockedIp(address));
    if (blocked) {
      logger.warn(`[SSRF] Blocked fetch to ${hostname} (resolved to ${blocked.address})`);
      return `Blocked: internal address`;
    }
  } catch {
    // DNS resolution failed -- could be a non-existent host
    return "DNS resolution failed";
  }

  return null;
}

/**
 * The name lookup of a connection itself, refusing an internal address. `validateUrlForFetch` asks DNS
 * before the request and the HTTP client asks again when it connects; a name server that answers the
 * first question with a public address and the second with 127.0.0.1 or 169.254.169.254 got through
 * between the two. With this lookup on the socket, the address that is checked is the one that is used.
 */
export const guardedLookup: LookupFunction = (hostname, options, callback) => {
  lookupCallback(hostname, options, (error, address, family) => {
    if (error) return callback(error, address as string, family);
    const found = Array.isArray(address) ? address.map((entry) => entry.address) : [address];
    const blocked = found.find((entry) => isBlockedIp(entry));
    if (blocked !== undefined) {
      logger.warn(`[SSRF] Refused connection to ${hostname} (resolved to ${blocked})`);
      const refused: NodeJS.ErrnoException = new Error(`Blocked: internal address for ${hostname}`);
      refused.code = "ESSRFBLOCKED";
      return callback(refused, address as string, family);
    }
    callback(null, address as string, family);
  });
};

/** Agents for requests to addresses a user or a feed supplied: every connection uses `guardedLookup`. */
export const guardedHttpAgent = new http.Agent({ lookup: guardedLookup } as http.AgentOptions);
export const guardedHttpsAgent = new https.Agent({ lookup: guardedLookup } as https.AgentOptions);
