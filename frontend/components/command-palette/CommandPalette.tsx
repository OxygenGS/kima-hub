"use client";

import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import type { LucideIcon } from "lucide-react";
import { ArrowLeft, Clock, Disc3, ListMusic, Music2, Search, UserRound, X } from "lucide-react";
import { DialogPortal } from "@/components/ui/DialogPortal";
import { CachedImage } from "@/components/ui/CachedImage";
import { useDialog } from "@/hooks/useDialog";
import { useLanguage } from "@/lib/i18n/language-context";
import type { TranslationKey } from "@/lib/i18n/translations";
import { useAuth } from "@/lib/auth-context";
import { useFeatures } from "@/lib/features-context";
import { useAudioControls, useAudioPlayback, useAudioState } from "@/lib/audio-context";
import { useAudioController } from "@/lib/audio-controller-context";
import { DEFAULT_SOUND_LAB, supportsSoundLab } from "@/lib/sound-lab-session";
import { useVolumeLeveling } from "@/components/player/VolumeLevelingToggle";
import {
    readRecentCommands,
    rememberRecentCommand,
    type MusicEntityType,
    type RecentCommand,
} from "@/lib/command-palette";
import { buildCommandActions, filterCommandActions, scoreCommandActions, type CommandAction } from "./commandActions";
import { searchPaletteMusic, type PaletteMusicItem } from "./musicSearch";

export const SEARCH_DEBOUNCE_MS = 200;
const ACTION_LIMIT = 6;
const GOTO_LIMIT = 5;

type GroupId = "recent" | "actions" | "music" | "goto";

interface PaletteItem {
    key: string;
    group: GroupId;
    title: string;
    subtitle?: string;
    hint?: string;
    icon?: LucideIcon;
    image?: string;
    roundImage?: boolean;
    /** `background`: ⌘/Ctrl+Enter. Return "stay" to keep the palette open. */
    run: (background: boolean) => void | "stay";
}

const GROUP_LABELS: Record<GroupId, TranslationKey> = {
    recent: "Recent",
    actions: "Actions",
    music: "Music",
    goto: "Go to",
};

const TYPE_LABELS: Record<MusicEntityType, TranslationKey> = {
    artist: "Artist",
    album: "Album",
    track: "Track",
    playlist: "Playlist",
};

const TYPE_ICONS: Record<MusicEntityType, LucideIcon> = {
    artist: UserRound,
    album: Disc3,
    track: Music2,
    playlist: ListMusic,
};

const SHORTCUTS: ReadonlyArray<{ keys: string; label: TranslationKey }> = [
    { keys: "/", label: "Open the command palette" },
    { keys: "Space", label: "Play / Pause" },
    { keys: "→", label: "Seek forward 10s" },
    { keys: "←", label: "Seek backward 10s" },
    { keys: "↑", label: "Volume up 10%" },
    { keys: "↓", label: "Volume down 10%" },
    { keys: "M", label: "Toggle mute" },
    { keys: "N", label: "Next track" },
    { keys: "P", label: "Previous track" },
    { keys: "S", label: "Toggle shuffle" },
];

const noopSubscribe = () => () => {};
const defaultSnapshot = () => DEFAULT_SOUND_LAB;
const noSupport = () => false;

function isApplePlatform(): boolean {
    if (typeof navigator === "undefined") return false;
    return /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent || "");
}

const tileStyle = {
    background: "color-mix(in oklab, var(--color-brand) 12%, transparent)",
    color: "var(--color-brand-light, var(--color-brand))",
};

export interface CommandPaletteProps {
    initialQuery?: string;
    onClose: () => void;
}

export default function CommandPalette({ initialQuery = "", onClose }: CommandPaletteProps) {
    const router = useRouter();
    const { t, locale, setLocale } = useLanguage();
    const { user } = useAuth();
    const { audiobookshelfEnabled } = useFeatures();
    const { playbackType, currentTrack, currentAudiobook, currentPodcast, setPlayerMode } = useAudioState();
    const { isPlaying } = useAudioPlayback();
    const { pause, resumeWithGesture, next, previous, toggleShuffle, playTracks, addToQueue } = useAudioControls();
    const controller = useAudioController();
    const soundLab = controller?.soundLab;
    const soundLabSnapshot = useSyncExternalStore(soundLab?.subscribe ?? noopSubscribe, soundLab?.getSnapshot ?? defaultSnapshot, defaultSnapshot);
    const soundLabSupported = useSyncExternalStore(noopSubscribe, supportsSoundLab, noSupport);
    const leveling = useVolumeLeveling();

    const [query, setQuery] = useState(initialQuery);
    const [debouncedQuery, setDebouncedQuery] = useState(initialQuery.trim());
    const [activeIndex, setActiveIndex] = useState(0);
    const [view, setView] = useState<"results" | "shortcuts">("results");
    const [recent, setRecent] = useState<RecentCommand[]>(() => readRecentCommands());
    const [status, setStatus] = useState("");
    const modKey = useMemo(() => (isApplePlatform() ? "⌘K" : "Ctrl K"), []);

    const dialogRef = useRef<HTMLDivElement>(null);
    const inputRef = useRef<HTMLInputElement>(null);
    const listRef = useRef<HTMLDivElement>(null);
    const baseId = useId();
    const listId = `${baseId}-list`;
    const titleId = `${baseId}-title`;
    useDialog(dialogRef, true, onClose, inputRef);

    useEffect(() => {
        const timer = window.setTimeout(() => setDebouncedQuery(query.trim()), SEARCH_DEBOUNCE_MS);
        return () => window.clearTimeout(timer);
    }, [query]);

    const trimmed = query.trim();
    const searchEnabled = debouncedQuery.length >= 2;
    // Keyed by the query: a slower answer for an older query never shows, and
    // React Query aborts the request once nothing observes it.
    const music = useQuery({
        queryKey: ["command-palette", "music", debouncedQuery],
        queryFn: ({ signal }) => searchPaletteMusic(debouncedQuery, signal),
        enabled: searchEnabled,
        staleTime: 60 * 1000,
        retry: false,
    });

    const actions = useMemo(() => buildCommandActions({
        locale,
        setLocale,
        navigate: (href) => router.push(href),
        isAdmin: user?.role === "admin",
        audiobookshelfEnabled: !!audiobookshelfEnabled,
        playback: {
            type: playbackType,
            isPlaying,
            hasMedia: !!(currentTrack || currentAudiobook || currentPodcast),
            play: resumeWithGesture,
            pause,
            next,
            previous,
            toggleShuffle,
            openNowPlaying: () => setPlayerMode("overlay"),
        },
        transitions: {
            supported: soundLabSupported && !!soundLab,
            running: !!soundLab && (soundLabSnapshot.status === "active" || soundLabSnapshot.status === "bypass") && soundLab.hasRunningGraph(),
            autoDj: soundLabSnapshot.autoDj,
            crossfadeSeconds: soundLabSnapshot.crossfadeSeconds,
            setAutoDj: () => soundLab?.setAutoDj(),
            turnOff: () => soundLab?.setCrossfadeSeconds(0),
        },
        leveling: { supported: leveling.supported, enabled: leveling.enabled, setEnabled: leveling.setEnabled },
        showShortcuts: () => setView("shortcuts"),
    }), [locale, setLocale, router, user?.role, audiobookshelfEnabled, playbackType, isPlaying, currentTrack, currentAudiobook,
        currentPodcast, resumeWithGesture, pause, next, previous, toggleShuffle, setPlayerMode, soundLabSupported, soundLab,
        soundLabSnapshot, leveling.supported, leveling.enabled, leveling.setEnabled]);

    const items = useMemo<PaletteItem[]>(() => {
        const text = (value: { en: string; nl: string } | undefined) => (value ? value[locale] : undefined);
        const remember = (entry: RecentCommand) => setRecent(rememberRecentCommand(entry));

        const fromAction = (action: CommandAction, group: GroupId): PaletteItem => ({
            key: `${group}:${action.id}`,
            group,
            title: text(action.title)!,
            subtitle: text(action.subtitle),
            hint: text(action.hint),
            icon: action.icon,
            run: () => {
                remember({ kind: "action", id: action.id });
                return action.run();
            },
        });

        const fromMusic = (entry: Omit<PaletteMusicItem, "detail"> & { subtitle: string }, group: GroupId): PaletteItem => ({
            key: `${group}:${entry.type}:${entry.id}`,
            group,
            title: entry.title,
            subtitle: entry.subtitle,
            icon: TYPE_ICONS[entry.type],
            image: entry.image,
            roundImage: entry.type === "artist",
            run: (background) => {
                remember({ kind: "music", type: entry.type, id: entry.id, title: entry.title, subtitle: entry.subtitle, href: entry.href, image: entry.image, track: entry.track });
                if (entry.type === "track" && entry.track) {
                    if (background) {
                        // ⌘/Ctrl+Enter queues the song and keeps the palette open.
                        addToQueue(entry.track);
                        setStatus(`${t("Added to queue")}: ${entry.title}`);
                        return "stay";
                    }
                    playTracks([entry.track], 0);
                    return;
                }
                router.push(entry.href);
            },
        });

        const list: PaletteItem[] = [];
        if (view === "shortcuts") return list;

        if (!trimmed) {
            for (const entry of recent) {
                if (entry.kind === "action") {
                    const action = actions.find((candidate) => candidate.id === entry.id);
                    if (action?.available()) list.push(fromAction(action, "recent"));
                } else {
                    list.push(fromMusic(entry, "recent"));
                }
            }
            const shown = new Set(list.map((item) => item.key.replace(/^recent:/, "")));
            for (const action of filterCommandActions(actions, "")) {
                if (shown.has(action.id)) continue;
                list.push(fromAction(action, action.group));
            }
            return list;
        }

        const matched = scoreCommandActions(actions, trimmed);
        const commands = matched.filter((entry) => entry.action.group === "actions").slice(0, ACTION_LIMIT);
        const destinations = matched.filter((entry) => entry.action.group === "goto").slice(0, GOTO_LIMIT);
        // Actions, Music, Go to; a clearly better page match ("stats") leads instead.
        const gotoFirst = (destinations[0]?.score ?? -1) > (commands[0]?.score ?? -1);
        const pushDestinations = () => destinations.forEach(({ action }) => list.push(fromAction(action, "goto")));
        if (gotoFirst) pushDestinations();
        commands.forEach(({ action }) => list.push(fromAction(action, "actions")));

        const hits = searchEnabled ? music.data ?? [] : [];
        for (const hit of hits) {
            const type = t(TYPE_LABELS[hit.type]);
            list.push(fromMusic({ ...hit, subtitle: hit.detail ? `${type} · ${hit.detail}` : type }, "music"));
        }
        list.push({
            key: "music:search-everywhere",
            group: "music",
            title: `${t("Search everywhere")}: “${trimmed}”`,
            subtitle: t("Library and discovery"),
            icon: Search,
            run: () => {
                router.push(`/search?q=${encodeURIComponent(trimmed)}`);
            },
        });

        if (!gotoFirst) pushDestinations();
        return list;
    }, [view, trimmed, recent, actions, searchEnabled, music.data, locale, t, router, addToQueue, playTracks]);

    const active = items.length ? Math.min(activeIndex, items.length - 1) : -1;
    const optionId = (index: number) => `${baseId}-option-${index}`;

    useEffect(() => {
        if (active < 0) return;
        const node = document.getElementById(`${baseId}-option-${active}`);
        node?.scrollIntoView?.({ block: "nearest" });
    }, [active, baseId]);

    const activate = (item: PaletteItem | undefined, background = false) => {
        if (!item) return;
        if (item.run(background) !== "stay") onClose();
    };

    const onInputKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
        if (event.nativeEvent.isComposing) return;
        const count = items.length;
        switch (event.key) {
            case "ArrowDown":
                event.preventDefault();
                if (count) setActiveIndex((active + 1) % count);
                break;
            case "ArrowUp":
                event.preventDefault();
                if (count) setActiveIndex((active - 1 + count) % count);
                break;
            case "Enter":
                event.preventDefault();
                activate(items[active], event.metaKey || event.ctrlKey);
                break;
            case "Backspace":
                if (view === "shortcuts" && !query) setView("results");
                break;
            default:
                break;
        }
    };

    const isLoadingMusic = !!trimmed && searchEnabled && music.isFetching && !music.data;
    // Groups render in the order their first item appears (Go to may lead).
    const groups = Array.from(new Set(items.map((item) => item.group)));

    return (
        <DialogPortal>
            <div
                className="fixed inset-0 flex items-start justify-center bg-black/60 md:px-4"
                style={{ zIndex: "calc(var(--z-overlay, 200) + 10)" }}
                onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}
                data-command-palette
            >
                <div
                    ref={dialogRef}
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby={titleId}
                    className="flex w-full flex-col overflow-hidden border border-white/10 shadow-[0_40px_100px_rgba(0,0,0,0.6)] motion-safe:animate-pop
                        max-md:max-h-[85dvh] max-md:rounded-b-[22px] max-md:border-t-0 max-md:pt-[env(safe-area-inset-top,0px)]
                        md:mt-[120px] md:max-h-[min(640px,calc(100dvh-160px))] md:w-[680px] md:rounded-[22px]"
                    style={{
                        background: "color-mix(in oklab, var(--bg-secondary, #0f0f0f), #fff 4%)",
                        color: "var(--text-primary)",
                    }}
                >
                    <h2 id={titleId} className="sr-only">{t("Command palette")}</h2>
                    <div className="flex h-16 shrink-0 items-center gap-3 border-b border-white/[0.07] px-5">
                        <Search className="h-5 w-5 shrink-0 text-[var(--text-secondary)]" aria-hidden="true" />
                        <input
                            ref={inputRef}
                            autoFocus
                            type="text"
                            role="combobox"
                            aria-label={t("Search or run a command")}
                            aria-expanded={view === "results"}
                            aria-controls={listId}
                            aria-autocomplete="list"
                            aria-activedescendant={view === "results" && active >= 0 ? optionId(active) : undefined}
                            autoComplete="off"
                            autoCorrect="off"
                            spellCheck={false}
                            enterKeyHint="go"
                            placeholder={t("Search music, actions and pages")}
                            value={query}
                            onChange={(event) => {
                                setQuery(event.target.value);
                                setActiveIndex(0);
                                setStatus("");
                                if (view !== "results") setView("results");
                            }}
                            onKeyDown={onInputKeyDown}
                            className="h-10 min-w-0 flex-1 border-0 bg-transparent text-lg font-semibold text-[var(--text-primary)] placeholder:font-medium placeholder:text-[var(--text-muted)] focus:outline-none"
                        />
                        <kbd className="hidden rounded-md bg-white/[0.07] px-2 py-0.5 text-xs font-medium text-[var(--text-secondary)] md:inline">Esc</kbd>
                        <button
                            type="button"
                            onClick={onClose}
                            aria-label={t("Close")}
                            className="-mr-2 grid h-10 w-10 place-items-center rounded-full text-[var(--text-secondary)] hover:bg-white/[0.06] hover:text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-[var(--color-brand)] md:hidden"
                        >
                            <X className="h-5 w-5" aria-hidden="true" />
                        </button>
                    </div>

                    {view === "shortcuts" ? (
                        <div className="min-h-0 flex-1 overflow-y-auto px-[10px] pb-[14px] pt-[10px]" id={listId}>
                            <button
                                type="button"
                                onClick={() => { setView("results"); inputRef.current?.focus(); }}
                                className="mb-1 flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold text-[var(--text-secondary)] hover:bg-white/[0.06] hover:text-[var(--text-primary)]"
                            >
                                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                                {t("Back")}
                            </button>
                            <h3 className="px-3 pb-1 pt-2 text-[11px] font-bold uppercase tracking-[0.08em] text-[var(--text-muted)]">{t("Keyboard Shortcuts")}</h3>
                            <dl className="flex flex-col">
                                <div className="flex items-center justify-between gap-4 rounded-xl px-3 py-2.5 text-sm">
                                    <dt className="text-[var(--text-secondary)]">{t("Open the command palette")}</dt>
                                    <dd><kbd className="rounded-md bg-white/[0.07] px-2 py-0.5 text-xs font-semibold">{modKey}</kbd></dd>
                                </div>
                                {SHORTCUTS.map((shortcut) => (
                                    <div key={shortcut.keys} className="flex items-center justify-between gap-4 rounded-xl px-3 py-2.5 text-sm">
                                        <dt className="text-[var(--text-secondary)]">{t(shortcut.label)}</dt>
                                        <dd><kbd className="rounded-md bg-white/[0.07] px-2 py-0.5 text-xs font-semibold tabular-nums">{shortcut.keys}</kbd></dd>
                                    </div>
                                ))}
                            </dl>
                            <p className="px-3 pt-2 text-xs text-[var(--text-muted)]">{t("Shortcuts work anywhere except when typing in text fields.")}</p>
                        </div>
                    ) : (
                        <div
                            ref={listRef}
                            id={listId}
                            role="listbox"
                            aria-label={t("Results")}
                            className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-[10px] pb-[14px] pt-[10px]"
                        >
                            {items.length === 0 && (
                                <p className="px-3 py-6 text-center text-sm text-[var(--text-secondary)]">{t("No matches found")}</p>
                            )}
                            {groups.map((group) => {
                                const groupItems = items.map((item, index) => ({ item, index })).filter(({ item }) => item.group === group);
                                if (groupItems.length === 0) return null;
                                const headingId = `${baseId}-group-${group}`;
                                return (
                                    <div key={group} role="group" aria-labelledby={headingId} className="flex flex-col gap-0.5">
                                        <div id={headingId} role="presentation" className="px-3 pb-1 pt-3 text-[11px] font-bold uppercase tracking-[0.08em] text-[var(--text-muted)] first:pt-2">
                                            {t(GROUP_LABELS[group])}
                                        </div>
                                        {group === "music" && isLoadingMusic && (
                                            <p className="px-3 py-1 text-xs text-[var(--text-muted)]" aria-hidden="true">{t("Searching music...")}</p>
                                        )}
                                        {groupItems.map(({ item, index }) => (
                                            <PaletteRow
                                                key={item.key}
                                                id={optionId(index)}
                                                item={item}
                                                selected={index === active}
                                                onHover={() => { if (index !== active) setActiveIndex(index); }}
                                                onActivate={(background) => activate(item, background)}
                                            />
                                        ))}
                                    </div>
                                );
                            })}
                            {music.isError && !!trimmed && (
                                <p className="px-3 pt-2 text-xs text-[var(--text-muted)]">{t("Music search failed")}</p>
                            )}
                        </div>
                    )}

                    <p className="sr-only" role="status" aria-live="polite">
                        {status || (isLoadingMusic ? t("Searching music...") : "")}
                    </p>

                    <div className="hidden shrink-0 gap-[18px] border-t border-white/[0.07] px-5 py-3 text-xs text-[var(--text-secondary)] md:flex" aria-hidden="true">
                        <span><kbd className="font-[inherit]">↑↓</kbd> {t("to choose")}</span>
                        <span><kbd className="font-[inherit]">↵</kbd> {t("to open")}</span>
                        <span><kbd className="font-[inherit]">{modKey}</kbd> {t("from anywhere")}</span>
                        {status && <span className="ml-auto truncate text-[var(--text-primary)]">{status}</span>}
                    </div>
                </div>
            </div>
        </DialogPortal>
    );
}

function PaletteRow({
    id,
    item,
    selected,
    onHover,
    onActivate,
}: {
    id: string;
    item: PaletteItem;
    selected: boolean;
    onHover: () => void;
    onActivate: (background: boolean) => void;
}) {
    const Icon = item.group === "recent" && !item.image && !item.icon ? Clock : item.icon;
    return (
        <div
            id={id}
            role="option"
            aria-selected={selected}
            onMouseMove={onHover}
            // Keep focus in the input; a click must not blur the combobox.
            onMouseDown={(event) => event.preventDefault()}
            onClick={(event) => onActivate(event.metaKey || event.ctrlKey)}
            className="flex cursor-pointer items-center gap-3.5 rounded-xl px-3 py-2.5"
            style={selected ? { background: "rgba(255,255,255,0.06)" } : undefined}
            data-selected={selected || undefined}
        >
            {item.image ? (
                <span className={`relative h-9 w-9 shrink-0 overflow-hidden ${item.roundImage ? "rounded-full" : "rounded-lg"}`} style={tileStyle}>
                    <CachedImage src={item.image} alt="" fill sizes="36px" className="object-cover" />
                </span>
            ) : (
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[10px]" style={tileStyle} aria-hidden="true">
                    {Icon && <Icon className="h-[18px] w-[18px]" />}
                </span>
            )}
            <span className="min-w-0 flex-1">
                <span className="block truncate text-[15px] font-bold leading-snug">{item.title}</span>
                {item.subtitle && <span className="block truncate text-xs text-[var(--text-secondary)]">{item.subtitle}</span>}
            </span>
            {item.hint && <span className="hidden shrink-0 text-xs text-[var(--text-secondary)] sm:inline">{item.hint}</span>}
        </div>
    );
}
