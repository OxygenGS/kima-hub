"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { Check, Clock, Music, PartyPopper, Plus, Search, X } from "lucide-react";
import { CachedImage } from "@/components/ui/CachedImage";
import { GradientSpinner } from "@/components/ui/GradientSpinner";
import { formatTime } from "@/lib/format";
import { hasStoredLocalePreference, useLanguage } from "@/lib/i18n/language-context";
import { LOCALES } from "@/lib/i18n/locales";
import {
    type JoinProblem,
    type PartyRequestStatus,
    joinProblem,
    joinProblemMessage,
    normalizeGuestQuery,
    pickBrowserLocale,
    requestStatusLabel,
    requestStatusTone,
} from "@/lib/party";

interface GuestParty {
    name: string | null;
    hostName: string;
    requireApproval: boolean;
    maxPendingPerGuest: number;
    expiresAt: string;
    yourRequests: { id: string; status: PartyRequestStatus; track: { title: string; artist: string; album: string } }[];
}

interface GuestTrack {
    id: string;
    title: string;
    artist: string;
    album: string;
    duration: number;
    coverPath: string | null;
}

const POLL_MS = 10_000;
const NAME_KEY = "kima-party-guest-name";

class GuestCallError extends Error {
    constructor(readonly problem: JoinProblem) {
        super(problem);
    }
}

/** Plain fetch, never the app's API client: guests have no account and must not be sent to /login. */
async function guestFetch<T>(path: string, init?: RequestInit): Promise<T> {
    const res = await fetch(path, {
        ...init,
        credentials: "same-origin",
        cache: "no-store",
        headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
    });
    if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { code?: string };
        throw new GuestCallError(joinProblem(res.status, body.code));
    }
    return (await res.json()) as T;
}

const problemOf = (error: unknown): JoinProblem => (error instanceof GuestCallError ? error.problem : "generic");

function readName(): string {
    try {
        return window.localStorage.getItem(NAME_KEY) ?? "";
    } catch {
        return "";
    }
}

export default function PartyGuestClient() {
    const params = useParams<{ token: string }>();
    const token = typeof params?.token === "string" ? params.token : "";
    const base = `/api/party/join/${encodeURIComponent(token)}`;
    const { t, locale, setLocale } = useLanguage();

    const [party, setParty] = useState<GuestParty | null>(null);
    const [fatal, setFatal] = useState<JoinProblem | null>(null);
    const [loading, setLoading] = useState(true);
    const [query, setQuery] = useState("");
    const [results, setResults] = useState<GuestTrack[]>([]);
    const [searching, setSearching] = useState(false);
    const [searchProblem, setSearchProblem] = useState<JoinProblem | null>(null);
    const [notice, setNotice] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
    const [requested, setRequested] = useState<Record<string, "sending" | "sent">>({});
    const [guestName, setGuestName] = useState("");
    const searchSeq = useRef(0);

    // Pick English or Dutch from the browser the first time; a choice made with the switch wins after that.
    useEffect(() => {
        if (!hasStoredLocalePreference()) setLocale(pickBrowserLocale(navigator.languages ?? [navigator.language]), { automatic: true });
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setGuestName(readName());
    }, [setLocale]);

    const load = useCallback(async () => {
        try {
            const data = await guestFetch<GuestParty>(base);
            setParty(data);
            setFatal(null);
        } catch (error) {
            const problem = problemOf(error);
            // A transient failure keeps the page usable; a dead link replaces it.
            if (problem === "not-found" || problem === "ended") setFatal(problem);
        } finally {
            setLoading(false);
        }
    }, [base]);

    useEffect(() => {
        // eslint-disable-next-line react-hooks/set-state-in-effect
        void load();
        const timer = window.setInterval(() => {
            if (document.visibilityState === "visible") void load();
        }, POLL_MS);
        const onVisible = () => {
            if (document.visibilityState === "visible") void load();
        };
        document.addEventListener("visibilitychange", onVisible);
        return () => {
            window.clearInterval(timer);
            document.removeEventListener("visibilitychange", onVisible);
        };
    }, [load]);

    // Debounced search; only the latest answer is shown.
    useEffect(() => {
        const q = normalizeGuestQuery(query);
        const seq = ++searchSeq.current;
        if (!q) {
            // eslint-disable-next-line react-hooks/set-state-in-effect
            setResults([]);
            setSearchProblem(null);
            setSearching(false);
            return;
        }
        setSearching(true);
        const handle = window.setTimeout(async () => {
            try {
                const data = await guestFetch<{ tracks: GuestTrack[] }>(`${base}/search?q=${encodeURIComponent(q)}`);
                if (seq !== searchSeq.current) return;
                setResults(data.tracks);
                setSearchProblem(null);
            } catch (error) {
                if (seq !== searchSeq.current) return;
                const problem = problemOf(error);
                if (problem === "ended" || problem === "not-found") setFatal(problem);
                setSearchProblem(problem);
            } finally {
                if (seq === searchSeq.current) setSearching(false);
            }
        }, 350);
        return () => window.clearTimeout(handle);
    }, [query, base]);

    const request = async (track: GuestTrack) => {
        setRequested((r) => ({ ...r, [track.id]: "sending" }));
        setNotice(null);
        try {
            const name = guestName.trim();
            try {
                window.localStorage.setItem(NAME_KEY, name);
            } catch {
                // Not remembered; still sent with this request.
            }
            const result = await guestFetch<{ id: string; status: PartyRequestStatus }>(`${base}/requests`, {
                method: "POST",
                body: JSON.stringify({ trackId: track.id, guestName: name || undefined }),
            });
            setRequested((r) => ({ ...r, [track.id]: "sent" }));
            setNotice({
                tone: "ok",
                text: `${track.title}: ${t(result.status === "PENDING" ? "Request sent to the host" : "Added to the queue")}`,
            });
            void load();
        } catch (error) {
            const problem = problemOf(error);
            setRequested((r) => {
                const next = { ...r };
                delete next[track.id];
                return next;
            });
            if (problem === "ended" || problem === "not-found") setFatal(problem);
            setNotice({ tone: "error", text: t(joinProblemMessage(problem)) });
        }
    };

    const languageSwitch = (
        <div className="flex gap-1 rounded-full bg-white/5 p-1 text-xs" role="group" aria-label={t("Language")}>
            {LOCALES.map((code) => (
                <button
                    key={code}
                    type="button"
                    onClick={() => setLocale(code)}
                    aria-pressed={locale === code}
                    className={`rounded-full px-3 py-1 font-semibold ${locale === code ? "bg-white text-black" : "text-white/70"}`}
                >
                    {code.toUpperCase()}
                </button>
            ))}
        </div>
    );

    if (loading) {
        return (
            <main className="flex min-h-screen items-center justify-center bg-[var(--bg-primary)]">
                <GradientSpinner size="lg" />
            </main>
        );
    }

    if (fatal || !party) {
        return (
            <main className="flex min-h-screen flex-col items-center justify-center gap-4 bg-[var(--bg-primary)] px-6 text-center text-[var(--text-primary)]">
                <div className="absolute right-4 top-4">{languageSwitch}</div>
                <PartyPopper className="h-12 w-12 text-white/20" aria-hidden />
                <h1 className="text-xl font-semibold">{t(joinProblemMessage(fatal ?? "generic"))}</h1>
                {fatal === "ended" && <p className="text-sm text-[var(--text-secondary)]">{t("Thanks for joining. Ask the host for a new code if the party goes on.")}</p>}
                {!fatal && (
                    <button type="button" className="rounded-full bg-white px-5 py-2 text-sm font-semibold text-black" onClick={() => void load()}>
                        {t("Try again")}
                    </button>
                )}
            </main>
        );
    }

    return (
        <main className="min-h-screen bg-[var(--bg-primary)] pb-16 text-[var(--text-primary)]">
            <header className="sticky top-0 z-10 border-b border-white/5 bg-[var(--bg-primary)]/95 px-4 pb-3 pt-4 backdrop-blur">
                <div className="mx-auto flex max-w-xl items-start justify-between gap-3">
                    <div className="min-w-0">
                        <p className="flex items-center gap-2 text-xs uppercase tracking-wide text-[var(--text-secondary)]">
                            <PartyPopper className="h-4 w-4" aria-hidden />
                            {t("Party hosted by")} {party.hostName}
                        </p>
                        <h1 className="truncate text-2xl font-bold">{party.name || t("Request a song")}</h1>
                    </div>
                    {languageSwitch}
                </div>
                <div className="mx-auto mt-3 max-w-xl">
                    <label className="relative block">
                        <span className="sr-only">{t("Search the library")}</span>
                        <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-white/40" aria-hidden />
                        <input
                            type="search"
                            inputMode="search"
                            autoComplete="off"
                            enterKeyHint="search"
                            maxLength={80}
                            value={query}
                            onChange={(e) => setQuery(e.target.value)}
                            placeholder={t("Search songs, artists or albums")}
                            className="w-full rounded-full border border-white/10 bg-white/5 py-3 pl-12 pr-4 text-base outline-none focus:border-white/30"
                        />
                    </label>
                </div>
            </header>

            <div className="mx-auto max-w-xl px-4">
                <p className="mt-3 text-xs text-[var(--text-secondary)]">
                    {party.requireApproval ? t("The host approves each request.") : t("Requests go straight into the queue.")}{" "}
                    {t("Music plays on the host's speakers, not on your phone.")}
                </p>

                {notice && (
                    <p
                        role={notice.tone === "error" ? "alert" : "status"}
                        className={`mt-3 rounded-lg px-3 py-2 text-sm ${notice.tone === "error" ? "bg-red-500/15 text-red-300" : "bg-emerald-500/15 text-emerald-300"}`}
                    >
                        {notice.text}
                    </p>
                )}

                <section className="mt-4" aria-live="polite">
                    {searching && (
                        <div className="flex justify-center py-6">
                            <GradientSpinner size="md" />
                        </div>
                    )}
                    {!searching && searchProblem && <p className="py-4 text-sm text-red-300">{t(joinProblemMessage(searchProblem))}</p>}
                    {!searching && !searchProblem && normalizeGuestQuery(query) && results.length === 0 && (
                        <p className="py-4 text-sm text-[var(--text-secondary)]">{t("No songs found")}</p>
                    )}
                    <ul className="flex flex-col gap-1">
                        {results.map((track) => {
                            const state = requested[track.id];
                            return (
                                <li key={track.id} className="flex items-center gap-3 rounded-lg p-2 hover:bg-white/5">
                                    <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded bg-white/5">
                                        {track.coverPath ? (
                                            <CachedImage src={`${track.coverPath}?size=96`} alt="" fill sizes="48px" className="object-cover" />
                                        ) : (
                                            <Music className="m-3 h-6 w-6 text-white/20" aria-hidden />
                                        )}
                                    </div>
                                    <div className="min-w-0 flex-1">
                                        <p className="truncate font-medium">{track.title}</p>
                                        <p className="truncate text-sm text-[var(--text-secondary)]">
                                            {track.artist} · {track.album} · {formatTime(track.duration)}
                                        </p>
                                    </div>
                                    <button
                                        type="button"
                                        disabled={!!state}
                                        onClick={() => void request(track)}
                                        aria-label={`${t("Request")}: ${track.title}`}
                                        className="flex shrink-0 items-center gap-1 rounded-full bg-white px-3 py-2 text-sm font-semibold text-black disabled:opacity-50"
                                    >
                                        {state === "sent" ? <Check className="h-4 w-4" aria-hidden /> : <Plus className="h-4 w-4" aria-hidden />}
                                        <span>{t(state === "sent" ? "Requested" : "Request")}</span>
                                    </button>
                                </li>
                            );
                        })}
                    </ul>
                </section>

                <section className="mt-8">
                    <label className="mb-4 flex flex-col gap-1 text-sm">
                        <span className="text-[var(--text-secondary)]">{t("Your name (optional, shown to the host)")}</span>
                        <input
                            value={guestName}
                            maxLength={30}
                            autoComplete="nickname"
                            onChange={(e) => setGuestName(e.target.value)}
                            className="rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-base"
                        />
                    </label>

                    <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-[var(--text-secondary)]">{t("Your requests")}</h2>
                    {party.yourRequests.length === 0 ? (
                        <p className="text-sm text-[var(--text-secondary)]">{t("Search above and request a song.")}</p>
                    ) : (
                        <ul className="flex flex-col gap-2">
                            {party.yourRequests.map((r) => {
                                const tone = requestStatusTone(r.status);
                                const Icon = tone === "ok" ? Check : tone === "declined" ? X : Clock;
                                const color = tone === "ok" ? "text-emerald-400" : tone === "declined" ? "text-red-400" : "text-amber-300";
                                return (
                                    <li key={r.id} className="flex items-center gap-3 rounded-lg bg-white/[0.03] p-3">
                                        <div className="min-w-0 flex-1">
                                            <p className="truncate font-medium">{r.track.title}</p>
                                            <p className="truncate text-sm text-[var(--text-secondary)]">{r.track.artist}</p>
                                        </div>
                                        <span className={`flex shrink-0 items-center gap-1 text-sm ${color}`}>
                                            <Icon className="h-4 w-4" aria-hidden />
                                            {t(requestStatusLabel(r.status, "guest"))}
                                        </span>
                                    </li>
                                );
                            })}
                        </ul>
                    )}
                    <p className="mt-3 text-xs text-[var(--text-secondary)]">
                        {t("Up to")} {party.maxPendingPerGuest} {t("open requests per guest")}
                    </p>
                </section>
            </div>
        </main>
    );
}
