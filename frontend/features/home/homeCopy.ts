import { translate, type Locale, type TranslationKey } from "@/lib/i18n/translations";

/** Presentation-only copy; library metadata and route identifiers stay untouched. */
const keys = {
    eyebrow: "Your music, your space",
    headline: "Make room for a good listen.",
    description: "Rediscover a favourite, find a new direction, or pick up where you left off.",
    collection: "Open collection",
    discover: "Discover music",
    shelf: "From your collection",
    emptyTitle: "A home for your music.",
    emptyDescription: "Your artists will appear here as your collection grows.",
    shortcuts: "Explore your music",
    albums: "Albums",
    albumsDescription: "A whole record. A different world.",
    tracks: "Tracks",
    tracksDescription: "Go straight to your favourites.",
    vibe: "Vibe Map",
    vibeDescription: "Follow the way your music feels.",
    radio: "Radio",
    radioDescription: "Pick a station. Keep listening.",
} satisfies Record<string, TranslationKey>;

type HomeCopy = { [K in keyof typeof keys]: string };

export function getHomeCopy(locale: Locale): HomeCopy {
    return Object.fromEntries(
        Object.entries(keys).map(([name, key]) => [name, translate(locale, key)]),
    ) as HomeCopy;
}
