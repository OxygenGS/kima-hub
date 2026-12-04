/** The original English wording is the authoritative destructive action warning. */
import type { Locale } from "./translations";

export const ENGLISH_DISCOVER_CLEAR_WARNING = [
    "clear discovery playlist?",
    "",
    "• liked albums will be moved to your library",
    "• non-liked albums will be deleted",
    "",
    "this action cannot be undone.",
].join("\n");

// Deliberately duplicate the audited wording. If the English warning changes,
// fall back to the current English source instead of presenting stale translated
// text as if the user approved a different operation.
const AUDITED_ENGLISH_WARNING = [
    "clear discovery playlist?",
    "",
    "• liked albums will be moved to your library",
    "• non-liked albums will be deleted",
    "",
    "this action cannot be undone.",
].join("\n");

const DUTCH_DISCOVER_CLEAR_WARNING = [
    "Ontdekkingsafspeellijst wissen?",
    "",
    "• albums die je leuk vindt worden naar je bibliotheek verplaatst",
    "• albums zonder vind-ik-leuk worden verwijderd",
    "",
    "Deze actie kan niet ongedaan worden gemaakt.",
].join("\n");

const TRANSLATED_WARNINGS: Partial<Record<Locale, string>> = {
    nl: DUTCH_DISCOVER_CLEAR_WARNING,
    de: [
        "Entdecken-Playlist leeren?",
        "",
        "• Alben, die dir gefallen, werden in deine Bibliothek verschoben",
        "• Alben ohne „Gefällt mir“ werden gelöscht",
        "",
        "Diese Aktion kann nicht rückgängig gemacht werden.",
    ].join("\n"),
    fr: [
        "Vider la playlist Découvertes ?",
        "",
        "• les albums que vous aimez seront déplacés vers votre bibliothèque",
        "• les albums non aimés seront supprimés",
        "",
        "Cette action est irréversible.",
    ].join("\n"),
    es: [
        "¿Vaciar la lista de descubrimiento?",
        "",
        "• los álbumes que te gustan se moverán a tu biblioteca",
        "• los álbumes que no te gustan se eliminarán",
        "",
        "Esta acción no se puede deshacer.",
    ].join("\n"),
};

/** The optional source argument lets regression tests simulate upstream copy changes. */
export function discoverClearWarning(locale: Locale, englishSource = ENGLISH_DISCOVER_CLEAR_WARNING): string {
    const translated = TRANSLATED_WARNINGS[locale];
    if (!translated || englishSource !== AUDITED_ENGLISH_WARNING) return englishSource;
    return translated;
}
