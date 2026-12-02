/**
 * Party mode. A host opens a party and hands out a join link; guests holding
 * the link search the host's playable library and request songs. Guests never
 * stream audio and never see file paths, user ids or other private fields:
 * every projection here names its fields, so a column added later stays private.
 *
 * Only the sha256 of a join token is stored. The raw token is returned once,
 * when it is minted (create or rotate).
 */

import { createHash, randomBytes } from "crypto";
import { Prisma, PartyRequestStatus } from "@prisma/client";
import { prisma } from "../utils/db";
import { eventBus } from "./eventBus";
import { LIBRARY_LOCATION } from "./libraryFilters";
import { effectiveAlbumCover } from "../utils/effectiveArtwork";
import { overrideOr } from "../utils/metadataOverrides";

export const PARTY_LIMITS = {
    nameMax: 60,
    guestNameMax: 30,
    hoursMin: 1,
    hoursMax: 12,
    hoursDefault: 4,
    perGuestMin: 1,
    perGuestMax: 10,
    perGuestDefault: 3,
    /** Requests of any status one party can hold. */
    requestsPerParty: 200,
    searchLimit: 20,
    queryMin: 2,
    queryMax: 80,
} as const;

export class PartyError extends Error {
    constructor(
        message: string,
        readonly status: number,
        readonly code: string,
    ) {
        super(message);
        this.name = "PartyError";
    }
}

/** sha256 hex of a join token; what the database stores and looks up. */
export function hashPartyToken(token: string): string {
    return createHash("sha256").update(token, "utf8").digest("hex");
}

function mintToken(): { token: string; tokenHash: string } {
    const token = randomBytes(24).toString("base64url");
    return { token, tokenHash: hashPartyToken(token) };
}

/** A join token as minted: 32 base64url characters. Anything else is never looked up. */
export function isWellFormedPartyToken(token: unknown): token is string {
    return typeof token === "string" && /^[A-Za-z0-9_-]{32}$/.test(token);
}

/** A guest id as minted: 16 random bytes, 22 base64url characters. */
export function isWellFormedGuestId(id: unknown): id is string {
    return typeof id === "string" && /^[A-Za-z0-9_-]{22}$/.test(id);
}

export function mintGuestId(): string {
    return randomBytes(16).toString("base64url");
}

/** Free text from a stranger: no control/format characters (incl. bidi overrides), single spaces, bounded. */
export function sanitizeDisplayText(value: unknown, max: number): string | null {
    if (typeof value !== "string") return null;
    const cleaned = value
        .normalize("NFC")
        .replace(/[\p{C}]/gu, " ")
        .replace(/\s+/g, " ")
        .trim();
    if (!cleaned) return null;
    return Array.from(cleaned).slice(0, max).join("").trim() || null;
}

// ---------------------------------------------------------------------------
// Settings validation
// ---------------------------------------------------------------------------

export interface PartySettingsInput {
    name?: unknown;
    requireApproval?: unknown;
    maxPendingPerGuest?: unknown;
    hours?: unknown;
}

function intInRange(value: unknown, min: number, max: number, field: string): number {
    if (typeof value !== "number" || !Number.isInteger(value) || value < min || value > max) {
        throw new PartyError(`${field} must be a whole number from ${min} to ${max}`, 400, "INVALID_SETTINGS");
    }
    return value;
}

function parseName(value: unknown): string | null {
    if (value === undefined || value === null) return null;
    if (typeof value !== "string") throw new PartyError("name must be text", 400, "INVALID_SETTINGS");
    return sanitizeDisplayText(value, PARTY_LIMITS.nameMax);
}

function parseBool(value: unknown, field: string): boolean {
    if (typeof value !== "boolean") throw new PartyError(`${field} must be true or false`, 400, "INVALID_SETTINGS");
    return value;
}

// ---------------------------------------------------------------------------
// Projections
// ---------------------------------------------------------------------------

const hostTrackSelect = {
    id: true,
    title: true,
    displayTitle: true,
    duration: true,
    album: {
        select: {
            title: true,
            displayTitle: true,
            coverUrl: true,
            userCoverUrl: true,
            artist: { select: { name: true, displayName: true } },
        },
    },
} as const;

const hostRequestSelect = {
    id: true,
    status: true,
    guestName: true,
    createdAt: true,
    decidedAt: true,
    track: { select: hostTrackSelect },
} as const;

type HostRequestRow = Prisma.PartyRequestGetPayload<{ select: typeof hostRequestSelect }>;

function hostRequest(row: HostRequestRow) {
    const t = row.track;
    return {
        id: row.id,
        status: row.status,
        guestName: row.guestName,
        createdAt: row.createdAt,
        decidedAt: row.decidedAt,
        track: {
            id: t.id,
            title: overrideOr(t.displayTitle, t.title),
            artist: overrideOr(t.album.artist.displayName, t.album.artist.name),
            album: overrideOr(t.album.displayTitle, t.album.title),
            duration: t.duration,
            coverUrl: effectiveAlbumCover(t.album),
        },
    };
}

const partySelect = {
    id: true,
    name: true,
    requireApproval: true,
    maxPendingPerGuest: true,
    expiresAt: true,
    createdAt: true,
} as const;

type PartyRow = Prisma.PartySessionGetPayload<{ select: typeof partySelect }>;

function hostParty(row: PartyRow) {
    return {
        id: row.id,
        name: row.name,
        requireApproval: row.requireApproval,
        maxPendingPerGuest: row.maxPendingPerGuest,
        expiresAt: row.expiresAt,
        createdAt: row.createdAt,
    };
}

// ---------------------------------------------------------------------------
// Host side
// ---------------------------------------------------------------------------

/** Where the open-party check reads "open": not closed and not past its expiry. */
const openWhere = (now: Date) => ({ closedAt: null, expiresAt: { gt: now } });

function notify(type: "party:request-new" | "party:request-accepted" | "party:updated", hostUserId: string, payload: Record<string, unknown>) {
    eventBus.emit({ type, userId: hostUserId, payload });
}

/**
 * Start a party. Any party the host still has open is closed first, so a host
 * has at most one (the database enforces it with a partial unique index).
 */
export async function createParty(hostUserId: string, input: PartySettingsInput) {
    const name = parseName(input.name);
    const requireApproval = input.requireApproval === undefined ? true : parseBool(input.requireApproval, "requireApproval");
    const maxPendingPerGuest =
        input.maxPendingPerGuest === undefined
            ? PARTY_LIMITS.perGuestDefault
            : intInRange(input.maxPendingPerGuest, PARTY_LIMITS.perGuestMin, PARTY_LIMITS.perGuestMax, "maxPendingPerGuest");
    const hours =
        input.hours === undefined
            ? PARTY_LIMITS.hoursDefault
            : intInRange(input.hours, PARTY_LIMITS.hoursMin, PARTY_LIMITS.hoursMax, "hours");

    const attempt = () =>
        prisma.$transaction(async (tx) => {
            const now = new Date();
            await tx.partySession.updateMany({ where: { hostUserId, closedAt: null }, data: { closedAt: now } });
            const { token, tokenHash } = mintToken();
            const created = await tx.partySession.create({
                data: {
                    hostUserId,
                    tokenHash,
                    name,
                    requireApproval,
                    maxPendingPerGuest,
                    expiresAt: new Date(now.getTime() + hours * 3600_000),
                },
                select: partySelect,
            });
            return { created, token };
        });

    let result: Awaited<ReturnType<typeof attempt>>;
    try {
        result = await attempt();
    } catch (error) {
        // Two starts at once: the second trips the one-open-party index. Retry once.
        if ((error as { code?: string })?.code === "P2002") result = await attempt();
        else throw error;
    }

    notify("party:updated", hostUserId, { partyId: result.created.id });
    return {
        id: result.created.id,
        token: result.token,
        joinPath: `/party/${result.token}`,
        expiresAt: result.created.expiresAt,
        settings: {
            name: result.created.name,
            requireApproval: result.created.requireApproval,
            maxPendingPerGuest: result.created.maxPendingPerGuest,
        },
    };
}

/** The host's open party (never its token) and its requests, newest first. */
export async function getCurrentParty(hostUserId: string) {
    const party = await prisma.partySession.findFirst({
        where: { hostUserId, ...openWhere(new Date()) },
        orderBy: { createdAt: "desc" },
        select: partySelect,
    });
    if (!party) return { party: null, requests: [] };
    const requests = await prisma.partyRequest.findMany({
        where: { sessionId: party.id },
        orderBy: { createdAt: "desc" },
        take: PARTY_LIMITS.requestsPerParty,
        select: hostRequestSelect,
    });
    return { party: hostParty(party), requests: requests.map(hostRequest) };
}

/** The host's own party by id; anyone else's reads as not found. */
async function ownedParty(hostUserId: string, partyId: string) {
    const party = await prisma.partySession.findFirst({
        where: { id: partyId, hostUserId },
        select: { id: true, closedAt: true, expiresAt: true },
    });
    if (!party) throw new PartyError("Party not found", 404, "NOT_FOUND");
    return party;
}

function requireOpen(party: { closedAt: Date | null; expiresAt: Date }) {
    if (party.closedAt || party.expiresAt <= new Date()) {
        throw new PartyError("This party has ended", 410, "ENDED");
    }
}

export async function rotatePartyToken(hostUserId: string, partyId: string) {
    const party = await ownedParty(hostUserId, partyId);
    requireOpen(party);
    const { token, tokenHash } = mintToken();
    const updated = await prisma.partySession.update({
        where: { id: party.id },
        data: { tokenHash },
        select: { id: true, expiresAt: true },
    });
    return { id: updated.id, token, joinPath: `/party/${token}`, expiresAt: updated.expiresAt };
}

export async function closeParty(hostUserId: string, partyId: string) {
    const party = await ownedParty(hostUserId, partyId);
    if (!party.closedAt) {
        await prisma.partySession.update({ where: { id: party.id }, data: { closedAt: new Date() } });
    }
    notify("party:updated", hostUserId, { partyId: party.id });
    return { closed: true };
}

export async function updatePartySettings(hostUserId: string, partyId: string, input: PartySettingsInput) {
    const party = await ownedParty(hostUserId, partyId);
    requireOpen(party);
    const data: Prisma.PartySessionUpdateInput = {};
    if (input.name !== undefined) data.name = parseName(input.name);
    if (input.requireApproval !== undefined) data.requireApproval = parseBool(input.requireApproval, "requireApproval");
    if (input.maxPendingPerGuest !== undefined) {
        data.maxPendingPerGuest = intInRange(
            input.maxPendingPerGuest,
            PARTY_LIMITS.perGuestMin,
            PARTY_LIMITS.perGuestMax,
            "maxPendingPerGuest",
        );
    }
    if (input.hours !== undefined) {
        const hours = intInRange(input.hours, PARTY_LIMITS.hoursMin, PARTY_LIMITS.hoursMax, "hours");
        data.expiresAt = new Date(Date.now() + hours * 3600_000);
    }
    const updated = await prisma.partySession.update({ where: { id: party.id }, data, select: partySelect });
    notify("party:updated", hostUserId, { partyId: party.id });
    return hostParty(updated);
}

/**
 * Move one request from `from` to `to`, atomically: the conditional update
 * succeeds for exactly one caller. Returns the request's status afterwards.
 */
async function transition(partyId: string, requestId: string, from: PartyRequestStatus, to: PartyRequestStatus) {
    const { count } = await prisma.partyRequest.updateMany({
        where: { id: requestId, sessionId: partyId, status: from },
        data: { status: to, ...(from === "PENDING" ? { decidedAt: new Date() } : {}) },
    });
    if (count === 1) return { changed: true, status: to };
    const current = await prisma.partyRequest.findFirst({
        where: { id: requestId, sessionId: partyId },
        select: { status: true },
    });
    if (!current) throw new PartyError("Request not found", 404, "NOT_FOUND");
    return { changed: false, status: current.status };
}

export async function decideRequest(hostUserId: string, partyId: string, requestId: string, accept: boolean) {
    const party = await ownedParty(hostUserId, partyId);
    requireOpen(party);
    const result = await transition(party.id, requestId, "PENDING", accept ? "ACCEPTED" : "DECLINED");
    if (!result.changed) {
        throw new PartyError(`Request is already ${result.status.toLowerCase()}`, 409, "ALREADY_DECIDED");
    }
    if (accept) {
        const row = await prisma.partyRequest.findUnique({ where: { id: requestId }, select: { trackId: true } });
        notify("party:request-accepted", hostUserId, { partyId: party.id, requestId, trackId: row?.trackId });
    } else {
        notify("party:updated", hostUserId, { partyId: party.id });
    }
    return { id: requestId, status: result.status };
}

/**
 * A host browser claims an accepted request for its queue. Only the first
 * claim wins, so two open host tabs never add the same song twice.
 */
export async function claimQueuedRequest(hostUserId: string, partyId: string, requestId: string) {
    const party = await ownedParty(hostUserId, partyId);
    const result = await transition(party.id, requestId, "ACCEPTED", "QUEUED");
    if (result.changed) notify("party:updated", hostUserId, { partyId: party.id });
    return { claimed: result.changed, status: result.status };
}

// ---------------------------------------------------------------------------
// Guest side
// ---------------------------------------------------------------------------

const guestPartySelect = {
    id: true,
    hostUserId: true,
    name: true,
    requireApproval: true,
    maxPendingPerGuest: true,
    expiresAt: true,
    closedAt: true,
    host: { select: { username: true } },
} as const;

export type GuestParty = Prisma.PartySessionGetPayload<{ select: typeof guestPartySelect }>;

/** Lookup by token hash. null: unknown. The caller answers 410 for an ended party. */
export async function findPartyByToken(token: string): Promise<GuestParty | null> {
    return prisma.partySession.findUnique({ where: { tokenHash: hashPartyToken(token) }, select: guestPartySelect });
}

export function partyHasEnded(party: { closedAt: Date | null; expiresAt: Date }, now = new Date()): boolean {
    return !!party.closedAt || party.expiresAt <= now;
}

/** A track a guest may see and request: owned library album, file present, not corrupt. */
const playableTrackWhere = (trackId: string): Prisma.TrackWhereInput => ({
    id: trackId,
    missingSince: null,
    corrupt: false,
    album: { location: LIBRARY_LOCATION },
});

export async function guestView(party: GuestParty, guestId: string) {
    const mine = await prisma.partyRequest.findMany({
        where: { sessionId: party.id, guestId },
        orderBy: { createdAt: "desc" },
        take: 50,
        select: {
            id: true,
            status: true,
            track: {
                select: {
                    title: true,
                    displayTitle: true,
                    album: {
                        select: {
                            title: true,
                            displayTitle: true,
                            artist: { select: { name: true, displayName: true } },
                        },
                    },
                },
            },
        },
    });
    return {
        name: party.name,
        hostName: party.host.username,
        requireApproval: party.requireApproval,
        maxPendingPerGuest: party.maxPendingPerGuest,
        expiresAt: party.expiresAt,
        yourRequests: mine.map((r) => ({
            id: r.id,
            status: r.status,
            track: {
                title: overrideOr(r.track.displayTitle, r.track.title),
                artist: overrideOr(r.track.album.artist.displayName, r.track.album.artist.name),
                album: overrideOr(r.track.album.displayTitle, r.track.album.title),
            },
        })),
    };
}

/** "&"-joined prefix terms for to_tsquery; letters, marks, digits and "_" only. */
function toPrefixTsquery(query: string): string {
    return query
        .normalize("NFC")
        .split(/\s+/)
        .map((term) => term.replace(/[^\p{L}\p{M}\p{N}_]/gu, ""))
        .filter(Boolean)
        .map((term) => `${term}:*`)
        .join(" & ");
}

const escapeLike = (value: string) => value.replace(/[\\%_]/g, (c) => `\\${c}`);

interface GuestSearchRow {
    id: string;
    title: string;
    artist: string;
    album: string;
    duration: number;
    nativeCover: boolean;
}

export function validateGuestQuery(raw: unknown): string {
    const query = typeof raw === "string" ? raw.trim() : "";
    const length = Array.from(query).length;
    if (length < PARTY_LIMITS.queryMin || length > PARTY_LIMITS.queryMax) {
        throw new PartyError(
            `Search needs ${PARTY_LIMITS.queryMin} to ${PARTY_LIMITS.queryMax} characters`,
            400,
            "INVALID_QUERY",
        );
    }
    return query;
}

/**
 * Search playable library tracks only: owned (LIBRARY) albums, file present,
 * not corrupt. Matches title, artist and album words; falls back to a
 * substring match when full-text finds nothing. Parameterized throughout.
 */
export async function guestSearch(token: string, query: string) {
    const limit = PARTY_LIMITS.searchLimit;
    const tsquery = toPrefixTsquery(query);
    let rows: GuestSearchRow[] = [];

    if (tsquery) {
        rows = await prisma.$queryRaw<GuestSearchRow[]>`
            SELECT t.id,
                   COALESCE(t."displayTitle", t.title) AS title,
                   COALESCE(ar."displayName", ar.name) AS artist,
                   COALESCE(a."displayTitle", a.title) AS album,
                   t.duration,
                   COALESCE(COALESCE(NULLIF(BTRIM(a."userCoverUrl"), ''), a."coverUrl") LIKE 'native:%', false) AS "nativeCover"
            FROM "Track" t
            JOIN "Album" a ON a.id = t."albumId"
            JOIN "Artist" ar ON ar.id = a."artistId"
            WHERE a.location = 'LIBRARY'
              AND t."missingSince" IS NULL
              AND t.corrupt = false
              AND (COALESCE(t."searchVector", ''::tsvector)
                   || COALESCE(a."searchVector", ''::tsvector)
                   || COALESCE(ar."searchVector", ''::tsvector)) @@ to_tsquery('english', ${tsquery})
            ORDER BY
              CASE WHEN lower(t.title) = lower(${query}) THEN 0
                   WHEN left(lower(t.title), length(${query})) = lower(${query}) THEN 1
                   ELSE 2 END,
              ts_rank(COALESCE(t."searchVector", ''::tsvector), to_tsquery('english', ${tsquery})) DESC,
              t.title ASC, t.id ASC
            LIMIT ${limit}
        `;
    }

    if (rows.length === 0) {
        const pattern = `%${escapeLike(query)}%`;
        rows = await prisma.$queryRaw<GuestSearchRow[]>`
            SELECT t.id,
                   COALESCE(t."displayTitle", t.title) AS title,
                   COALESCE(ar."displayName", ar.name) AS artist,
                   COALESCE(a."displayTitle", a.title) AS album,
                   t.duration,
                   COALESCE(COALESCE(NULLIF(BTRIM(a."userCoverUrl"), ''), a."coverUrl") LIKE 'native:%', false) AS "nativeCover"
            FROM "Track" t
            JOIN "Album" a ON a.id = t."albumId"
            JOIN "Artist" ar ON ar.id = a."artistId"
            WHERE a.location = 'LIBRARY'
              AND t."missingSince" IS NULL
              AND t.corrupt = false
              AND (t.title ILIKE ${pattern} OR ar.name ILIKE ${pattern} OR a.title ILIKE ${pattern})
            ORDER BY t.title ASC, t.id ASC
            LIMIT ${limit}
        `;
    }

    return rows.map((r) => ({
        id: r.id,
        title: r.title,
        artist: r.artist,
        album: r.album,
        duration: r.duration,
        coverPath: r.nativeCover ? `/api/party/join/${token}/cover/${r.id}` : null,
    }));
}

/** The native cover id of a playable library track, or null. */
export async function playableTrackCover(trackId: string): Promise<string | null> {
    if (typeof trackId !== "string" || trackId.length > 64) return null;
    const track = await prisma.track.findFirst({
        where: playableTrackWhere(trackId),
        select: { album: { select: { coverUrl: true, userCoverUrl: true } } },
    });
    const cover = effectiveAlbumCover(track?.album);
    return cover && cover.startsWith("native:") ? cover : null;
}

const LIVE: PartyRequestStatus[] = ["PENDING", "ACCEPTED"];

/** Auto-accept parties: a guest may add maxPendingPerGuest songs per this window. */
export const AUTO_ACCEPT_WINDOW_MS = 15 * 60 * 1000;

export async function createGuestRequest(
    party: GuestParty,
    guestId: string,
    input: { trackId?: unknown; guestName?: unknown },
) {
    const trackId = input.trackId;
    if (typeof trackId !== "string" || !trackId || trackId.length > 64) {
        throw new PartyError("trackId is required", 400, "INVALID_TRACK");
    }
    const guestName = sanitizeDisplayText(input.guestName, PARTY_LIMITS.guestNameMax);

    const track = await prisma.track.findFirst({ where: playableTrackWhere(trackId), select: { id: true } });
    if (!track) throw new PartyError("This song is not available", 404, "TRACK_UNAVAILABLE");

    const status: PartyRequestStatus = party.requireApproval ? "PENDING" : "ACCEPTED";

    const attempt = () =>
        prisma.$transaction(
            async (tx) => {
                const existing = await tx.partyRequest.findFirst({
                    where: { sessionId: party.id, trackId, status: { in: LIVE } },
                    select: { id: true, status: true },
                });
                if (existing) return { request: existing, created: false };

                // With approval on, the cap is the guest's waiting requests. With
                // auto-accept nothing waits, so the same cap applies to what the
                // guest added in the last AUTO_ACCEPT_WINDOW_MS instead.
                const open = await tx.partyRequest.count({
                    where:
                        status === "PENDING"
                            ? { sessionId: party.id, guestId, status: "PENDING" }
                            : {
                                  sessionId: party.id,
                                  guestId,
                                  status: { not: "DECLINED" },
                                  createdAt: { gt: new Date(Date.now() - AUTO_ACCEPT_WINDOW_MS) },
                              },
                });
                if (open >= party.maxPendingPerGuest) {
                    throw new PartyError("You have reached your request limit", 429, "GUEST_LIMIT");
                }
                const total = await tx.partyRequest.count({ where: { sessionId: party.id } });
                if (total >= PARTY_LIMITS.requestsPerParty) {
                    throw new PartyError("This party has reached its request limit", 429, "PARTY_FULL");
                }

                const request = await tx.partyRequest.create({
                    data: {
                        sessionId: party.id,
                        guestId,
                        guestName,
                        trackId,
                        status,
                        decidedAt: status === "ACCEPTED" ? new Date() : null,
                    },
                    select: { id: true, status: true },
                });
                return { request, created: true };
            },
            { isolationLevel: "Serializable" },
        );

    const run = async (retriesLeft: number): Promise<Awaited<ReturnType<typeof attempt>>> => {
        try {
            return await attempt();
        } catch (error) {
            const code = (error as { code?: string })?.code;
            // P2034: serialization conflict. P2002: a concurrent request for the
            // same song won the live-request index; the retry returns that one.
            if ((code === "P2034" || code === "P2002") && retriesLeft > 0) return run(retriesLeft - 1);
            throw error;
        }
    };

    const result = await run(2);
    if (result.created) {
        const payload = { partyId: party.id, requestId: result.request.id, trackId };
        if (result.request.status === "ACCEPTED") notify("party:request-accepted", party.hostUserId, payload);
        else notify("party:request-new", party.hostUserId, payload);
    }
    return { id: result.request.id, status: result.request.status, created: result.created };
}
