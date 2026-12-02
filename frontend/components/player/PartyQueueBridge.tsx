"use client";

import { useEffect, useRef } from "react";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { useAudioControls } from "@/lib/audio-controls-context";
import type { Track } from "@/lib/audio-state-context";
import { partyApi } from "@/features/party/partyApi";
import { PARTY_ACCEPTED_EVENT, PARTY_CHANGED_EVENT } from "@/lib/party";

const SWEEP_MS = 20_000;

/**
 * Adds accepted party requests to this browser's queue at the up-next spot.
 *
 * Mounted inside the authenticated audio providers only, so guests never run
 * it. SSE is a wake hint; the bridge also sweeps for accepted requests while a
 * party is open, so a request accepted while no tab was listening still
 * arrives. A request is queued only after this tab wins the server's
 * ACCEPTED -> QUEUED claim, so several open host tabs never add it twice.
 */
export function PartyQueueBridge() {
    const { user } = useAuth();
    const controls = useAudioControls();
    const latest = useRef(controls);

    useEffect(() => {
        latest.current = controls;
    }, [controls]);

    useEffect(() => {
        if (!user?.id) return;
        let mounted = true;
        let activePartyId: string | null = null;
        let timer: number | null = null;
        const inFlight = new Set<string>();

        const queueRequest = async (partyId: string, requestId: string, trackId: string) => {
            if (inFlight.has(requestId)) return;
            inFlight.add(requestId);
            try {
                // Load the track before claiming, so a claim is never spent on
                // a song this tab cannot play.
                const track = (await api.getTrack(trackId)) as unknown as Track;
                if (!mounted || !track || track.id !== trackId || !track.title || !Number.isFinite(track.duration)) return;
                const claim = await partyApi.claimQueued(partyId, requestId);
                if (mounted && claim.claimed) latest.current.addToQueue(track);
            } catch {
                // The next sweep retries an unclaimed request.
            } finally {
                inFlight.delete(requestId);
            }
        };

        const sweep = async () => {
            try {
                const { party, requests } = await partyApi.current();
                if (!mounted) return;
                activePartyId = party?.id ?? null;
                if (!party) return;
                for (const request of requests) {
                    if (request.status === "ACCEPTED") void queueRequest(party.id, request.id, request.track.id);
                }
            } catch {
                // Offline or signed out: the next wake or sweep tries again.
            }
        };

        const schedule = () => {
            if (timer !== null) window.clearInterval(timer);
            timer = window.setInterval(() => {
                if (activePartyId && document.visibilityState === "visible") void sweep();
            }, SWEEP_MS);
        };

        const onAccepted = (event: Event) => {
            const detail = (event as CustomEvent<{ partyId?: unknown; requestId?: unknown; trackId?: unknown }>).detail;
            if (typeof detail?.partyId === "string" && typeof detail.requestId === "string" && typeof detail.trackId === "string") {
                activePartyId = detail.partyId;
                void queueRequest(detail.partyId, detail.requestId, detail.trackId);
            } else {
                void sweep();
            }
        };
        const onChanged = () => void sweep();

        window.addEventListener(PARTY_ACCEPTED_EVENT, onAccepted);
        window.addEventListener(PARTY_CHANGED_EVENT, onChanged);
        void sweep();
        schedule();

        return () => {
            mounted = false;
            window.removeEventListener(PARTY_ACCEPTED_EVENT, onAccepted);
            window.removeEventListener(PARTY_CHANGED_EVENT, onChanged);
            if (timer !== null) window.clearInterval(timer);
        };
    }, [user?.id]);

    return null;
}
