/** Host-side party calls, through the authenticated API client. */

import { api } from "@/lib/api";
import type { PartyRequestStatus } from "@/lib/party";

export interface PartySettings {
    name?: string | null;
    requireApproval?: boolean;
    maxPendingPerGuest?: number;
    hours?: number;
}

export interface HostParty {
    id: string;
    name: string | null;
    requireApproval: boolean;
    maxPendingPerGuest: number;
    expiresAt: string;
    createdAt: string;
}

export interface HostPartyRequest {
    id: string;
    status: PartyRequestStatus;
    guestName: string | null;
    createdAt: string;
    decidedAt: string | null;
    track: {
        id: string;
        title: string;
        artist: string;
        album: string;
        duration: number;
        coverUrl: string | null;
    };
}

export interface MintedPartyLink {
    id: string;
    token: string;
    joinPath: string;
    expiresAt: string;
}

const post = <T>(path: string, body?: unknown) =>
    api.request<T>(path, { method: "POST", body: body === undefined ? undefined : JSON.stringify(body) });

export const partyApi = {
    start: (settings: PartySettings) =>
        post<MintedPartyLink & { settings: Pick<HostParty, "name" | "requireApproval" | "maxPendingPerGuest"> }>("/party", settings),
    current: () => api.request<{ party: HostParty | null; requests: HostPartyRequest[] }>("/party/current"),
    update: (id: string, settings: PartySettings) =>
        api.request<HostParty>(`/party/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(settings) }),
    rotate: (id: string) => post<MintedPartyLink>(`/party/${encodeURIComponent(id)}/rotate`),
    close: (id: string) => post<{ closed: boolean }>(`/party/${encodeURIComponent(id)}/close`),
    accept: (id: string, requestId: string) =>
        post<{ id: string; status: PartyRequestStatus }>(`/party/${encodeURIComponent(id)}/requests/${encodeURIComponent(requestId)}/accept`),
    decline: (id: string, requestId: string) =>
        post<{ id: string; status: PartyRequestStatus }>(`/party/${encodeURIComponent(id)}/requests/${encodeURIComponent(requestId)}/decline`),
    claimQueued: (id: string, requestId: string) =>
        post<{ claimed: boolean; status: PartyRequestStatus }>(`/party/${encodeURIComponent(id)}/requests/${encodeURIComponent(requestId)}/queued`),
};
