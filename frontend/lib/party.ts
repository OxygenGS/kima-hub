/**
 * Party mode helpers shared by the host panel, the host queue bridge and the
 * public guest page. Pure functions only: everything here is unit tested.
 */

import type { Locale, TranslationKey } from "@/lib/i18n/translations";
import { isLocale } from "@/lib/i18n/locales";

export type PartyRequestStatus = "PENDING" | "ACCEPTED" | "DECLINED" | "QUEUED";

/** sessionStorage key holding the raw join token, which the server returns only when minted. */
export const partyTokenStorageKey = (partyId: string) => `kima-party-token:${partyId}`;

/** Window events the SSE hook raises for the party bridge and panel. */
export const PARTY_ACCEPTED_EVENT = "kima-party-request-accepted";
export const PARTY_CHANGED_EVENT = "kima-party-changed";

/** A join token as the server mints it: 32 base64url characters. */
export function isPartyToken(value: unknown): value is string {
    return typeof value === "string" && /^[A-Za-z0-9_-]{32}$/.test(value);
}

/** The absolute link a guest scans: `<origin>/party/<token>`. */
export function buildJoinUrl(origin: string, token: string): string {
    if (!isPartyToken(token)) throw new Error("Invalid party token");
    return `${origin.replace(/\/+$/, "")}/party/${token}`;
}

/** The label a guest or host sees for a request's status. QUEUED reads as accepted to guests. */
export function requestStatusLabel(status: PartyRequestStatus, audience: "guest" | "host"): TranslationKey {
    switch (status) {
        case "PENDING":
            return "Waiting for the host";
        case "ACCEPTED":
            return audience === "host" ? "Accepted, adding to queue" : "Accepted";
        case "QUEUED":
            return audience === "host" ? "Added to queue" : "Accepted";
        case "DECLINED":
            return "Declined";
    }
}

export function requestStatusTone(status: PartyRequestStatus): "pending" | "ok" | "declined" {
    if (status === "PENDING") return "pending";
    if (status === "DECLINED") return "declined";
    return "ok";
}

/** The first supported interface language among the browser's preferred languages; English otherwise. */
export function pickBrowserLocale(languages: readonly string[] | undefined | null): Locale {
    for (const tag of languages ?? []) {
        const primary = tag.toLowerCase().split(/[-_]/)[0];
        if (isLocale(primary)) return primary;
    }
    return "en";
}

export type JoinProblem = "not-found" | "ended" | "rate-limited" | "guest-limit" | "party-full" | "unavailable" | "invalid-query" | "generic";

/** What a failed guest call means, from its HTTP status and the server's error code. */
export function joinProblem(status: number, code?: string | null): JoinProblem {
    if (code === "GUEST_LIMIT") return "guest-limit";
    if (code === "PARTY_FULL") return "party-full";
    if (code === "TRACK_UNAVAILABLE") return "unavailable";
    if (code === "INVALID_QUERY") return "invalid-query";
    if (status === 404) return "not-found";
    if (status === 410) return "ended";
    if (status === 429) return "rate-limited";
    return "generic";
}

export function joinProblemMessage(problem: JoinProblem): TranslationKey {
    switch (problem) {
        case "not-found":
            return "This party link is not valid";
        case "ended":
            return "This party has ended";
        case "rate-limited":
            return "Too many tries. Wait a minute and try again.";
        case "guest-limit":
            return "You have reached your request limit. Wait until the host picks one of your songs.";
        case "party-full":
            return "This party is not taking more requests";
        case "unavailable":
            return "This song is not available";
        case "invalid-query":
            return "Type at least 2 characters";
        case "generic":
            return "Something went wrong. Try again.";
    }
}

/** Search query as the server accepts it, or null when it should not be sent. */
export function normalizeGuestQuery(raw: string): string | null {
    const query = raw.trim();
    const length = Array.from(query).length;
    return length >= 2 && length <= 80 ? query : null;
}
