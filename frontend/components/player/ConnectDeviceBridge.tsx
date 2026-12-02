"use client";

import { useEffect, useRef, useState } from "react";
import { api, type ConnectHandoff } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { useAudioState } from "@/lib/audio-state-context";
import { useAudioPlayback } from "@/lib/audio-playback-context";
import { useAudioControls } from "@/lib/audio-controls-context";
import { getConnectDeviceId, getConnectDeviceName } from "@/lib/connect-device-id";
import { isLiveConnected, subscribeLiveConnection } from "@/lib/live-connection";
import { ConnectHandoffPrompt } from "@/components/player/ConnectHandoffPrompt";
import { shouldPauseSourceForHandoff } from "@/lib/connect-handoff-policy";

/** Heartbeat interval for a visible tab, or whenever SSE wake hints may be missed. */
export const CONNECT_PULSE_MS = 7_000;
/**
 * Heartbeat interval for a hidden tab while SSE is connected: commands and
 * transfer confirmations still arrive at once through the SSE wake hint, and the
 * server keeps a player listed for 45 s, so this only refreshes presence.
 */
export const CONNECT_BACKGROUND_PULSE_MS = 25_000;
/** A play/pause or track change reaches other devices' menus after this settle time. */
const STATUS_SETTLE_MS = 1_500;

type PlayerStatus = { status: "idle" | "paused" | "playing"; trackTitle: string | null };

function readPlayerStatus(player: {
    state: ReturnType<typeof useAudioState>;
    playback: ReturnType<typeof useAudioPlayback>;
}): PlayerStatus {
    const currentTitle = player.state.playbackType === "track"
        ? player.state.currentTrack?.title
        : player.state.playbackType === "audiobook"
          ? player.state.currentAudiobook?.title
          : player.state.currentPodcast?.title;
    return {
        status: currentTitle
            ? player.playback.isPlaying ? "playing" : "paused"
            : "idle",
        trackTitle: currentTitle ?? null,
    };
}

function statusKey(status: PlayerStatus): string {
    return status.status + "\u0000" + (status.trackTitle ?? "");
}

function pulseDelay(): number {
    const hidden = typeof document !== "undefined" && document.visibilityState === "hidden";
    return hidden && isLiveConnected() ? CONNECT_BACKGROUND_PULSE_MS : CONNECT_PULSE_MS;
}

/**
 * Browser presence + local command execution. Every remote control remains
 * a request to an existing audio engine, not an alternate player.
 *
 * A transfer appears only on the addressed browser and requires a local click.
 * The source may pause after a receiver's actual-playing receipt, but only if
 * the original track and approximately continuous play position still match.
 *
 * One heartbeat per pulse carries presence, a pending command and this
 * device's incoming and outgoing transfer. Older servers that do not fold the
 * transfers into the heartbeat are still read through the separate endpoints.
 */
export function ConnectDeviceBridge() {
    const { user } = useAuth();
    const state = useAudioState();
    const playback = useAudioPlayback();
    const controls = useAudioControls();
    const latest = useRef({ state, playback, controls });
    const handledSourceHandoffs = useRef(new Set<string>());
    const [incoming, setIncoming] = useState<{ ownerId: string; handoff: ConnectHandoff; receivedAtMs: number } | null>(null);
    // Set while the heartbeat loop runs: asks for a pulse soon after a local status change.
    const statusChangedRef = useRef<((key: string) => void) | null>(null);

    useEffect(() => {
        latest.current = { state, playback, controls };
    }, [state, playback, controls]);

    useEffect(() => {
        const ownerId = user?.id;
        if (!ownerId) return;
        const id = getConnectDeviceId(ownerId);
        if (!id) return;
        const name = getConnectDeviceName();
        let mounted = true;
        let inFlight = false;
        let wakePending = false;
        let timer: number | null = null;
        let timerAt = 0;
        let lastSentKey: string | null = null;

        const schedule = (delayMs: number) => {
            if (!mounted) return;
            const at = Date.now() + delayMs;
            if (timer !== null && timerAt <= at) return;
            if (timer !== null) window.clearTimeout(timer);
            timerAt = at;
            timer = window.setTimeout(() => {
                timer = null;
                void pulse();
            }, delayMs);
        };

        const applyHandoffs = async (handoffs: { incoming: ConnectHandoff | null; outgoing: ConnectHandoff | null } | undefined) => {
            let received: PromiseSettledResult<{ handoff: ConnectHandoff | null }>;
            let sent: PromiseSettledResult<{ handoff: ConnectHandoff | null }>;
            if (handoffs) {
                received = { status: "fulfilled", value: { handoff: handoffs.incoming } };
                sent = { status: "fulfilled", value: { handoff: handoffs.outgoing } };
            } else {
                // Failed transfer polling must not interrupt ordinary audio playback.
                [received, sent] = await Promise.allSettled([
                    api.getIncomingConnectHandoff(id),
                    api.getOutgoingConnectHandoff(id),
                ]);
            }
            if (!mounted) return;
            if (received.status === "fulfilled") {
                const handoff = received.value.handoff;
                setIncoming(previous => {
                    if (!handoff) return previous?.ownerId === ownerId ? null : previous;
                    if (previous?.ownerId === ownerId && previous.handoff.id === handoff.id) return previous;
                    return { ownerId, handoff, receivedAtMs: Date.now() };
                });
            }

            if (sent.status === "fulfilled" && sent.value.handoff?.status === "started") {
                const handoff = sent.value.handoff;
                const recent = latest.current;
                if (!handledSourceHandoffs.current.has(handoff.id)) {
                    handledSourceHandoffs.current.add(handoff.id);
                    if (handledSourceHandoffs.current.size > 32) {
                        const first = handledSourceHandoffs.current.values().next().value;
                        if (first) handledSourceHandoffs.current.delete(first);
                    }
                    if (shouldPauseSourceForHandoff(handoff, {
                        isPlaying: recent.playback.isPlaying,
                        playbackType: recent.state.playbackType,
                        currentTrackId: recent.state.currentTrack?.id ?? null,
                        currentTime: recent.playback.getCurrentTime(),
                    })) recent.controls.pause();
                }
                // Acknowledged even if the source has changed tracks, so no
                // later request can unexpectedly pause a new listening session.
                await api.updateConnectHandoff(handoff.id, id, "observed").catch(() => {});
            }
        };

        const pulse = async () => {
            if (!mounted) return;
            if (inFlight) {
                wakePending = true;
                return;
            }
            inFlight = true;
            if (timer !== null) {
                window.clearTimeout(timer);
                timer = null;
            }
            try {
                const player = readPlayerStatus(latest.current);
                lastSentKey = statusKey(player);
                const response = await api.connectHeartbeat({ id, name, ...player });
                if (!mounted) return;
                if (response.command) {
                    // Report only that the local control callback was invoked or
                    // rejected by the current player state. Do not imply audio
                    // actually changed until the engine separately confirms it.
                    let outcome: "handled" | "ignored" = "ignored";
                    try {
                        const current = latest.current;
                        switch (response.command.type) {
                            case "pause":
                                if (current.playback.isPlaying) {
                                    current.controls.pause();
                                    outcome = "handled";
                                }
                                break;
                            case "next":
                                if (current.playback.isPlaying && current.state.playbackType === "track") {
                                    current.controls.next();
                                    outcome = "handled";
                                }
                                break;
                            case "previous":
                                if (current.playback.isPlaying && current.state.playbackType === "track") {
                                    current.controls.previous();
                                    outcome = "handled";
                                }
                                break;
                        }
                    } finally {
                        // A failed acknowledgement never interrupts local audio.
                        void api.acknowledgeConnectCommand(response.command.id, id, outcome).catch(() => {});
                    }
                }
                await applyHandoffs(response.handoffs);
            } catch {
                // API/Redis outages never change local playback.
            } finally {
                inFlight = false;
                // A wake signal may arrive during a heartbeat which already
                // consumed its previous command. Drain one extra pulse rather
                // than losing that signal until the next scheduled heartbeat.
                if (mounted && wakePending) {
                    wakePending = false;
                    void pulse();
                } else {
                    schedule(pulseDelay());
                }
            }
        };

        const onWake = (event: Event) => {
            if (!mounted || (event as CustomEvent<{ deviceId?: string }>).detail?.deviceId !== id) return;
            void pulse();
        };
        // A tab coming back may have a transfer waiting; show it at once.
        const onVisibility = () => {
            if (document.visibilityState === "visible") void pulse();
        };
        // Wake hints can be lost while SSE is down: poll at the visible rate,
        // and catch up immediately once it is back.
        const onLiveChange = (connected: boolean) => {
            if (connected) void pulse();
            else schedule(CONNECT_PULSE_MS);
        };
        statusChangedRef.current = (key: string) => {
            if (key !== lastSentKey) schedule(STATUS_SETTLE_MS);
        };

        window.addEventListener("kima-connect-command-wake", onWake);
        window.addEventListener("kima-connect-handoff-wake", onWake);
        document.addEventListener("visibilitychange", onVisibility);
        const unsubscribeLive = subscribeLiveConnection(onLiveChange);

        void pulse();
        return () => {
            mounted = false;
            wakePending = false;
            statusChangedRef.current = null;
            window.removeEventListener("kima-connect-command-wake", onWake);
            window.removeEventListener("kima-connect-handoff-wake", onWake);
            document.removeEventListener("visibilitychange", onVisibility);
            unsubscribeLive();
            if (timer !== null) window.clearTimeout(timer);
        };
    }, [user?.id]);

    // Other devices' menus show this player's status; report a change soon
    // instead of waiting for the next (possibly background-rate) heartbeat.
    const { status, trackTitle } = readPlayerStatus({ state, playback });
    useEffect(() => {
        statusChangedRef.current?.(statusKey({ status, trackTitle }));
    }, [status, trackTitle]);

    if (!incoming || incoming.ownerId !== user?.id) return null;
    const deviceId = getConnectDeviceId(incoming.ownerId);
    if (!deviceId) return null;
    return (
        <ConnectHandoffPrompt
            key={incoming.handoff.id}
            handoff={incoming.handoff}
            receivedAtMs={incoming.receivedAtMs}
            deviceId={deviceId}
            onDismiss={() => setIncoming(null)}
        />
    );
}
