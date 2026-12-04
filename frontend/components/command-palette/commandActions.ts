import type { LucideIcon } from "lucide-react";
import {
    AudioLines,
    BarChart3,
    BookOpen,
    CalendarDays,
    Compass,
    Download,
    Home,
    Keyboard,
    Languages,
    Library,
    ListMusic,
    ListPlus,
    Maximize2,
    Pause,
    PartyPopper,
    Play,
    Podcast,
    Radio,
    Settings,
    Shuffle,
    SkipBack,
    SkipForward,
    SlidersHorizontal,
    Sparkles,
    Waves,
    Wand2,
    Volume2,
} from "lucide-react";
import { translate, type Locale, type TranslationKey } from "@/lib/i18n/translations";
import { LOCALES } from "@/lib/i18n/locales";
import { SETTINGS_GROUP_COPY, visibleSettingsItems } from "@/features/settings/components/ui/SettingsNavigation";
import { bestFuzzyScore, openPlaylistCreate } from "@/lib/command-palette";

export type CommandGroup = "actions" | "goto";

/** One label in every interface language, so a search in any of them finds the command. */
export type Localized = Record<Locale, string>;

/** One palette command. Titles hold both languages so either one matches. */
export interface CommandAction {
    id: string;
    group: CommandGroup;
    icon: LucideIcon;
    title: Localized;
    subtitle?: Localized;
    /** Extra search terms in any language. */
    keywords?: readonly string[];
    /** Right-aligned context label, e.g. where the command lives. */
    hint?: Localized;
    available: () => boolean;
    /** Return "stay" to keep the palette open (e.g. to show another view). */
    run: () => void | "stay";
}

export interface CommandActionDeps {
    locale: Locale;
    navigate: (href: string) => void;
    setLocale: (locale: Locale) => void;
    isAdmin: boolean;
    audiobookshelfEnabled: boolean;
    playback: {
        type: "track" | "audiobook" | "podcast" | null;
        isPlaying: boolean;
        hasMedia: boolean;
        play: () => void;
        pause: () => void;
        next: () => void;
        previous: () => void;
        toggleShuffle: () => void;
        openNowPlaying: () => void;
    };
    /** Sound Lab session crossfade; `running` means the Web Audio graph is live. */
    transitions: {
        supported: boolean;
        running: boolean;
        autoDj: boolean;
        crossfadeSeconds: number;
        setAutoDj: () => void;
        turnOff: () => void;
    };
    leveling: { supported: boolean; enabled: boolean; setEnabled: (enabled: boolean) => void };
    showShortcuts: () => void;
}

const localize = (make: (locale: Locale) => string): Localized =>
    Object.fromEntries(LOCALES.map((locale) => [locale, make(locale)])) as Localized;
const both = (key: TranslationKey) => localize((locale) => translate(locale, key));
const always = () => true;

/** One "switch language" command per interface language. */
const LANGUAGE_COMMANDS: ReadonlyArray<{ locale: Locale; title: TranslationKey; keywords: string[] }> = [
    { locale: "en", title: "Switch language to English", keywords: ["english", "engels", "englisch", "anglais", "inglés"] },
    { locale: "nl", title: "Switch language to Dutch", keywords: ["dutch", "nederlands", "niederländisch", "néerlandais", "neerlandés"] },
    { locale: "de", title: "Switch language to German", keywords: ["german", "deutsch", "duits", "allemand", "alemán"] },
    { locale: "fr", title: "Switch language to French", keywords: ["french", "français", "frans", "französisch", "francés"] },
    { locale: "es", title: "Switch language to Spanish", keywords: ["spanish", "español", "spaans", "spanisch", "espagnol"] },
];

/** Paths of the "Go to" commands. */
const DESTINATIONS: ReadonlyArray<{ id: string; label: TranslationKey; href: string; icon: LucideIcon; keywords?: string[] }> = [
    { id: "home", label: "Home", href: "/", icon: Home, keywords: ["start"] },
    { id: "library", label: "Library", href: "/collection", icon: Library, keywords: ["collection", "collectie", "artists", "albums"] },
    { id: "playlists", label: "Playlists", href: "/playlists", icon: ListMusic },
    { id: "discover", label: "Discover", href: "/discover", icon: Compass, keywords: ["discovery", "ontdekken"] },
    { id: "radio", label: "Radio", href: "/radio", icon: Radio },
    { id: "releases", label: "Release Radar", href: "/releases", icon: CalendarDays, keywords: ["new releases", "nieuw"] },
    { id: "vibe", label: "Vibe", href: "/vibe", icon: Waves },
    { id: "stats", label: "Stats", href: "/stats", icon: BarChart3, keywords: ["statistics", "statistieken"] },
    { id: "downloads", label: "Downloads", href: "/downloads", icon: Download, keywords: ["download manager"] },
    { id: "podcasts", label: "Podcasts", href: "/podcasts", icon: Podcast },
    { id: "audiobooks", label: "Audiobooks", href: "/audiobooks", icon: BookOpen, keywords: ["books", "boeken"] },
    { id: "settings", label: "Settings", href: "/settings", icon: Settings, keywords: ["preferences", "voorkeuren"] },
];

export function buildCommandActions(deps: CommandActionDeps): CommandAction[] {
    const { playback, transitions, leveling, navigate } = deps;
    const studio = both("Studio");
    const playing = playback.isPlaying;

    const actions: CommandAction[] = [
        {
            id: "play-pause",
            group: "actions",
            icon: playing ? Pause : Play,
            title: both(playing ? "Pause" : "Play"),
            subtitle: both(playing ? "Pause playback" : "Resume playback"),
            keywords: ["play", "pause", "afspelen", "pauzeren", "resume", "hervatten"],
            available: () => playback.hasMedia,
            run: () => (playing ? playback.pause() : playback.play()),
        },
        {
            id: "next",
            group: "actions",
            icon: SkipForward,
            title: both("Next track"),
            keywords: ["skip", "volgende", "overslaan"],
            available: () => playback.type === "track",
            run: playback.next,
        },
        {
            id: "previous",
            group: "actions",
            icon: SkipBack,
            title: both("Previous track"),
            keywords: ["back", "vorige", "terug"],
            available: () => playback.type === "track",
            run: playback.previous,
        },
        {
            id: "shuffle",
            group: "actions",
            icon: Shuffle,
            title: both("Toggle shuffle"),
            keywords: ["shuffle", "willekeurig"],
            available: () => playback.type === "track",
            run: playback.toggleShuffle,
        },
        {
            id: "queue",
            group: "actions",
            icon: ListMusic,
            title: both("Open queue"),
            subtitle: both("Up next and what played before"),
            keywords: ["queue", "wachtrij", "up next"],
            available: always,
            run: () => navigate("/queue"),
        },
        {
            id: "now-playing",
            group: "actions",
            icon: Maximize2,
            title: both("Open Now Playing"),
            subtitle: both("Full-screen player"),
            keywords: ["player", "speler", "fullscreen", "volledig scherm"],
            available: () => playback.hasMedia,
            run: playback.openNowPlaying,
        },
        {
            id: "flow",
            group: "actions",
            icon: Sparkles,
            title: both("Start Kima Flow"),
            subtitle: both("Endless music that follows your taste"),
            keywords: ["flow", "radio", "mix"],
            available: always,
            run: () => navigate("/flow"),
        },
        {
            id: "studio",
            group: "actions",
            icon: SlidersHorizontal,
            title: both("Open Studio"),
            subtitle: both("Sound Lab, transitions and party mode"),
            keywords: ["studio", "dj"],
            available: always,
            run: () => navigate("/studio"),
        },
        {
            id: "sound-lab",
            group: "actions",
            icon: AudioLines,
            title: both("Open Sound Lab"),
            subtitle: both("Equalizer, night mode and volume leveling"),
            hint: studio,
            keywords: ["eq", "equalizer", "equaliser", "sound", "geluid", "nachtmodus", "night mode"],
            available: always,
            run: () => navigate("/studio#sound-lab"),
        },
        {
            id: "transitions-auto-dj",
            group: "actions",
            icon: Wand2,
            title: both("Transitions: Auto DJ"),
            subtitle: both("Smart crossfades on measured intros and outros"),
            hint: studio,
            keywords: ["crossfade", "overgang", "dj", "auto", "mix"],
            available: () => transitions.supported && transitions.running && !transitions.autoDj,
            run: transitions.setAutoDj,
        },
        {
            id: "transitions-off",
            group: "actions",
            icon: Wand2,
            title: both("Transitions: Off"),
            subtitle: both("Play songs back to back"),
            hint: studio,
            keywords: ["crossfade", "overgang", "gapless"],
            available: () => transitions.supported && (transitions.autoDj || transitions.crossfadeSeconds > 0),
            run: transitions.turnOff,
        },
        {
            id: "volume-leveling",
            group: "actions",
            icon: Volume2,
            title: both(leveling.enabled ? "Volume leveling: off" : "Volume leveling: on"),
            subtitle: both("Level volume between songs"),
            keywords: ["loudness", "normalize", "normalise", "replaygain", "volume", "gelijk volume"],
            available: () => leveling.supported,
            run: () => leveling.setEnabled(!leveling.enabled),
        },
        {
            id: "party",
            group: "actions",
            icon: PartyPopper,
            title: both("Start party"),
            subtitle: both("Guests request songs with a QR code"),
            hint: studio,
            keywords: ["party", "feest", "feestmodus", "qr", "guests", "gasten"],
            available: always,
            run: () => navigate("/studio#party"),
        },
        {
            id: "new-smart-playlist",
            group: "actions",
            icon: Sparkles,
            title: both("New smart playlist"),
            subtitle: both("Fills itself from rules and stays up to date"),
            hint: both("Playlists"),
            keywords: ["smart", "slim", "rules", "regels", "playlist", "afspeellijst"],
            available: always,
            run: () => openPlaylistCreate("smart", navigate),
        },
        {
            id: "new-playlist",
            group: "actions",
            icon: ListPlus,
            title: both("New playlist"),
            subtitle: both("Start from scratch"),
            hint: both("Playlists"),
            keywords: ["create", "maken", "playlist", "afspeellijst"],
            available: always,
            run: () => openPlaylistCreate("playlist", navigate),
        },
        ...LANGUAGE_COMMANDS.map(({ locale, title, keywords }) => ({
            id: `language-${locale}`,
            group: "actions" as const,
            icon: Languages,
            title: both(title),
            keywords: ["language", "taal", "sprache", "langue", "idioma", ...keywords],
            available: () => deps.locale !== locale,
            run: () => deps.setLocale(locale),
        })),
        {
            id: "shortcuts",
            group: "actions",
            icon: Keyboard,
            title: both("Keyboard Shortcuts"),
            subtitle: both("Every shortcut at a glance"),
            keywords: ["keys", "toetsen", "help", "hotkeys"],
            available: always,
            run: () => {
                deps.showShortcuts();
                return "stay";
            },
        },
    ];

    for (const destination of DESTINATIONS) {
        actions.push({
            id: `go-${destination.id}`,
            group: "goto",
            icon: destination.icon,
            title: both(destination.label),
            keywords: destination.keywords,
            available: destination.id === "audiobooks" ? () => deps.audiobookshelfEnabled : always,
            run: () => navigate(destination.href),
        });
    }

    // Settings deep links (#section), only the sections this account may open.
    const settingsTitle = both("Settings");
    for (const item of visibleSettingsItems(deps.isAdmin)) {
        actions.push({
            id: `settings-${item.id}`,
            group: "goto",
            icon: item.icon,
            title: localize((locale) => `${settingsTitle[locale]}: ${translate(locale, item.label)}`),
            subtitle: localize((locale) => SETTINGS_GROUP_COPY[locale][item.group].title),
            available: always,
            run: () => navigate(`/settings#${item.id}`),
        });
    }

    return actions;
}

export function commandSearchTerms(action: CommandAction): string[] {
    return [...new Set([...Object.values(action.title), ...(action.keywords ?? [])])];
}

/** Fuzzy (letters-in-order) matches score at most this; substring matches score higher. */
const SCATTERED_MATCH_MAX = 400;

export interface ScoredCommandAction {
    action: CommandAction;
    score: number;
}

/**
 * Available actions matching the query, best first, with their score; all of
 * them in registry order when the query is empty. Subtitles only count for a
 * real substring match, at half weight, so they never outrank a title.
 */
export function scoreCommandActions(actions: readonly CommandAction[], query: string): ScoredCommandAction[] {
    const available = actions.filter((action) => action.available());
    if (!query.trim()) return available.map((action) => ({ action, score: 0 }));
    return available
        .map((action, index) => {
            const main = bestFuzzyScore(query, commandSearchTerms(action));
            const sub = action.subtitle ? bestFuzzyScore(query, [...new Set(Object.values(action.subtitle))]) : null;
            const subScore = sub !== null && sub > SCATTERED_MATCH_MAX ? sub / 2 : -1;
            return { action, index, score: Math.max(main ?? -1, subScore) };
        })
        .filter((entry) => entry.score >= 0)
        .sort((a, b) => b.score - a.score || a.index - b.index)
        .map(({ action, score }) => ({ action, score }));
}

export function filterCommandActions(actions: readonly CommandAction[], query: string): CommandAction[] {
    return scoreCommandActions(actions, query).map((entry) => entry.action);
}
