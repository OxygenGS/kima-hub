/**
 * Verified Subsonic passwords, remembered briefly so a client that sends `p=` on
 * every request does not pay a bcrypt compare (~50 ms of libuv threadpool) each
 * time, and concurrent identical checks share one compare.
 *
 * Nothing secret is stored: an entry is keyed by an HMAC, under a key that only
 * lives in this process's memory, of the user id, the user's tokenVersion and
 * password hash, and the plaintext that was checked. Changing the password (new
 * hash) or bumping tokenVersion therefore makes every old entry unreachable, and
 * `forgetVerifiedSubsonicCredentials` (called from invalidateUserCache) drops
 * them outright. Entries expire after CREDENTIAL_TTL_MS whatever happens.
 */

import { createHmac, randomBytes } from "crypto";

export const CREDENTIAL_TTL_MS = 5 * 60 * 1000;
const MAX_ENTRIES = 1000;

/** Never leaves this process, never logged. */
const hmacKey = randomBytes(32);

const verified = new Map<string, { userId: string; expiresAt: number }>();
const inFlight = new Map<string, Promise<unknown>>();

/** The cache key for one checked credential against one exact user state. */
export function credentialKey(
    user: { id: string; tokenVersion: number; passwordHash: string } | null,
    username: string,
    plaintext: string,
): string {
    const h = createHmac("sha256", hmacKey);
    // Length-prefixed fields, so no two different inputs can concatenate alike.
    for (const part of user
        ? ["user", user.id, String(user.tokenVersion), user.passwordHash, plaintext]
        : ["nouser", username, plaintext]) {
        h.update(`${Buffer.byteLength(part)}:${part};`);
    }
    return h.digest("hex");
}

/** True when this exact credential was verified within the TTL. */
export function isVerified(key: string): boolean {
    const hit = verified.get(key);
    if (!hit) return false;
    if (hit.expiresAt <= Date.now()) {
        verified.delete(key);
        return false;
    }
    return true;
}

export function rememberVerified(key: string, userId: string): void {
    verified.delete(key);
    verified.set(key, { userId, expiresAt: Date.now() + CREDENTIAL_TTL_MS });
    // Insertion order is age order: drop the oldest beyond the cap.
    while (verified.size > MAX_ENTRIES) {
        const oldest = verified.keys().next().value as string;
        verified.delete(oldest);
    }
}

/**
 * Run `check` once for concurrent callers presenting the same credential; they
 * all receive its result. The entry is dropped when it settles.
 */
export function singleFlight<T>(key: string, check: () => Promise<T>): Promise<T> {
    const running = inFlight.get(key) as Promise<T> | undefined;
    if (running) return running;
    const started = check().finally(() => inFlight.delete(key));
    inFlight.set(key, started);
    return started;
}

/** Drop every remembered credential of one user. */
export function forgetVerifiedSubsonicCredentials(userId: string): void {
    for (const [key, entry] of verified) {
        if (entry.userId === userId) verified.delete(key);
    }
}

/** Drop everything; for tests and shutdown. */
export function clearVerifiedSubsonicCredentials(): void {
    verified.clear();
}
