"use client";

import { useCallback, useEffect, useState } from "react";
import { ArrowRightLeft, Cast, Loader2, Pause, Play, RefreshCw, SkipBack, SkipForward, Square, Tv, X } from "lucide-react";
import { api, type ConnectDevice, type ConnectCommandType, type ConnectCommandStatus } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { useLanguage } from "@/lib/i18n/language-context";
import { getConnectDeviceId } from "@/lib/connect-device-id";
import { useAudioState } from "@/lib/audio-state-context";
import { useAudioPlayback } from "@/lib/audio-playback-context";
import { useAudioController } from "@/lib/audio-controller-context";
import { cn } from "@/lib/cn";
import {
    castFormat, castPlayOrPause, castQueue, castSkip, isCastCapableBrowser, stopCasting, useCast,
} from "@/lib/google-cast";

/** The Chromecast gets at most this many tracks from the current one onwards. */
const CAST_QUEUE_LIMIT = 100;

/**
 * Kima Connect: remote control and handoff between the account's own Kima players, plus casting to a
 * Chromecast in Chrome. On phones the panel is a bottom sheet across the screen; from the desktop dock it
 * opens above the button.
 */
export function ConnectButton({ className = "", placement = "above" }: { className?: string; placement?: "above" | "below" }) {
    const { t } = useLanguage();
    const { user } = useAuth();
    const audio = useAudioState();
    const playback = useAudioPlayback();
    const controller = useAudioController();
    const [open, setOpen] = useState(false);
    const cast = useCast(open);
    const [castBusy, setCastBusy] = useState(false);
    const [devices, setDevices] = useState<ConnectDevice[]>([]);
    const [devicesOwnerId, setDevicesOwnerId] = useState<string | null>(null);
    const [ownId, setOwnId] = useState<string | null>(null);
    const [loading, setLoading] = useState(false);
    const [busy, setBusy] = useState<string | null>(null);
    const [message, setMessage] = useState<string | null>(null);
    const [pendingOffer, setPendingOffer] = useState<{ id: string; sourceDeviceId: string; ownerId: string } | null>(null);
    const [commandReceipt, setCommandReceipt] = useState<{
        ownerId: string; deviceId: string; id: string;
        status: ConnectCommandStatus;
    } | null>(null);

    const userId = user?.id ?? null;
    const refresh = useCallback(async () => {
        if (!userId) return;
        try {
            const response = await api.getConnectDevices();
            setDevices(response.devices);
            setDevicesOwnerId(userId);
        } catch {
            setDevices([]);
            setDevicesOwnerId(null);
            setMessage(t("Unable to reach devices."));
        } finally {
            setLoading(false);
        }
    }, [t, userId]);

    useEffect(() => {
        if (!open || !userId) return;
        setOwnId(getConnectDeviceId(userId));
        setLoading(true);
        void refresh();
        const interval = window.setInterval(() => { void refresh(); }, 10_000);
        return () => window.clearInterval(interval);
    }, [open, refresh, userId]);

    // Keep the source menu aligned with the short-lived server handoff state.
    // A completed, declined or expired offer must not leave a stale cancel action.
    useEffect(() => {
        const offer = pendingOffer;
        if (!offer || offer.ownerId !== userId) return;
        let active = true;
        let inFlight = false;

        const check = async () => {
            if (!active || inFlight) return;
            inFlight = true;
            try {
                const { handoff } = await api.getOutgoingConnectHandoff(offer.sourceDeviceId);
                if (!active) return;
                if (!handoff || handoff.id !== offer.id) {
                    setPendingOffer(current =>
                        current?.id === offer.id && current.ownerId === offer.ownerId ? null : current);
                    setMessage(t("Transfer is no longer active (completed, declined or expired)."));
                } else if (handoff.status === "started") {
                    setMessage(t("The other device is playing. The source is verifying the transfer."));
                }
            } catch {
                // Keep the cancel action available during a temporary API outage.
            } finally {
                inFlight = false;
            }
        };

        void check();
        const interval = window.setInterval(() => { void check(); }, 7_000);
        return () => {
            active = false;
            window.clearInterval(interval);
        };
    }, [pendingOffer, userId, t]);

    // Follow only the latest command, and never show another account's receipt.
    // A temporary network failure leaves the command unconfirmed, not "handled".
    useEffect(() => {
        const tracked = commandReceipt;
        if (!tracked || tracked.ownerId !== userId || tracked.status !== "queued") return;
        let active = true;
        let inFlight = false;
        // The command was sent just before this effect started following it.
        const sentAt = Date.now();
        const check = async () => {
            if (!active || inFlight) return;
            inFlight = true;
            try {
                const { command } = await api.getConnectCommandReceipt(tracked.id);
                if (active && command.id === tracked.id && command.deviceId === tracked.deviceId) {
                    setCommandReceipt(current =>
                        current?.id === tracked.id && current.ownerId === tracked.ownerId &&
                        current.status === "queued" && command.status !== "queued"
                            ? { ...current, status: command.status } : current);
                }
            } catch {
                if (active && Date.now() - sentAt > 25_000) {
                    setCommandReceipt(current =>
                        current?.id === tracked.id && current.ownerId === tracked.ownerId &&
                        current.status === "queued" ? { ...current, status: "expired" } : current);
                }
            } finally {
                inFlight = false;
            }
        };
        void check();
        const interval = window.setInterval(() => { void check(); }, 2_500);
        return () => {
            active = false;
            window.clearInterval(interval);
        };
    }, [commandReceipt, userId]);

    const canHandoff = playback.isPlaying && audio.playbackType === "track" &&
        audio.queue.length > 0 && audio.queue.length <= 50 &&
        audio.currentIndex >= 0 && audio.currentIndex < audio.queue.length &&
        audio.currentTrack?.id === audio.queue[audio.currentIndex]?.id;

    const offerHandoff = async (targetId: string) => {
        const sourceDeviceId = userId ? getConnectDeviceId(userId) : null;
        if (!canHandoff || !sourceDeviceId || sourceDeviceId === targetId || devicesOwnerId !== userId) return;
        setBusy(targetId);
        setMessage(null);
        try {
            const offered = await api.offerConnectHandoff({
                sourceDeviceId, targetDeviceId: targetId,
                trackIds: audio.queue.map(track => track.id),
                currentIndex: audio.currentIndex,
                positionSeconds: Math.min(Math.max(0, playback.getCurrentTime()),
                    Math.max(0, (audio.currentTrack?.duration ?? 0) - 0.5)),
            });
            setPendingOffer({ id: offered.id, sourceDeviceId, ownerId: userId! });
            setMessage(t("Transfer offered. Confirm playback on the other device."));
        } catch {
            setMessage(t("Transfer unavailable. Check both players are online and no other request is pending."));
        } finally {
            setBusy(null);
        }
    };

    const cancelHandoff = async () => {
        if (!pendingOffer || pendingOffer.ownerId !== userId) return;
        setBusy(pendingOffer.id);
        try {
            await api.updateConnectHandoff(pendingOffer.id, pendingOffer.sourceDeviceId, "cancelled");
            setPendingOffer(null);
            setMessage(t("Transfer cancelled."));
        } catch {
            setMessage(t("Cannot cancel; the transfer may have completed already."));
            setPendingOffer(null);
        } finally {
            setBusy(null);
        }
    };

    const send = async (id: string, type: ConnectCommandType) => {
        if (!userId || devicesOwnerId !== userId) return;
        setBusy(id);
        setMessage(null);
        setCommandReceipt(null);
        try {
            const sent = await api.sendConnectCommand(id, type);
            setCommandReceipt({
                id: sent.commandId, deviceId: id, ownerId: userId,
                status: "queued",
            });
        } catch {
            setMessage(t("Command failed. Refresh the device list."));
        } finally {
            setBusy(null);
        }
    };

    const canCast = audio.playbackType === "track" && audio.queue.length > 0 &&
        audio.currentIndex >= 0 && audio.currentIndex < audio.queue.length;

    const startCast = async () => {
        if (!canCast) return;
        setCastBusy(true);
        setMessage(null);
        try {
            const { ticket } = await api.getStreamTicket();
            const tracks = audio.queue.slice(audio.currentIndex, audio.currentIndex + CAST_QUEUE_LIMIT).map(track => {
                const format = castFormat(track.filePath);
                const urls = api.castUrls(ticket, track.id, format.quality, track.album?.coverArt);
                return {
                    url: urls.stream, contentType: format.contentType, imageUrl: urls.image,
                    title: track.displayTitle ?? track.title, artist: track.artist?.name ?? "", album: track.album?.title ?? "",
                };
            });
            const position = playback.isPlaying || playback.getCurrentTime() > 0 ? playback.getCurrentTime() : 0;
            const device = await castQueue(tracks, 0, position);
            controller?.pause();
            setMessage(`${t("Casting to")} ${device}`);
        } catch {
            setMessage(t("Casting did not start. Check that the Chromecast is on the same network."));
        } finally {
            setCastBusy(false);
        }
    };

    return (
        <div className="relative shrink-0">
            <button
                type="button"
                className={className || "inline-flex h-9 w-9 items-center justify-center rounded-lg text-[var(--text-secondary)] hover:text-[var(--color-brand)]"}
                aria-label="Kima Connect"
                title="Kima Connect"
                aria-expanded={open}
                onClick={() => setOpen(v => !v)}
            >
                <Cast size={18} aria-hidden="true" />
            </button>
            {open && userId && (
                <div
                    role="dialog"
                    aria-label="Kima Connect"
                    className={cn(
                        "z-[220] flex max-h-[min(560px,calc(100dvh-96px))] flex-col overflow-y-auto rounded-card border border-hairline-strong bg-surface-2 p-4 text-[var(--text-primary)] shadow-2xl",
                        // Phones: a sheet across the bottom (or below the top bar), never off the edge of the screen.
                        placement === "below"
                            ? "fixed inset-x-3 top-[calc(var(--topbar-h,56px)+var(--standalone-safe-area-top,0px)+8px)] sm:inset-x-auto sm:left-1/2 sm:w-[360px] sm:-translate-x-1/2"
                            : "fixed inset-x-3 bottom-[max(12px,env(safe-area-inset-bottom))] sm:absolute sm:inset-x-auto sm:bottom-full sm:right-0 sm:mb-3 sm:w-[360px]",
                    )}
                >
                    <div className="mb-3 flex items-start justify-between gap-2">
                        <div>
                            <h3 className="text-sm font-semibold">Kima Connect</h3>
                            <p className="mt-1 text-xs text-[var(--text-secondary)]">
                                {t("Control your other active Kima players.")}
                            </p>
                        </div>
                        <div className="flex items-center">
                            <button
                                type="button"
                                onClick={() => { setLoading(true); void refresh(); }}
                                aria-label={t("Refresh devices")}
                                title={t("Refresh")}
                                className="rounded-control p-1.5 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                            >
                                {loading ? <Loader2 size={15} className="animate-spin" /> : <RefreshCw size={15} />}
                            </button>
                            <button
                                type="button"
                                onClick={() => setOpen(false)}
                                aria-label={t("Close")}
                                className="rounded-control p-1.5 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                            >
                                <X size={15} />
                            </button>
                        </div>
                    </div>
                    {(devicesOwnerId === userId ? devices : []).length === 0 ? (
                        <p className="rounded-tile bg-surface-1 p-3 text-xs text-[var(--text-secondary)]">
                            {loading
                                ? t("Loading devices...")
                                : t("No active Kima players found.")}
                        </p>
                    ) : (
                        <ul className="max-h-60 space-y-2 overflow-y-auto">
                            {devicesOwnerId === userId && devices.map(device => {
                                const local = device.id === ownId;
                                return (
                                    <li key={device.id} className="rounded-tile border border-hairline bg-surface-1 p-3">
                                        <div className="flex items-center justify-between gap-2">
                                            <span className="truncate text-sm font-medium">{device.name}</span>
                                            <span className="shrink-0 text-[11px] font-medium text-brand-fg">
                                                {local ? t("This device")
                                                    : device.status === "playing" ? t("Playing")
                                                    : device.status === "paused" ? t("Paused")
                                                    : t("Ready")}
                                            </span>
                                        </div>
                                        {device.trackTitle && <p className="mt-1 truncate text-xs text-[var(--text-secondary)]" title={device.trackTitle}>{device.trackTitle}</p>}
                                        {!local && (
                                            <div className="mt-3 flex gap-2" aria-label={t("Remote controls")}>
                                                {([
                                                    ["previous", SkipBack, t("Previous track")],
                                                    ["pause", Pause, t("Pause")],
                                                    ["next", SkipForward, t("Next track")],
                                                ] as const).map(([type, Icon, label]) => (
                                                    <button
                                                        key={type}
                                                        type="button"
                                                        title={label}
                                                        aria-label={label + " - " + device.name}
                                                        disabled={busy !== null || device.status !== "playing"}
                                                        onClick={() => { void send(device.id, type); }}
                                                        className="flex flex-1 items-center justify-center rounded-control border border-hairline py-2 text-[var(--text-secondary)] hover:border-hairline-strong hover:text-[var(--text-primary)] disabled:opacity-40"
                                                    >
                                                        <Icon size={16} aria-hidden="true" />
                                                    </button>
                                                ))}
                                            </div>
                                        )}
                                        {!local && (
                                            <button
                                                type="button"
                                                onClick={() => { void offerHandoff(device.id); }}
                                                disabled={busy !== null || !canHandoff}
                                                title={t("Offer playback transfer to this device")}
                                                className="mt-2 flex w-full items-center justify-center gap-2 rounded-control bg-brand-tint px-2 py-2 text-xs font-semibold text-brand-fg hover:brightness-110 disabled:opacity-40"
                                            >
                                                <ArrowRightLeft size={15} aria-hidden="true" />
                                                {t("Transfer playback here")}
                                            </button>
                                        )}
                                    </li>
                                );
                            })}
                        </ul>
                    )}
                    {audio.queue.length > 50 && playback.isPlaying && (
                        <p className="mt-3 text-[11px] text-[var(--text-secondary)]">
                            {t("Transfer currently supports queues of up to 50 tracks.")}
                        </p>
                    )}
                    {pendingOffer?.ownerId === userId && (
                        <button type="button" onClick={() => { void cancelHandoff(); }} disabled={busy !== null}
                            className="mt-3 w-full rounded-control border border-hairline px-3 py-2 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-40">
                            {t("Cancel pending transfer")}
                        </button>
                    )}
                    {commandReceipt?.ownerId === userId && (
                        <p role="status" data-testid="connect-command-status" className="mt-3 text-xs text-[var(--text-secondary)]">
                            {commandReceipt.status === "queued"
                                ? t("Command queued; awaiting browser receipt.")
                                : commandReceipt.status === "handled"
                                  ? t("Browser handled the command. Playback outcome is not guaranteed.")
                                  : commandReceipt.status === "ignored"
                                    ? t("Browser ignored the command: player was not active.")
                                    : t("Not confirmed within 20 seconds; device may be offline or command replaced.")}
                        </p>
                    )}
                    {isCastCapableBrowser() && (
                        <section aria-label="Chromecast" data-cast-section className="mt-4 border-t border-hairline pt-4">
                            <h4 className="flex items-center gap-2 text-sm font-semibold"><Tv size={15} aria-hidden="true" />Chromecast</h4>
                            {cast.status === "connected" ? (
                                <div className="mt-2 rounded-tile border border-hairline bg-surface-1 p-3">
                                    <p className="text-xs text-brand-fg">{t("Casting to")} {cast.deviceName}</p>
                                    {cast.title && <p className="mt-1 truncate text-sm font-medium" title={cast.title}>{cast.title}</p>}
                                    <div className="mt-3 flex gap-2" aria-label={t("Chromecast controls")}>
                                        <button type="button" onClick={() => castSkip("previous")} aria-label={t("Previous track")} title={t("Previous track")}
                                            className="flex flex-1 items-center justify-center rounded-control border border-hairline py-2 text-[var(--text-secondary)] hover:text-[var(--text-primary)]">
                                            <SkipBack size={16} aria-hidden="true" /></button>
                                        <button type="button" onClick={castPlayOrPause} aria-label={t(cast.paused ? "Play" : "Pause")} title={t(cast.paused ? "Play" : "Pause")}
                                            className="flex flex-1 items-center justify-center rounded-control border border-hairline py-2 text-[var(--text-secondary)] hover:text-[var(--text-primary)]">
                                            {cast.paused ? <Play size={16} aria-hidden="true" /> : <Pause size={16} aria-hidden="true" />}</button>
                                        <button type="button" onClick={() => castSkip("next")} aria-label={t("Next track")} title={t("Next track")}
                                            className="flex flex-1 items-center justify-center rounded-control border border-hairline py-2 text-[var(--text-secondary)] hover:text-[var(--text-primary)]">
                                            <SkipForward size={16} aria-hidden="true" /></button>
                                    </div>
                                    <button type="button" onClick={stopCasting}
                                        className="mt-2 flex w-full items-center justify-center gap-2 rounded-control border border-hairline px-3 py-2 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)]">
                                        <Square size={13} aria-hidden="true" />{t("Stop casting")}</button>
                                </div>
                            ) : cast.status === "unsupported" ? (
                                <p className="mt-2 text-xs text-[var(--text-secondary)]">{t("Casting is not available in this browser.")}</p>
                            ) : (
                                <>
                                    <button type="button" onClick={() => { void startCast(); }}
                                        disabled={!canCast || castBusy || cast.status === "loading" || cast.status === "connecting"}
                                        className="mt-2 flex w-full items-center justify-center gap-2 rounded-control bg-brand-tint px-3 py-2.5 text-sm font-semibold text-brand-fg hover:brightness-110 disabled:opacity-40">
                                        {castBusy || cast.status === "loading" || cast.status === "connecting"
                                            ? <Loader2 size={15} className="animate-spin" aria-hidden="true" />
                                            : <Cast size={15} aria-hidden="true" />}
                                        {t("Cast to a Chromecast")}
                                    </button>
                                    <p className="mt-2 text-[11px] text-[var(--text-muted)]">
                                        {!canCast ? t("Play a song first; podcasts and audiobooks cannot be cast yet.")
                                            : cast.status === "no-devices" ? t("No Chromecast found yet. It must be on the same network as this device.")
                                            : t("Plays your queue on the Chromecast from the current song.")}
                                    </p>
                                </>
                            )}
                        </section>
                    )}
                    {message && <p role="status" className="mt-3 text-xs text-[var(--text-secondary)]">{message}</p>}
                    <p className="mt-3 text-[11px] text-[var(--text-muted)]">
                        {t("Your account's devices only. Transfer requires confirmation on the receiving device.")}
                    </p>
                </div>
            )}
        </div>
    );
}
