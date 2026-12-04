import { describe, expect, it } from "vitest";
import {
    buildJoinUrl,
    isPartyToken,
    joinProblem,
    joinProblemMessage,
    normalizeGuestQuery,
    pickBrowserLocale,
    requestStatusLabel,
    requestStatusTone,
} from "../party";
import { translate } from "../i18n/translations";
import { english } from "../i18n/english-catalog";

const TOKEN = "AbCdEfGhIjKlMnOpQrStUvWxYz012-_9";

describe("party join links", () => {
    it("builds the guest link from the page origin", () => {
        expect(buildJoinUrl("https://music.example.org", TOKEN)).toBe(`https://music.example.org/party/${TOKEN}`);
        expect(buildJoinUrl("http://192.168.1.5:3030/", TOKEN)).toBe(`http://192.168.1.5:3030/party/${TOKEN}`);
    });

    it("refuses anything that is not a minted token", () => {
        expect(isPartyToken(TOKEN)).toBe(true);
        for (const bad of ["", "short", `${TOKEN}x`, "../../../etc/passwd/xxxxxxxxxxxxx", `${TOKEN.slice(0, 31)}/`]) {
            expect(isPartyToken(bad)).toBe(false);
            expect(() => buildJoinUrl("https://x", bad)).toThrow();
        }
    });
});

describe("request status", () => {
    it("tells guests accepted for both accepted and queued, and hosts the difference", () => {
        expect(requestStatusLabel("PENDING", "guest")).toBe("Waiting for the host");
        expect(requestStatusLabel("ACCEPTED", "guest")).toBe("Accepted");
        expect(requestStatusLabel("QUEUED", "guest")).toBe("Accepted");
        expect(requestStatusLabel("DECLINED", "guest")).toBe("Declined");
        expect(requestStatusLabel("ACCEPTED", "host")).toBe("Accepted, adding to queue");
        expect(requestStatusLabel("QUEUED", "host")).toBe("Added to queue");
    });

    it("maps statuses to a tone", () => {
        expect(requestStatusTone("PENDING")).toBe("pending");
        expect(requestStatusTone("ACCEPTED")).toBe("ok");
        expect(requestStatusTone("QUEUED")).toBe("ok");
        expect(requestStatusTone("DECLINED")).toBe("declined");
    });

    it("every status label is translated into Dutch", () => {
        for (const status of ["PENDING", "ACCEPTED", "QUEUED", "DECLINED"] as const) {
            for (const audience of ["guest", "host"] as const) {
                const key = requestStatusLabel(status, audience);
                expect(Object.prototype.hasOwnProperty.call(english, key)).toBe(true);
                expect(translate("nl", key)).not.toBe(key);
            }
        }
    });
});

describe("guest locale", () => {
    it("picks the first supported language from the browser's preferred languages", () => {
        expect(pickBrowserLocale(["nl-NL", "en-US"])).toBe("nl");
        expect(pickBrowserLocale(["nl-BE"])).toBe("nl");
        expect(pickBrowserLocale(["en-GB", "nl"])).toBe("en");
        expect(pickBrowserLocale(["de-DE", "nl"])).toBe("de");
        expect(pickBrowserLocale(["fr-FR"])).toBe("fr");
        expect(pickBrowserLocale(["es_MX"])).toBe("es");
        expect(pickBrowserLocale(["it-IT", "pt-BR", "nl"])).toBe("nl");
        expect(pickBrowserLocale(["ja-JP"])).toBe("en");
        expect(pickBrowserLocale([])).toBe("en");
        expect(pickBrowserLocale(undefined)).toBe("en");
    });
});

describe("guest errors", () => {
    it("maps status and code to a problem with a translated message", () => {
        expect(joinProblem(404)).toBe("not-found");
        expect(joinProblem(410, "ENDED")).toBe("ended");
        expect(joinProblem(429)).toBe("rate-limited");
        expect(joinProblem(429, "GUEST_LIMIT")).toBe("guest-limit");
        expect(joinProblem(429, "PARTY_FULL")).toBe("party-full");
        expect(joinProblem(404, "TRACK_UNAVAILABLE")).toBe("unavailable");
        expect(joinProblem(400, "INVALID_QUERY")).toBe("invalid-query");
        expect(joinProblem(500)).toBe("generic");
        for (const p of ["not-found", "ended", "rate-limited", "guest-limit", "party-full", "unavailable", "invalid-query", "generic"] as const) {
            const key = joinProblemMessage(p);
            expect(translate("nl", key)).not.toBe(key);
        }
    });

    it("only sends queries the server accepts", () => {
        expect(normalizeGuestQuery("  a ")).toBeNull();
        expect(normalizeGuestQuery(" abba ")).toBe("abba");
        expect(normalizeGuestQuery("x".repeat(81))).toBeNull();
        expect(normalizeGuestQuery("x".repeat(80))).toBe("x".repeat(80));
    });
});
