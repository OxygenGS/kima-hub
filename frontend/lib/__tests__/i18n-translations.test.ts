import { describe, expect, it } from "vitest";
import { translate, ENGLISH_OVERRIDES } from "../i18n/translations";
import { dutch, english, translations } from "../i18n/translation-tables";

describe("UI translations", () => {
    it("ships exactly the English labels that differ from their key", () => {
        // The full English catalog is type-only (never bundled); ENGLISH_OVERRIDES
        // must hold every real rewrite so English output stays identical.
        const expected = Object.fromEntries(Object.entries(english).filter(([key, value]) => key !== value));
        expect(ENGLISH_OVERRIDES).toEqual(expected);
        for (const [key, value] of Object.entries(english)) {
            expect(translate("en", key)).toBe(value);
        }
    });

    it("translates action failure notifications while keeping media metadata intact", () => {
        expect(translate("nl", "Album data not available")).toBe("Albumgegevens niet beschikbaar");
        expect(translate("nl", "Can't download this album")).toBe("Dit album kan niet worden gedownload");
        expect(translate("nl", "Can't download this artist")).toBe("Deze artiest kan niet worden gedownload");
        expect(translate("nl", "Failed to refresh mixes")).toBe("Mixen vernieuwen mislukt");
        expect(translate("nl", "Failed to mark as completed")).toBe("Markeren als voltooid mislukt");
        expect(translate("nl", "Couldn't subscribe to this podcast")).toBe("Abonneren op deze podcast mislukt");
        expect(translate("nl", "No preview for this song")).toBe("Geen voorbeeld beschikbaar voor dit nummer");
        expect(translate("nl", "Couldn't play this preview")).toBe("Kan dit voorbeeld niet afspelen");
        expect(translate("nl", "Artist name from API")).toBe("Artist name from API");
    });

    it("localizes the final home, search, playlist and discography labels", () => {
        expect(translate("nl", "Feed")).toBe("Activiteiten");
        expect(translate("nl", "Library Radio")).toBe("Bibliotheekradio");
        expect(translate("nl", "Top Match")).toBe("Beste resultaat");
        expect(translate("nl", "No matches found")).toBe("Geen resultaten gevonden");
        expect(translate("nl", "Share playlist")).toBe("Afspeellijst delen");
        expect(translate("nl", "Local Engine")).toBe("Lokale engine");
        expect(translate("nl", "year (newest)")).toBe("jaar (nieuwste eerst)");
        expect(translate("nl", "date added (recent)")).toBe("toegevoegd (recentste eerst)");
        expect(translate("en", "Feed")).toBe("Feed");
    });

    it("localizes release actions and mood-mix decisions without rewriting stored choices", () => {
        expect(translate("nl", "What's new in")).toBe("Nieuw in");
        expect(translate("nl", "Needs you")).toBe("Jouw aandacht nodig");
        expect(translate("nl", "Turn it on")).toBe("Inschakelen");
        expect(translate("nl", "No thanks")).toBe("Nee, bedankt");
        expect(translate("nl", "Wipe and re-run enrichment?")).toContain("opnieuw uitvoeren");
        expect(translate("nl", "Save as playlist")).toBe("Opslaan als afspeellijst");
        expect(translate("nl", "Rebuild")).toBe("Opnieuw maken");
        expect(translate("nl", "Keep")).toBe("Behouden");
        expect(translate("en", "What's new")).toBe("What's new");
        expect(translate("nl", "CI Music Metadata")).toBe("CI Music Metadata");
    });

    it("localizes Android/Google TV navigation and accessibility without changing route keys", () => {
        expect(translate("nl", "TV navigation")).toBe("Tv-navigatie");
        expect(translate("nl", "Home")).toBe("Startpagina");
        expect(translate("nl", "Discovery")).toBe("Ontdekken");
        expect(translate("nl", "Sync library")).toBe("Bibliotheek synchroniseren");
        expect(translate("nl", "Repeat one")).toBe("Eén nummer herhalen");
        expect(translate("nl", "Skip to main content")).toBe("Naar hoofdinhoud springen");
        expect(translate("en", "TV navigation")).toBe("TV navigation");
        expect(translate("en", "Sync library")).toBe("Sync library");
    });

    it("localizes anonymous share player errors without translating music data", () => {
        expect(translate("nl", "This link has expired")).toBe("Deze link is verlopen");
        expect(translate("nl", "Share link not found")).toBe("Deellink niet gevonden");
        expect(translate("nl", "Playback position")).toBe("Afspeelpositie");
        expect(translate("nl", "Previous track")).toBe("Vorig nummer");
        expect(translate("nl", "Powered by Kima")).toBe("Mogelijk gemaakt door Kima");
        expect(translate("en", "This link has expired")).toBe("This link has expired");
        expect(translate("nl", "CI Shared Track Title")).toBe("CI Shared Track Title");
    });

    it("uses a natural singular play count in both interface languages", () => {
        expect(translate("en", "play (count)")).toBe("play");
        expect(translate("nl", "play (count)")).toBe("afspeelbeurt");
        expect(translate("en", "plays")).toBe("plays");
        expect(translate("nl", "plays")).toBe("afspeelbeurten");
    });

    it("translates historical-play counts without touching music identifiers", () => {
        expect(translate("nl", "with skipped plays")).toBe("met overgeslagen afspeelbeurten");
        expect(translate("nl", "counts after")).toBe("telt mee na");
        expect(translate("nl", "records")).toBe("registraties");
        expect(translate("nl", "merge")).toBe("samenvoegen");
        expect(translate("en", "counts after")).toBe("counts after");
    });

    it("keeps history cleanup warnings and key-wheel labels understandable in Dutch", () => {
        expect(translate("nl", "remove deletes the skipped plays and cannot be undone")).toContain("definitief");
        expect(translate("nl", "ignore keeps all plays and stops flagging the track · music files are never touched")).toContain("muziekbestanden");
        expect(translate("nl", "scan play history")).toBe("luistergeschiedenis controleren");
        expect(translate("nl", "minor (scale)")).toBe("mineur");
        expect(translate("nl", "major (scale)")).toBe("majeur");
        expect(translate("nl", "stats sections")).toBe("statistiekonderdelen");
        expect(translate("nl", "D major")).toBe("D major");
    });

    it("covers v1.11 Listening Clock, server maintenance and decade descriptions", () => {
        expect(translate("nl", "busiest hours")).toBe("drukste uren");
        expect(translate("nl", "friday")).toBe("vrijdag");
        expect(translate("nl", "fri")).toBe("vr");
        expect(translate("nl", "clear finished jobs")).toBe("afgeronde taken wissen");
        expect(translate("nl", "down (service)")).toBe("niet bereikbaar");
        expect(translate("nl", "size = albums owned · fill = albums played")).toContain("afgespeelde albums");
        expect(translate("nl", "played energy:")).toBe("energie van afgespeelde nummers:");
        expect(translate("en", "busiest hours")).toBe("busiest hours");
    });

    it("covers newly integrated Stats listening, sources, and spoken-word labels", () => {
        expect(translate("nl", "subsonic apps")).toBe("Subsonic-apps");
        expect(translate("nl", "all plays from")).toBe("alle afspeelbeurten via");
        expect(translate("nl", "play count")).toBe("afspeelbeurt");
        expect(translate("nl", "highest energy around")).toBe("hoogste energie rond");
        expect(translate("nl", "hours of audiobooks")).toBe("uur luisterboeken");
        expect(translate("nl", "unplayed (count)")).toBe("niet-afgespeelde");
        expect(translate("en", "hours of podcasts")).toBe("hours of podcasts");
        expect(translate("nl", "Extern album name")).toBe("Extern album name");
    });

    it("localizes Stats coverage and keyboard hints while preserving physical keys", () => {
        expect(translate("nl", "tracks played")).toBe("afgespeelde nummers");
        expect(translate("nl", "albums played")).toBe("afgespeelde albums");
        expect(translate("nl", "tracks analysed")).toBe("geanalyseerde nummers");
        expect(translate("nl", "shuffle 40 unplayed")).toContain("40");
        expect(translate("nl", "keyboard shortcuts")).toBe("sneltoetsen");
        expect(translate("nl", "move in the hour grid")).toBe("navigeren door het urenraster");
        expect(translate("nl", "of")).toBe("van");
        expect(translate("nl", "esc")).toBe("esc");
        expect(translate("en", "keyboard shortcuts")).toBe("keyboard shortcuts");
    });

    it("provides v1.11 search and collection browser labels", () => {
        expect(translate("nl", "Find Your Sound")).toBe("Vind jouw muziek");
        expect(translate("nl", "Discovery Engine")).toBe("Ontdekkingsfunctie");
        expect(translate("nl", "Collection")).toBe("Collectie");
        expect(translate("nl", "Tracks")).toBe("Nummers");
        expect(translate("nl", "Title")).toBe("Titel");
        expect(translate("en", "Find Your Sound")).toBe("Find Your Sound");
    });


    it("localizes playlist detail controls and singular/plural failed downloads", () => {
        expect(translate("nl", "Playlists")).toBe("Afspeellijsten");
        expect(translate("nl", "Public Playlist")).toBe("Openbare afspeellijst");
        expect(translate("nl", "Share Link")).toBe("Deellink");
        expect(translate("nl", "Copy")).toBe("Kopiëren");
        expect(translate("nl", "Copied")).toBe("Gekopieerd");
        expect(translate("nl", "Revoke link")).toBe("Link intrekken");
        expect(translate("nl", "track failed to download")).toBe("nummer kan niet worden gedownload");
        expect(translate("nl", "tracks failed to download")).toBe("nummers kunnen niet worden gedownload");
        expect(translate("nl", "Retry All")).toBe("Alles opnieuw proberen");
        expect(translate("nl", "Empty Playlist")).toBe("Lege afspeellijst");
        expect(translate("nl", "No tracks yet")).toBe("Nog geen nummers");
        expect(translate("nl", "Add some tracks to get started")).toBe("Voeg een paar nummers toe om te beginnen");
        expect(translate("en", "Public Playlist")).toBe("Public Playlist");
        expect(translate("en", "Copied")).toBe("Copied");
    });

    it("contains a Dutch translation for every English UI key", () => {
        expect(Object.keys(dutch).sort()).toEqual(Object.keys(english).sort());
        expect(Object.values(dutch).every(value => value.trim().length > 0)).toBe(true);
    });

    it("keeps the English default and Dutch alternatives available", () => {
        expect(translations.en["Settings"]).toBe("Settings");
        expect(translations.nl["Settings"]).toBe("Instellingen");
        expect(translations.nl["Language"]).toBe("Taal");
        expect(translations.nl["Sign In"]).toBe("Inloggen");
    });
    it("localizes scan and mix actions without rewriting external data", () => {
        expect(translate("nl", "Setting Things Up")).toBe("Bezig met instellen");
        expect(translate("nl", "Syncing audiobooks...")).toBe("Luisterboeken synchroniseren...");
        expect(translate("nl", "Scan failed. You can skip and try again later.")).toContain("Scannen mislukt");
        expect(translate("nl", "Save as Playlist")).toBe("Opslaan als afspeellijst");
        expect(translate("nl", "Added to queue:")).toBe("Toegevoegd aan wachtrij:");
        expect(translate("nl", "My custom mix")).toBe("My custom mix");
    });

    it("translates album and artist interface labels while preserving media metadata", () => {
        expect(translate("nl", "Artist Not Found")).toBe("Artiest niet gevonden");
        expect(translate("nl", "Album not found")).toBe("Album niet gevonden");
        expect(translate("nl", "Downloading...")).toBe("Downloaden...");
        expect(translate("nl", "Start artist radio")).toBe("Artiestenradio starten");
        expect(translate("nl", "An original album title")).toBe("An original album title");
    });

    it("localizes nested album and artist controls", () => {
        expect(translate("nl", "More Like This")).toBe("Meer zoals dit");
        expect(translate("nl", "Add to queue")).toBe("Toevoegen aan wachtrij");
        expect(translate("nl", "Pause preview")).toBe("Voorbeeld pauzeren");
        expect(translate("nl", "Discography")).toBe("Discografie");
        expect(translate("nl", "Psychedelic Rock")).toBe("Psychedelic Rock");
    });

    it("localizes onboarding setup and connection feedback", () => {
        expect(translate("nl", "Create Your Admin Account")).toBe("Maak je beheerdersaccount aan");
        expect(translate("nl", "Connected successfully!")).toBe("Verbinding geslaagd!");
        expect(translate("nl", "URL and API key are required")).toBe("URL en API-sleutel zijn verplicht");
        expect(translate("nl", "Finish without integrations")).toBe("Afronden zonder koppelingen");
        expect(translate("nl", "Soulseek")).toBe("Soulseek");
    });

    it("keeps badge identifiers stable while translating displayed badges", () => {
        expect(translate("nl", "Owned")).toBe("In bezit");
        expect(translate("nl", "Download Album")).toBe("Album downloaden");
        expect(translate("nl", "owned")).toBe("in bezit");
    });

    it("localizes Vibe path, blend and lyrics labels without translating media", () => {
        expect(translate("nl", "Generate Path")).toBe("Route maken");
        expect(translate("nl", "Play Result")).toBe("Resultaat afspelen");
        expect(translate("nl", "No lyrics available")).toBe("Geen songtekst beschikbaar");
        expect(translate("nl", "User playlist title")).toBe("User playlist title");
    });

    it("localizes Vibe map status and fallback labels", () => {
        expect(translate("nl", "Map rendering failed")).toBe("Kaartweergave mislukt");
        expect(translate("nl", "Computing music map")).toBe("Muziekkaart berekenen");
        expect(translate("nl", "Dismiss")).toBe("Sluiten");
    });

    it("translates Galaxy controls but preserves camera-mode and keyboard command values", () => {
        expect(translate("nl", "Recenter")).toBe("Opnieuw centreren");
        expect(translate("nl", "Switch to 3D")).toBe("Overschakelen naar 3D");
        expect(translate("nl", "WASD to move -- Mouse to look -- R for boost -- ESC to exit")).toContain("WASD");
        expect(translate("nl", "Song Path")).toBeTruthy();
    });

    it("translates shared confirmation dialog controls without altering user messages", () => {
        expect(translate("nl", "Confirm")).toBeTruthy();
        expect(translate("nl", "Cancel")).toBeTruthy();
        expect(translate("nl", "Close dialog")).toBe("Dialoogvenster sluiten");
        expect(translate("nl", "Delete playlist named by user")).toBe("Delete playlist named by user");
    });

    it("localizes Soulseek result controls without rewriting search filters or filenames", () => {
        expect(translate("nl", "No Soulseek results found")).toBe("Geen Soulseek-resultaten gevonden");
        expect(translate("nl", "Quality")).toBe("Kwaliteit");
        expect(translate("nl", "Group by user")).toBe("Groeperen per gebruiker");
        expect(translate("nl", "Download file:")).toBe("Bestand downloaden:");
        expect(translate("nl", "FLAC")).toBe("FLAC");
        expect(translate("nl", "Artist - Album.flac")).toBe("Artist - Album.flac");
    });

    it("localizes operation replacement prompts without changing operation IDs", () => {
        const prompt = translate("nl", "Replace {current} with {next}?")
            .replace("{current}", translate("nl", "Vibe"))
            .replace("{next}", translate("nl", "Similar"));
        expect(prompt).toBe("Vervang Vibe door Vergelijkbaar?");
    });

    it("localizes accessible search filters while preserving underlying options", () => {
        expect(translate("nl", "File format:")).toBe("Bestandsformaat:");
        expect(translate("nl", "Sort results by")).toBe("Resultaten sorteren op");
        expect(translate("nl", "FLAC")).toBe("FLAC");
    });

    it("translates route and critical error recovery controls", () => {
        expect(translate("nl", "Something went wrong")).toBe("Er is iets misgegaan");
        expect(translate("nl", "Reload Page")).toBe("Pagina opnieuw laden");
        expect(translate("nl", "Reload Application")).toBe("Applicatie opnieuw laden");
        expect(translate("en", "Application Error")).toBe("Application Error");
        expect(translate("nl", "Raw unexpected API exception")).toBe("Raw unexpected API exception");
    });

    it("preserves external labels when no UI translation exists", () => {
        expect(translate("nl", "Settings")).toBe("Instellingen");
        expect(translate("nl", "Psychedelic Rock")).toBe("Psychedelic Rock");
        expect(translate("nl", "Nieuw genre van provider")).toBe("Nieuw genre van provider");
        expect(translate("en", "Unknown label")).toBe("Unknown label");
        expect(translate("nl", "__proto__")).toBe("__proto__");
    });


    it("translates upstream v1.11 Stats without translating music metadata or period IDs", () => {
        expect(translate("nl", "your listening")).toBe("Je luistergedrag");
        expect(translate("nl", "most played")).toBe("Meest afgespeeld");
        expect(translate("nl", "30 days")).toBe("30 dagen");
        expect(translate("nl", "no plays yet")).toBe("nog niets afgespeeld");
        expect(translate("nl", "play history cleanup")).toBe("Luistergeschiedenis opschonen");
        expect(translate("nl", "top key:")).toBe("Meestvoorkomende toonsoort:");
        expect(translate("nl", "Artist - Original Song")).toBe("Artist - Original Song");
        expect(translate("nl", "30d")).toBe("30d");
        expect(translate("nl", "12mo")).toBe("12mo");
    });

    it("translates the Artwork Studio and states that music files are never modified", () => {
        expect(translate("nl", "Upload image")).toBe("Afbeelding uploaden");
        expect(translate("nl", "Choose from sources")).toBe("Kiezen uit bronnen");
        expect(translate("nl", "Reset to automatic")).toBe("Terug naar automatisch");
        expect(translate("nl", "Embedded in file")).toBe("Ingebed in bestand");
        expect(translate("nl", "Folder on disk")).toBe("Map op schijf");
        expect(translate("nl", "Music files are never modified.")).toBe("Muziekbestanden worden nooit gewijzigd.");
        expect(translate("en", "Artwork Studio")).toBe("Artwork Studio");
        expect(translate("en", "Reset to automatic")).toBe("Reset to automatic");
    });

});
