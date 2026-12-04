"use client";

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { QRCodeSVG } from "qrcode.react";
import { Check, ChevronDown, ChevronUp, Copy, PartyPopper, RefreshCw, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { CachedImage } from "@/components/ui/CachedImage";
import { api } from "@/lib/api";
import { copyText } from "@/lib/clipboard";
import { useLanguage } from "@/lib/i18n/language-context";
import {
    PARTY_CHANGED_EVENT,
    buildJoinUrl,
    isPartyToken,
    partyTokenStorageKey,
    requestStatusLabel,
    requestStatusTone,
} from "@/lib/party";
import { partyApi, type HostPartyRequest } from "./partyApi";
import { intlLocale } from "@/lib/i18n/locales";

const HOURS = Array.from({ length: 12 }, (_, i) => i + 1);
const PER_GUEST = Array.from({ length: 10 }, (_, i) => i + 1);
const TOKEN_EVENT = "kima-party-token-stored";

function readToken(partyId: string): string | null {
    try {
        const value = window.sessionStorage.getItem(partyTokenStorageKey(partyId));
        return isPartyToken(value) ? value : null;
    } catch {
        return null;
    }
}

function storeToken(partyId: string, token: string) {
    try {
        window.sessionStorage.setItem(partyTokenStorageKey(partyId), token);
    } catch {
        // Storage refused: the link shows until this panel unmounts.
    }
    window.dispatchEvent(new Event(TOKEN_EVENT));
}

const subscribeToken = (listener: () => void) => {
    window.addEventListener(TOKEN_EVENT, listener);
    return () => window.removeEventListener(TOKEN_EVENT, listener);
};

/** The host's party controls (Queue page and the Studio Party tile): start, QR link,
 * live requests, end. `embedded` drops the outer card for a Studio tile and opens it. */
export function PartyPanel({ embedded = false }: { embedded?: boolean } = {}) {
    const { t, locale } = useLanguage();
    const queryClient = useQueryClient();
    const [open, setOpen] = useState(embedded);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [copied, setCopied] = useState(false);
    const [confirm, setConfirm] = useState<"rotate" | "close" | null>(null);
    // Fallback when sessionStorage is unavailable.
    const [memoryToken, setMemoryToken] = useState<{ partyId: string; token: string } | null>(null);
    const [form, setForm] = useState({ name: "", requireApproval: true, hours: 4, maxPendingPerGuest: 3 });

    const { data } = useQuery({
        queryKey: ["party", "current"],
        queryFn: () => partyApi.current(),
        refetchInterval: (query) => (query.state.data?.party ? 15_000 : false),
    });
    const party = data?.party ?? null;
    const requests = useMemo(() => data?.requests ?? [], [data]);

    const storedToken = useSyncExternalStore(
        subscribeToken,
        () => (party ? readToken(party.id) : null),
        () => null,
    );
    const token = storedToken ?? (memoryToken && memoryToken.partyId === party?.id ? memoryToken.token : null);
    const joinUrl = useMemo(() => {
        if (!token || typeof window === "undefined") return null;
        try {
            return buildJoinUrl(window.location.origin, token);
        } catch {
            return null;
        }
    }, [token]);

    // A party that starts or is found running opens the panel once, so pending
    // requests are seen; collapsing it afterwards sticks.
    const partyId = party?.id ?? null;
    useEffect(() => {
        // eslint-disable-next-line react-hooks/set-state-in-effect
        if (partyId) setOpen(true);
    }, [partyId]);

    useEffect(() => {
        const refresh = () => void queryClient.invalidateQueries({ queryKey: ["party", "current"] });
        window.addEventListener(PARTY_CHANGED_EVENT, refresh);
        return () => window.removeEventListener(PARTY_CHANGED_EVENT, refresh);
    }, [queryClient]);

    const refresh = useCallback(() => queryClient.invalidateQueries({ queryKey: ["party", "current"] }), [queryClient]);

    const run = useCallback(
        async (action: () => Promise<unknown>) => {
            setBusy(true);
            setError(null);
            try {
                await action();
            } catch (e) {
                setError(e instanceof Error && e.message ? e.message : t("Something went wrong. Try again."));
            } finally {
                setBusy(false);
                void refresh();
            }
        },
        [refresh, t],
    );

    const keepToken = (partyId: string, minted: string) => {
        storeToken(partyId, minted);
        setMemoryToken({ partyId, token: minted });
        window.dispatchEvent(new Event(PARTY_CHANGED_EVENT));
    };

    const start = () =>
        run(async () => {
            const created = await partyApi.start({
                name: form.name.trim() || null,
                requireApproval: form.requireApproval,
                hours: form.hours,
                maxPendingPerGuest: form.maxPendingPerGuest,
            });
            keepToken(created.id, created.token);
        });

    const rotate = () =>
        party &&
        run(async () => {
            const minted = await partyApi.rotate(party.id);
            keepToken(minted.id, minted.token);
        });

    const pending = requests.filter((r) => r.status === "PENDING");
    const history = requests.filter((r) => r.status !== "PENDING").slice(0, 30);
    const time = (iso: string) =>
        new Date(iso).toLocaleTimeString(intlLocale(locale, "en-GB"), { hour: "2-digit", minute: "2-digit" });

    return (
        <section className={embedded ? "-mx-4" : "mb-4 rounded-xl border border-white/10 bg-[var(--bg-secondary)]"} aria-labelledby="party-panel-title">
            <button
                type="button"
                onClick={() => setOpen((v) => !v)}
                aria-expanded={open}
                className="flex w-full items-center justify-between gap-3 p-4 text-left"
            >
                <span className="flex items-center gap-3">
                    <PartyPopper className="h-5 w-5 text-brand" aria-hidden />
                    <span>
                        <span id="party-panel-title" className="block font-semibold text-[var(--text-primary)]">
                            {t("Party mode")}
                        </span>
                        <span className="block text-sm text-[var(--text-secondary)]">
                            {party
                                ? pending.length > 0
                                    ? `${pending.length} ${t("requests waiting")}`
                                    : t("Party is running")
                                : t("Let guests request songs from your library with a QR code")}
                        </span>
                    </span>
                </span>
                {open ? <ChevronUp className="h-5 w-5" aria-hidden /> : <ChevronDown className="h-5 w-5" aria-hidden />}
            </button>

            {open && (
                <div className="border-t border-white/10 p-4">
                    {error && (
                        <p role="alert" className="mb-3 text-sm text-red-400">
                            {error}
                        </p>
                    )}

                    {!party && (
                        <form
                            className="grid gap-4 sm:grid-cols-2"
                            onSubmit={(e) => {
                                e.preventDefault();
                                void start();
                            }}
                        >
                            <p className="text-sm text-[var(--text-secondary)] sm:col-span-2">
                                {t("Guests search your library on their phone and request songs. Music only plays on this device; guests never stream audio.")}
                            </p>
                            <label className="flex flex-col gap-1 text-sm sm:col-span-2">
                                <span>{t("Party name (optional)")}</span>
                                <input
                                    value={form.name}
                                    maxLength={60}
                                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                                    className="rounded-lg border border-white/10 bg-[var(--bg-primary)] px-3 py-2"
                                />
                            </label>
                            <label className="flex items-center gap-2 text-sm sm:col-span-2">
                                <input
                                    type="checkbox"
                                    checked={form.requireApproval}
                                    onChange={(e) => setForm({ ...form, requireApproval: e.target.checked })}
                                />
                                <span>{t("Approve each request before it is queued")}</span>
                            </label>
                            <label className="flex flex-col gap-1 text-sm">
                                <span>{t("Party length")}</span>
                                <select
                                    value={form.hours}
                                    onChange={(e) => setForm({ ...form, hours: Number(e.target.value) })}
                                    className="rounded-lg border border-white/10 bg-[var(--bg-primary)] px-3 py-2"
                                >
                                    {HOURS.map((h) => (
                                        <option key={h} value={h}>
                                            {h} {t(h === 1 ? "hour" : "hours")}
                                        </option>
                                    ))}
                                </select>
                            </label>
                            <label className="flex flex-col gap-1 text-sm">
                                <span>{t("Open requests per guest")}</span>
                                <select
                                    value={form.maxPendingPerGuest}
                                    onChange={(e) => setForm({ ...form, maxPendingPerGuest: Number(e.target.value) })}
                                    className="rounded-lg border border-white/10 bg-[var(--bg-primary)] px-3 py-2"
                                >
                                    {PER_GUEST.map((n) => (
                                        <option key={n} value={n}>
                                            {n}
                                        </option>
                                    ))}
                                </select>
                            </label>
                            <div className="sm:col-span-2">
                                <Button type="submit" variant="primary" disabled={busy} isLoading={busy}>
                                    {t("Start party")}
                                </Button>
                            </div>
                        </form>
                    )}

                    {party && (
                        <div className="grid gap-6 lg:grid-cols-[auto_1fr]">
                            <div className="flex flex-col items-center gap-3">
                                {joinUrl ? (
                                    <>
                                        <div className="rounded-xl bg-white p-3">
                                            <QRCodeSVG value={joinUrl} size={220} level="M" aria-label={t("Party QR code")} />
                                        </div>
                                        <div className="flex max-w-[260px] items-center gap-2">
                                            <code className="truncate text-xs text-[var(--text-secondary)]" title={joinUrl}>
                                                {joinUrl}
                                            </code>
                                            <Button
                                                size="sm"
                                                variant="ghost"
                                                aria-label={t("Copy party link")}
                                                onClick={async () => {
                                                    if (await copyText(joinUrl)) {
                                                        setCopied(true);
                                                        window.setTimeout(() => setCopied(false), 2000);
                                                    }
                                                }}
                                            >
                                                {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                                            </Button>
                                        </div>
                                    </>
                                ) : (
                                    <div className="max-w-[260px] text-center text-sm text-[var(--text-secondary)]">
                                        <p className="mb-3">{t("The party link is shown only on the device that made it. Make a new link to show the QR code here; the old link stops working.")}</p>
                                        <Button size="sm" variant="secondary" disabled={busy} onClick={() => void rotate()}>
                                            <RefreshCw className="mr-2 h-4 w-4" aria-hidden />
                                            {t("Make a new link")}
                                        </Button>
                                    </div>
                                )}
                            </div>

                            <div className="min-w-0">
                                <div className="mb-4 flex flex-wrap items-center gap-3 text-sm text-[var(--text-secondary)]">
                                    {party.name && <span className="font-semibold text-[var(--text-primary)]">{party.name}</span>}
                                    <span>
                                        {t("Ends at")} {time(party.expiresAt)}
                                    </span>
                                    <label className="flex items-center gap-2">
                                        <input
                                            type="checkbox"
                                            checked={party.requireApproval}
                                            disabled={busy}
                                            onChange={(e) => void run(() => partyApi.update(party.id, { requireApproval: e.target.checked }))}
                                        />
                                        <span>{t("Approve each request before it is queued")}</span>
                                    </label>
                                </div>

                                <h3 className="mb-2 text-sm font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
                                    {t("Waiting for you")} ({pending.length})
                                </h3>
                                {pending.length === 0 ? (
                                    <p className="mb-4 text-sm text-[var(--text-secondary)]">{t("No requests yet")}</p>
                                ) : (
                                    <ul className="mb-4 flex flex-col gap-2">
                                        {pending.map((r) => (
                                            <RequestRow key={r.id} request={r}>
                                                <Button
                                                    size="sm"
                                                    variant="primary"
                                                    disabled={busy}
                                                    aria-label={`${t("Accept")}: ${r.track.title}`}
                                                    onClick={() => void run(() => partyApi.accept(party.id, r.id))}
                                                >
                                                    <Check className="h-4 w-4" aria-hidden />
                                                    <span className="ml-1 hidden sm:inline">{t("Accept")}</span>
                                                </Button>
                                                <Button
                                                    size="sm"
                                                    variant="ghost"
                                                    disabled={busy}
                                                    aria-label={`${t("Decline")}: ${r.track.title}`}
                                                    onClick={() => void run(() => partyApi.decline(party.id, r.id))}
                                                >
                                                    <X className="h-4 w-4" aria-hidden />
                                                    <span className="ml-1 hidden sm:inline">{t("Decline")}</span>
                                                </Button>
                                            </RequestRow>
                                        ))}
                                    </ul>
                                )}

                                {history.length > 0 && (
                                    <>
                                        <h3 className="mb-2 text-sm font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
                                            {t("Handled requests")}
                                        </h3>
                                        <ul className="mb-4 flex flex-col gap-2">
                                            {history.map((r) => (
                                                <RequestRow key={r.id} request={r}>
                                                    <StatusChip status={r.status} />
                                                </RequestRow>
                                            ))}
                                        </ul>
                                    </>
                                )}

                                <div className="flex flex-wrap gap-2">
                                    <Button size="sm" variant="secondary" disabled={busy} onClick={() => setConfirm("rotate")}>
                                        <RefreshCw className="mr-2 h-4 w-4" aria-hidden />
                                        {t("Make a new link")}
                                    </Button>
                                    <Button size="sm" variant="danger" disabled={busy} onClick={() => setConfirm("close")}>
                                        {t("End party")}
                                    </Button>
                                </div>
                            </div>
                        </div>
                    )}
                </div>
            )}

            <ConfirmDialog
                isOpen={confirm === "rotate"}
                onClose={() => setConfirm(null)}
                onConfirm={() => {
                    setConfirm(null);
                    void rotate();
                }}
                title={t("Make a new party link?")}
                message={t("The current link and QR code stop working. Guests need the new code.")}
                confirmText={t("Make a new link")}
                variant="warning"
            />
            <ConfirmDialog
                isOpen={confirm === "close"}
                onClose={() => setConfirm(null)}
                onConfirm={() => {
                    setConfirm(null);
                    if (party) void run(() => partyApi.close(party.id));
                }}
                title={t("End the party?")}
                message={t("Guests can no longer search or request songs. Songs already in your queue stay there.")}
                confirmText={t("End party")}
                variant="danger"
            />
        </section>
    );
}

function StatusChip({ status }: { status: HostPartyRequest["status"] }) {
    const { t } = useLanguage();
    const tone = requestStatusTone(status);
    const color = tone === "ok" ? "text-emerald-400" : tone === "declined" ? "text-red-400" : "text-amber-300";
    return <span className={`text-xs ${color}`}>{t(requestStatusLabel(status, "host"))}</span>;
}

function RequestRow({ request, children }: { request: HostPartyRequest; children: React.ReactNode }) {
    const { t } = useLanguage();
    const cover = request.track.coverUrl ? api.getCoverArtUrl(request.track.coverUrl, 96) : null;
    return (
        <li className="flex items-center gap-3 rounded-lg bg-white/[0.03] p-2">
            <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded bg-white/5">
                {cover && <CachedImage src={cover} alt="" fill sizes="40px" className="object-cover" />}
            </div>
            <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-[var(--text-primary)]">{request.track.title}</p>
                <p className="truncate text-xs text-[var(--text-secondary)]">
                    {request.track.artist}
                    {" · "}
                    {request.guestName ? `${t("requested by")} ${request.guestName}` : t("requested by a guest")}
                </p>
            </div>
            <div className="flex shrink-0 items-center gap-1">{children}</div>
        </li>
    );
}
