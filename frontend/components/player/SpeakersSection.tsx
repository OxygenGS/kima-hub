"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, Plus, RefreshCw, Speaker, Trash2 } from "lucide-react";
import { type CastRepeat, api, type CastDevice } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { useLanguage } from "@/lib/i18n/language-context";
import { setCastStatus, useServerCast } from "@/lib/server-cast";
import { CastControls } from "./CastControls";
import { cn } from "@/lib/cn";

export interface CastQueue {
    trackIds: string[];
    startIndex: number;
    position: number;
    /** How the queue repeats here, so the speaker repeats the same way. */
    repeat?: CastRepeat;
}

/**
 * Speakers and TVs with Google Cast (Chromecast built-in), driven by the Kima server. Choosing one hands the
 * queue to the server, which plays it on the speaker; this device then only controls it.
 */
export function SpeakersSection({ open, getQueue, onCastStarted, className }: {
    open: boolean;
    /** Replaces the default top divider, for when the section is the whole menu. */
    className?: string;
    /** The queue to cast from the current song, or null when there is nothing castable. */
    getQueue: () => CastQueue | null;
    onCastStarted: () => void;
}) {
    const { t } = useLanguage();
    const { user } = useAuth();
    const isAdmin = user?.role === "admin";
    const status = useServerCast(open);
    const [devices, setDevices] = useState<CastDevice[] | null>(null);
    const [searching, setSearching] = useState(false);
    const [starting, setStarting] = useState<string | null>(null);
    const [message, setMessage] = useState<string | null>(null);
    const [address, setAddress] = useState("");
    const [adding, setAdding] = useState(false);

    const load = useCallback(async (refresh: boolean) => {
        setSearching(true);
        try {
            setDevices((await api.getCastDevices(refresh)).devices);
        } catch {
            setDevices([]);
            setMessage(t("Could not load speakers."));
        } finally {
            setSearching(false);
        }
    }, [t]);

    useEffect(() => {
        if (!open) return;
        // Deferred so opening the menu renders first; the list fills in when the server answers.
        const id = window.setTimeout(() => { void load(false); }, 0);
        return () => window.clearTimeout(id);
    }, [open, load]);

    const castTo = async (device: CastDevice) => {
        const queue = getQueue();
        if (!queue) {
            setMessage(t("Play a song first; podcasts and audiobooks cannot be cast yet."));
            return;
        }
        setStarting(device.id);
        setMessage(null);
        try {
            const next = await api.startCast({ deviceId: device.id, ...queue, mediaBase: api.castMediaBase() });
            setCastStatus(next);
            onCastStarted();
        } catch (err) {
            setMessage(err instanceof Error && err.message ? err.message : t("Casting did not start."));
        } finally {
            setStarting(null);
        }
    };

    const add = async (event: React.FormEvent) => {
        event.preventDefault();
        if (!address.trim()) return;
        setAdding(true);
        setMessage(null);
        try {
            const { device } = await api.addCastDevice(address.trim());
            setAddress("");
            setDevices((current) => [device, ...(current ?? []).filter((d) => d.host !== device.host)]);
        } catch (err) {
            setMessage(err instanceof Error && err.message ? err.message : t("This speaker could not be added"));
        } finally {
            setAdding(false);
        }
    };

    const remove = async (device: CastDevice) => {
        try {
            await api.removeCastDevice(device.id);
            setDevices((current) => (current ?? []).filter((d) => d.id !== device.id));
        } catch {
            setMessage(t("This speaker could not be removed"));
        }
    };

    const activeId = status?.active ? status.device?.id : null;

    return (
        <section aria-label={t("Speakers and TVs")} data-cast-section className={className ?? "mt-4 border-t border-hairline pt-4"}>
            <div className="flex items-center justify-between gap-2">
                <h4 className="flex items-center gap-2 text-sm font-semibold"><Speaker size={15} aria-hidden="true" />{t("Speakers and TVs")}</h4>
                <button type="button" onClick={() => void load(true)} disabled={searching}
                    aria-label={t("Search for speakers")} title={t("Search for speakers")}
                    className="rounded-control p-1.5 text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-40">
                    {searching ? <Loader2 size={15} className="animate-spin" aria-hidden="true" /> : <RefreshCw size={15} aria-hidden="true" />}
                </button>
            </div>

            {status?.active && status.device && (
                <div className="mt-2 rounded-tile border border-hairline bg-surface-1 p-3" data-cast-now-playing>
                    <p className="text-xs font-medium text-brand-fg">{t("Playing on")} {status.device.name}</p>
                    {status.track && (
                        <p className="mt-1 truncate text-sm font-medium" title={`${status.track.title} · ${status.track.artist}`}>
                            {status.track.title} <span className="text-[var(--text-secondary)]">· {status.track.artist}</span>
                        </p>
                    )}
                    <div className="mt-2"><CastControls status={status} /></div>
                </div>
            )}
            {!status?.active && status?.error && <p role="status" className="mt-2 text-xs text-[var(--text-secondary)]">{status.error}</p>}

            <ul className="mt-2 space-y-1.5">
                {(devices ?? []).map((device) => (
                    <li key={device.id} className="flex items-center gap-2">
                        <button type="button" onClick={() => void castTo(device)} disabled={!!starting}
                            className={cn(
                                "flex min-w-0 flex-1 items-center gap-2 rounded-control border px-3 py-2.5 text-left text-sm transition-colors disabled:opacity-50",
                                activeId === device.id ? "border-[var(--brand)] bg-brand-tint text-brand-fg" : "border-hairline hover:border-hairline-strong",
                            )}>
                            {starting === device.id ? <Loader2 size={15} className="shrink-0 animate-spin" aria-hidden="true" /> : <Speaker size={15} className="shrink-0" aria-hidden="true" />}
                            <span className="min-w-0 flex-1">
                                <span className="block truncate font-medium">{device.name}</span>
                                {device.model && <span className="block truncate text-[11px] text-[var(--text-muted)]">{device.model}</span>}
                            </span>
                            <span className="shrink-0 text-[11px] text-[var(--text-muted)]">{activeId === device.id ? t("Playing") : t("Play here")}</span>
                        </button>
                        {isAdmin && device.source === "added" && (
                            <button type="button" onClick={() => void remove(device)} aria-label={`${t("Remove speaker")} - ${device.name}`}
                                title={t("Remove speaker")} className="rounded-control p-2 text-[var(--text-muted)] hover:text-[var(--text-primary)]">
                                <Trash2 size={14} aria-hidden="true" />
                            </button>
                        )}
                    </li>
                ))}
            </ul>
            {searching && !devices?.length && (
                <p className="mt-2 flex items-center gap-2 text-xs text-[var(--text-secondary)]">
                    <Loader2 size={13} className="animate-spin" aria-hidden="true" />{t("Looking for speakers on your network…")}
                </p>
            )}
            {devices && devices.length === 0 && !searching && (
                <p className="mt-2 text-xs text-[var(--text-secondary)]">
                    {t("No speakers found. Check that the speaker is on and on the same network as this device.")}
                </p>
            )}

            {isAdmin && (
                <details className="mt-3 text-[11px] text-[var(--text-muted)]" data-add-speaker>
                <summary className="cursor-pointer select-none hover:text-[var(--text-secondary)]">{t("Speaker not listed?")}</summary>
                <form onSubmit={(e) => void add(e)} className="mt-2">
                    <label htmlFor="cast-address" className="text-[11px] text-[var(--text-muted)]">{t("Add a speaker by IP address")}</label>
                    <div className="mt-1 flex gap-2">
                        <input id="cast-address" value={address} onChange={(e) => setAddress(e.target.value)} inputMode="decimal"
                            placeholder="192.168.1.50" autoComplete="off" spellCheck={false} maxLength={253}
                            className="min-w-0 flex-1 rounded-control border border-hairline bg-surface-1 px-3 py-2 text-sm outline-none focus:border-hairline-strong" />
                        <button type="submit" disabled={adding || !address.trim()} aria-label={t("Add speaker")}
                            className="flex items-center gap-1 rounded-control bg-brand-tint px-3 py-2 text-xs font-semibold text-brand-fg disabled:opacity-40">
                            {adding ? <Loader2 size={14} className="animate-spin" aria-hidden="true" /> : <Plus size={14} aria-hidden="true" />}{t("Add")}
                        </button>
                    </div>
                    <p className="mt-1 text-[11px] text-[var(--text-muted)]">{t("The Google Home app shows it under the speaker's settings, Device information.")}</p>
                </form>
                </details>
            )}
            {message && <p role="status" className="mt-2 text-xs text-[var(--text-secondary)]">{message}</p>}
        </section>
    );
}
