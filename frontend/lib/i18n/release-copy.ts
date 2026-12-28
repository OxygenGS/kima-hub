/**
 * Versioned in-app release translations: Dutch for every release, German,
 * French and Spanish from v1.36.0 (editorial sign-off pending).
 *
 * The upstream source of truth stays in backend/src/services/releases/catalog.ts.
 * Only presentation fields are projected here; stable release versions, item
 * keys, kind, run commands, defaultValue, requires and link destinations are
 * never localized. Future/unknown versions and items fall back to the original
 * English supplied by the server.
 */
import type { Locale } from "./translations";

interface LinkCopy {
    label: string;
    href: string;
}
interface ReleaseItemForCopy {
    key: string;
    title: string;
    summary: string;
    body: string;
    links?: LinkCopy[];
}
interface ReleaseForCopy {
    version: string;
    title: string;
    summary: string;
    note?: { from: string; body: string };
    items: ReleaseItemForCopy[];
}
interface ItemCopy {
    title?: string;
    summary?: string;
    body?: string;
    cta?: string;
    confirmTitle?: string;
    confirmMessage?: string;
    confirmLabel?: string;
    ifClosed?: string;
    discloses?: string;
    /** Text by stable route URL: the href itself is never changed. */
    links?: Record<string, string>;
}
interface VersionCopy {
    /** Only known exact English titles are replaced, not arbitrary server text. */
    titles: Record<string, string>;
    summaries: Record<string, string>;
    noteBody?: string;
    items: Record<string, ItemCopy>;
}

const dutch: Record<string, VersionCopy> = {
    // release-candidate:1.48.14
    "1.48.14": {
        "titles": {
            "Kima Hub 1.48.14 \u2014 security fixes, downloads that finish and a faster scan": "Kima Hub 1.48.14 \u2014 beveiligingsfixes, downloads die afkomen en een snellere scan"
        },
        "summaries": {
            "Two ways to take over an administrator's session are closed, Soulseek downloads are no longer failed while they run, and a library scan is faster.": "Twee manieren om de sessie van een beheerder over te nemen zijn gedicht, Soulseek-downloads worden niet meer afgekeurd terwijl ze lopen, en een bibliotheekscan is sneller."
        },
        "items": {
            "fork.14814.audit": {
                "title": "Beveiligingsfixes, stabielere downloads en een snellere scan",
                "summary": "Twee manieren om de sessie van een beheerder over te nemen zijn gedicht, Soulseek-downloads worden niet meer afgekeurd terwijl ze lopen, en een bibliotheekscan is sneller.",
                "body": "Een podcastfeed of een cover-adres kon zo worden gemaakt dat eigen code werd uitgevoerd in de browser van wie een link ernaar opende, met de rechten van die persoon. Beide zijn gedicht: Kima bepaalt nu zelf wat voor soort bestand het verstuurt, en teksten van podcasts en artiesten kunnen geen formulieren meer tonen of de pagina anders opmaken. Adressen uit een feed kunnen niet meer worden gebruikt om diensten op je eigen netwerk te bereiken, en een stortvloed aan verzonnen gebruikersnamen bij het inloggen kan de server niet meer laten vastlopen.\n\nEen Soulseek-album, of een album dat op zijn beurt wachtte, werd na tien minuten als mislukt gemeld terwijl het nog in de rij stond of bezig was. Dat gebeurt niet meer. Een groot bestand van een trage gebruiker kan nu afkomen, een album dat je via Releases downloadt verschijnt vanzelf in de bibliotheek, en een download die door een herstart werd afgebroken blijft niet langer voor altijd als actief in de lijst staan.\n\nEen playlist-import is niet meer te vroeg klaar als het eerste album mislukt, en een import die je annuleerde komt niet terug als mislukt.\n\nIn de web-app wist 'wachtrij wissen' de wachtrij nu echt, gaat Afspelen op een gepauzeerde playlist verder waar die was, en bevriest het cast-scherm niet meer na \u00e9\u00e9n verloren verzoek.\n\nEen scan van een grote bibliotheek op een netwerkschijf is sneller, en bij het stoppen van de container krijgt de database de tijd om netjes af te sluiten."
            }
        }
    },
    // release-candidate:1.48.13
    "1.48.13": {
        "titles": {
            "Kima Hub 1.48.13 \u2014 a steadier player, whole-artist downloads and a clean analyzer stop": "Kima Hub 1.48.13 \u2014 een stabielere speler, complete artiest-downloads en een analyzer die netjes stopt"
        },
        "summaries": {
            "A failed stream keeps your place, progress bars move while you listen, and downloading a whole artist misses nothing.": "Een mislukte stream behoudt je plek, voortgangsbalken lopen mee terwijl je luistert, en een hele artiest downloaden slaat niets over."
        },
        "items": {
            "fork.14813.upstream1132": {
                "title": "Een mislukte stream behoudt je plek, en andere fixes",
                "summary": "Een luisterboek of podcast gaat verder waar het was, voortgangsbalken lopen mee terwijl je luistert, en een artiest-download is compleet.",
                "body": "Een luisterboek of podcast dat een streamfout kreeg, kon opnieuw vanaf het begin starten. Het probeert het nu opnieuw op de plek waar je was, en een mislukte stream slaat niet langer positie nul over je plek heen op. Een trage herlaadactie geeft ook geen onnodige herstelpoging meer vlak voordat het afspelen begint.\n\nDe voortgangsbalken op de luisterboekenpagina, in de rij verder luisteren op home en op een seriepagina lopen nu mee terwijl je luistert.\n\nEen hele artiest downloaden zet elk album en elke EP in de wachtrij, ook voorbij de eerste 100, en slaat live-, compilatie-, soundtrack- en remixuitgaven over. De downloads starten met vier tegelijk.\n\nPodcastafleveringen zonder id, link of titel worden niet langer samengevoegd tot \u00e9\u00e9n aflevering.\n\nKima stoppen of herstarten breekt de audioanalyse niet meer hard af: lopende nummers krijgen een paar seconden om af te ronden en de rest gaat direct terug in de wachtrij.\n\nDe backend krijgt de beveiligingsupdate axios 1.23.0."
            }
        }
    },
    // release-candidate:1.48.12
    "1.48.12": {
        "titles": {
            "Kima Hub 1.48.12 \u2014 the server keeps watch over a speaker that is casting": "Kima Hub 1.48.12 \u2014 de server houdt een castende speaker in de gaten"
        },
        "summaries": {
            "A cast goes on with the next song when the speaker gives up on a song or falls silent without saying so.": "Een cast gaat door met het volgende nummer als de speaker een nummer opgeeft of stilvalt zonder dat te melden."
        },
        "items": {
            "fork.14812.castwatch": {
                "title": "Casten gaat door als de speaker uit zichzelf stopt",
                "summary": "Kima controleert de speaker elke tien seconden en grijpt in als hij stilstaat.",
                "body": "Tijdens het casten kon een speaker bij een nummer stoppen en niet doorgaan naar het volgende, tot je je telefoon pakte. De server van Kima reageerde alleen op wat de speaker uit zichzelf meldde, en een speaker meldt niet altijd dat hij gestopt is.\n\nVanaf deze versie vraagt de server de speaker elke tien seconden wat hij doet. Staat de speaker stil terwijl er nog nummers zijn, dan krijgt hij het volgende nummer. Geeft de speaker een nummer op, dan gaat de playlist door met het volgende; een nummer dat halverwege afbrak begint opnieuw vanaf die seconde. Na drie nummers achter elkaar die niet af te spelen zijn, stopt het casten.\n\nIn het serverlog staat nu waarom een speaker stopte."
            }
        }
    },
    // release-candidate:1.48.11
    "1.48.11": {
        "titles": {
            "Kima Hub 1.48.11 \u2014 casting plays on when the connection to the speaker drops": "Kima Hub 1.48.11 \u2014 casten speelt door als de verbinding met de speaker wegvalt"
        },
        "summaries": {
            "A playlist that is cast to a speaker no longer stops after a while when the connection between Kima and the speaker drops for a moment.": "Een playlist die je naar een speaker cast stopt niet meer na een tijd als de verbinding tussen Kima en de speaker even wegvalt."
        },
        "items": {
            "fork.14811.castreconnect": {
                "title": "Casten stopt niet meer na een tijd",
                "summary": "Kima verbindt opnieuw met de speaker als de verbinding wegvalt, en de playlist speelt door.",
                "body": "De server van Kima speelt zelf af op de speaker en geeft hem de playlist een aantal nummers tegelijk. Viel de verbinding tussen de server en de speaker even weg, dan gaf de server het op. De speaker speelde de nummers die hij nog had en viel daarna stil, tot je je telefoon pakte en opnieuw begon.\n\nVanaf deze versie verbindt de server opnieuw met de speaker en gaat hij verder met wat er speelt. Heeft de speaker al zijn nummers al gespeeld, dan krijgt hij de playlist vanaf het volgende nummer.\n\nEen speaker die je tijdens het casten uitzet, wordt nog maximaal twee minuten als castend getoond."
            }
        }
    },
    // release-candidate:1.48.10
    "1.48.10": {
        "titles": {
            "Kima Hub 1.48.10 \u2014 an older image no longer runs on a newer database": "Kima Hub 1.48.10 \u2014 een oudere image draait niet meer op een nieuwere database"
        },
        "summaries": {
            "An image now refuses to start on a database that a newer version has already updated, and the image tag latest follows the newest stable version.": "Een image weigert nu te starten op een database die een nieuwere versie al heeft bijgewerkt, en de image-tag latest volgt de nieuwste stabiele versie."
        },
        "items": {
            "fork.14810.newerdb": {
                "title": "Bescherming tegen teruggaan naar een oudere versie",
                "summary": "Een oudere image stopt bij het starten in plaats van op een nieuwere database te draaien.",
                "body": "Als een nieuwere versie van Kima de database heeft bijgewerkt, kan een oudere versie er niet mee werken. Tot nu toe startte zo'n oudere image toch. Het leek dan een lege installatie, en de apps die je had gekoppeld gooiden hun koppeling weg.\n\nVanaf deze versie controleert de image dit eerst. Is de database nieuwer dan de image, dan stopt hij, meldt dat in het containerlog en verandert niets. Zet de image-tag terug op de versie die je draaide, of op een nieuwere, en Kima start weer zoals voorheen."
            },
            "fork.14810.latest": {
                "title": "De tag latest volgt de nieuwste versie",
                "summary": "ghcr.io/oxygengs/kima-hub:latest wijst nu naar de nieuwste stabiele versie.",
                "body": "De image-tag latest was blijven staan op versie 1.10.0. Vanaf deze versie verhuist hij mee met elke stabiele release, zodat een pull genoeg is om bij te werken.\n\nEen genummerde tag zoals v1.48.10 houdt een installatie nog steeds op de versie die je koos. Maak een back-up van het datavolume voordat je bijwerkt."
            }
        }
    },
    // release-candidate:1.48.9
    "1.48.9": {
        "titles": {
            "Kima Hub 1.48.9 \u2014 Debian security update in the image": "Kima Hub 1.48.9 \u2014 Debian-beveiligingsupdate in de image"
        },
        "summaries": {
            "The image now carries a Debian security update for the packages that manage system accounts. Nothing changes in how Kima works.": "De image bevat nu een Debian-beveiligingsupdate voor de pakketten die systeemaccounts beheren. Aan de werking van Kima verandert niets."
        },
        "items": {
            "fork.1489.debian": {
                "title": "Debian-beveiligingsupdate",
                "summary": "De image heeft de nieuwste Debian-fix voor de accounthulpmiddelen van het systeem.",
                "body": "Debian heeft een fix uitgebracht voor een fout in de pakketten die de accounts van het systeem zelf beheren (passwd en login.defs, CVE-2026-150246). De image van versie 1.48.8 is v\u00f3\u00f3r die fix gebouwd. Deze versie heeft hem.\n\nKima zelf is gelijk aan 1.48.8. Werk bij zoals je gewend bent; je bibliotheek en instellingen blijven zoals ze zijn."
            }
        }
    },
    // release-candidate:1.48.8
    "1.48.8": {
        "titles": {
            "Kima Hub 1.48.8 \u2014 Shuffle and repeat on a speaker, and your AcoustID key": "Kima Hub 1.48.8 \u2014 Shuffle en herhalen op een speaker, en je AcoustID-sleutel"
        },
        "summaries": {
            "While you cast, shuffle, repeat and changes to the queue now reach the speaker. Settings has a new field for your own AcoustID key, which AcoustID asks for from 1 January 2027.": "Tijdens het casten komen shuffle, herhalen en wijzigingen in de wachtrij nu aan bij de speaker. In Instellingen staat een nieuw veld voor je eigen AcoustID-sleutel, waar AcoustID vanaf 1 januari 2027 om vraagt."
        },
        "items": {
            "fork.1488.cast": {
                "title": "Shuffle, herhalen en de wachtrij op een speaker",
                "summary": "Wat je tijdens het casten in de speler verandert, komt nu aan bij de speaker.",
                "body": "Tijdens het casten speelde de speaker alleen de lijst die hij bij de start kreeg. Nu volgt hij de speler in je browser: zet shuffle aan of uit, kies herhalen of voeg een nummer toe aan de wachtrij, en de speaker doet hetzelfde. Het nummer dat speelt, speelt gewoon door.\n\nDe Android-app krijgt dit in een latere versie van de app."
            },
            "fork.1488.acoustid": {
                "title": "Je eigen AcoustID-sleutel",
                "summary": "AcoustID vraagt vanaf 1 januari 2027 om je eigen sleutel. Je kunt hem nu al invullen.",
                "body": "Kima herkent nummers aan hun geluid met AcoustID. Vanaf 1 januari 2027 antwoordt AcoustID alleen als je eigen gebruikerssleutel wordt meegestuurd. De sleutel is gratis: log in op acoustid.org en kopieer hem van je accountpagina.\n\nEen beheerder vult hem in onder Instellingen, Artwork, in het veld AcoustID-gebruikerssleutel. Zonder sleutel stopt het herkennen van nummers aan hun geluid op die datum; al het andere blijft werken."
            }
        }
    },
    // release-candidate:1.48.7
    "1.48.7": {
        "titles": {
            "Kima Hub 1.48.7 \u2014 Previous works on a speaker": "Kima Hub 1.48.7 \u2014 Vorige werkt op een speaker"
        },
        "summaries": {
            "While you cast, Previous goes to the song before the one you started with, and picking two lists quickly no longer restarts the speaker with the wrong one.": "Tijdens casten gaat Vorige naar het nummer v\u00f3\u00f3r het nummer waarmee je begon, en twee lijsten snel na elkaar kiezen start de speaker niet meer opnieuw met de verkeerde lijst."
        },
        "items": {
            "fork.1487.cast": {
                "title": "Vorige werkt op een speaker",
                "summary": "Vorige bereikt het nummer v\u00f3\u00f3r het nummer waarmee het casten begon.",
                "body": "Als je midden in een lijst begon met casten, startte Vorige alleen hetzelfde nummer opnieuw. Vorige gaat nu naar het nummer ervoor, en de lijst speelt vanaf daar verder.\n\nAls je tijdens het casten snel na elkaar twee lijsten koos, stopte de speaker en begon hij opnieuw met de eerste van de twee. De speaker blijft nu spelen en neemt de lijst die je als laatste koos."
            }
        }
    },
    // release-candidate:1.48.6
    "1.48.6": {
        "titles": {
            "Kima Hub 1.48.6 \u2014 An imported playlist is there at once": "Kima Hub 1.48.6 \u2014 Een ge\u00efmporteerde afspeellijst staat er meteen"
        },
        "summaries": {
            "A playlist you import by link appears as soon as the import starts, with the songs you already have, and fills up while the missing songs download.": "Een afspeellijst die je via een link importeert verschijnt zodra de import start, met de nummers die je al hebt, en vult zich aan terwijl de ontbrekende nummers worden gedownload."
        },
        "items": {
            "fork.1486.import": {
                "title": "Een ge\u00efmporteerde afspeellijst staat er meteen",
                "summary": "De afspeellijst verschijnt bij de start van de import en vult zich aan terwijl de downloads lopen.",
                "body": "Een ge\u00efmporteerde afspeellijst verscheen pas nadat het laatste ontbrekende nummer was gedownload. Bij een lange lijst kon dat lang duren.\n\nDe afspeellijst verschijnt nu zodra de import start. De nummers die je al hebt staan er meteen in. Nummers die nog moeten komen staan als wachtend op hun eigen plek in de lijst, en nemen die plek in zodra hun download binnen is.\n\nJe krijgt \u00e9\u00e9n melding als de import klaar is. Annuleer je een import, dan blijft de afspeellijst staan als er al nummers in zitten."
            }
        }
    },
    // release-candidate:1.48.5
    "1.48.5": {
        "titles": {
            "Kima Hub 1.48.5 \u2014 Casting: the right volume, and another playlist plays on": "Kima Hub 1.48.5 \u2014 Casten: het juiste volume, en een andere afspeellijst speelt door"
        },
        "summaries": {
            "While casting, the volume slider shows the speaker's real volume instead of full, and picking another playlist plays on the same speaker instead of ending the cast.": "Tijdens het casten toont de volumeschuif het echte volume van de speaker in plaats van vol open, en een andere afspeellijst kiezen speelt door op dezelfde speaker in plaats van het casten te stoppen."
        },
        "items": {
            "fork.1485.fixes": {
                "title": "Casten: het juiste volume, en een andere afspeellijst speelt door",
                "summary": "De volumeschuif toont wat de speaker echt doet, en een andere afspeellijst stopt het casten niet meer.",
                "body": "Tijdens het casten stond de volumeschuif altijd vol open, wat het volume van de speaker ook was. De schuif toont nu het echte volume van de speaker, in de webapp en in de Android-app.\n\nWie tijdens het casten een andere afspeellijst of een ander album koos, moest daarna opnieuw de speaker kiezen: het casten stopte. De speaker krijgt de nieuwe nummers nu terwijl hij blijft spelen.\n\nAndroid-app 0.7.2-beta.1 hoort hierbij: tijdens het casten regelen de volumeknoppen van de telefoon het volume van de speaker, en de melding en het vergrendelscherm tonen wat de speaker speelt."
            }
        }
    },
    // release-candidate:1.48.4
    "1.48.4": {
        "titles": {
            "Kima Hub 1.48.4 \u2014 Large files, podcast feeds and safer defaults": "Kima Hub 1.48.4 \u2014 Grote bestanden, podcastfeeds en veiligere standaardinstellingen"
        },
        "summaries": {
            "Songs over 2 GiB now appear in your library, a podcast feed with a wrong figure no longer loses new episodes, and a server fault no longer counts as a wrong password.": "Nummers boven 2 GiB verschijnen nu in je bibliotheek, een podcastfeed met een fout getal verliest geen nieuwe afleveringen meer, en een serverfout telt niet meer als fout wachtwoord."
        },
        "items": {
            "fork.1484.fixes": {
                "title": "Grote bestanden, podcastfeeds en veiligere standaardinstellingen",
                "summary": "Zeer grote nummers worden opgenomen, podcastfeeds met een fout getal leveren nog steeds nieuwe afleveringen, en inloggen en de standaardinstellingen zijn veiliger.",
                "body": "Een muziekbestand boven 2 GiB, zoals een lange hi-res WAV of DSF, stond als scanfout in de lijst en verscheen nooit; het wordt nu bij de volgende bibliotheekscan opgenomen. De eerste start na deze update wijzigt hoe bestandsgroottes worden opgeslagen, wat bij een grote bibliotheek even kan duren.\n\nEen podcastfeed die een verkeerde grootte, lengte, afleveringsnummer of datum vermeldt, houdt de nieuwe afleveringen van die show niet meer tegen; het foute getal telt als onbekend.\n\nEen serverfout terwijl je wachtwoord wordt gecontroleerd, op het web of in een Subsonic-app, telt niet meer als een van de 20 foute pogingen die een account 15 minuten blokkeren.\n\nVoor beheerders: een lege ALLOWED_ORIGINS-instelling telt nu als niet ingesteld in plaats van elke pagina te weigeren, en het voorbeeld docker-compose.yml zet Postgres en Redis niet meer open voor het hele netwerk."
            }
        }
    },
    // release-candidate:1.48.3
    "1.48.3": {
        "titles": {
            "Kima Hub 1.48.3 \u2014 Clearer enrichment failures": "Kima Hub 1.48.3 \u2014 Duidelijkere verrijkingsfouten"
        },
        "summaries": {
            "The failures under Library enrichment say what went wrong in words, in your language, and a song AcoustID refuses is no longer asked again and again.": "De fouten onder Bibliotheekverrijking zeggen in woorden en in je eigen taal wat er misging, en een nummer dat AcoustID weigert wordt niet steeds opnieuw gevraagd."
        },
        "items": {
            "fork.1483.failures": {
                "title": "Duidelijkere verrijkingsfouten",
                "summary": "De lijst met fouten in Instellingen zegt in woorden waarom iets mislukte, en een verzoek dat AcoustID weigert wordt afgesloten in plaats van eindeloos opnieuw geprobeerd.",
                "body": "Onder Instellingen \u2192 Bibliotheekverrijking toonde de lijst met fouten codes zoals INCONCLUSIVE en, bij nummers die AcoustID niet wilde opzoeken, alleen het getal 400. De code staat er nu in woorden in je eigen taal (bijvoorbeeld \"Wordt opnieuw geprobeerd\" of \"Beschadigd bestand\"), en bij een nummer dat AcoustID weigert staat nu de reden van AcoustID zelf, zoals een ongeldige vingerafdruk. Zo'n nummer werd bij elke nieuwe poging opnieuw gevraagd, met hetzelfde antwoord; het wordt nu meteen afgesloten, en \"Mislukte onderdelen opnieuw proberen\" vraagt het nog \u00e9\u00e9n keer. De knop die de lijst opent heet nu gewoon \"Fouten tonen\". Nummers waarvan het bestand niet gevonden wordt, verdwijnen uit de lijst zodra een bibliotheekscan heeft gezien dat het bestand weg is."
            }
        }
    },
    // release-candidate:1.48.2
    "1.48.2": {
        "titles": {
            "Kima Hub 1.48.2 \u2014 The vibe map no longer waits for ever": "Kima Hub 1.48.2 \u2014 De vibe-kaart wacht niet meer eindeloos"
        },
        "summaries": {
            "The vibe map could keep saying it was charting your library for days, a few dozen tracks short of the total. It now waits only for analysis the server is still going to do.": "De vibe-kaart kon dagenlang blijven zeggen dat hij je bibliotheek in kaart bracht, een paar tientallen nummers onder het totaal. Hij wacht nu alleen nog op analyses die de server echt nog gaat doen."
        },
        "items": {
            "fork.1482.vibemap": {
                "title": "De vibe-kaart wacht niet meer op nummers die niet geanalyseerd worden",
                "summary": "Nummers waarvan het bestand weg is, en klankvectoren waarvan de analyse mislukte, hielden de kaart tegen met een teller die het totaal nooit haalde. Dat doen ze niet meer.",
                "body": "De vibe-kaart wordt getekend zodra elk nummer dat geanalyseerd kan worden, geanalyseerd is. Hij telde ook twee soorten nummers mee waar de server zelf nooit meer naar terugkeert: een nummer waarvan het bestand niet meer in de bibliotheek staat, en de klankvector van een nummer waarvan de analyse mislukte. Stond er \u00e9\u00e9n daarvan in de bibliotheek, dan zei de pagina \"8.213 van 8.250 nummers geanalyseerd\" en kwam hij niet verder. De kaart wacht nu alleen op werk dat de server nog gaat doen. Een overgeslagen nummer verschijnt op de kaart zodra het bestand terug is of de analyse alsnog lukt. Je hoeft niets te doen: de kaart wordt binnen een paar minuten na het bijwerken getekend."
            }
        }
    },
    // release-candidate:1.48.1
    "1.48.1": {
        "titles": {
            "Kima Hub 1.48.1 \u2014 A library scan and the daily cleanup no longer collide": "Kima Hub 1.48.1 \u2014 Een bibliotheekscan en de dagelijkse opruiming botsen niet meer"
        },
        "summaries": {
            "A song could be left out of a library scan, or an album dropped from the library until the next scan, when the scan ran at the same moment as the cleanup of artists without albums. That can no longer happen.": "Een nummer kon bij een bibliotheekscan worden overgeslagen, of een album kon tot de volgende scan uit de bibliotheek verdwijnen, als de scan op hetzelfde moment liep als het opruimen van artiesten zonder albums. Dat kan niet meer gebeuren."
        },
        "items": {
            "fork.1481.scanrace": {
                "title": "Een scan en de opruiming zitten elkaar niet meer in de weg",
                "summary": "Het eerste album van een nieuwe artiest kon verloren gaan als de opruiming van artiesten zonder albums precies liep op het moment dat een scan het toevoegde. De opruiming wacht nu op de scan, en de scan probeert een bestand opnieuw.",
                "body": "Kort nadat de server start, eens per dag en aan het einde van elke scan verwijdert Kima Hub artiesten die geen album hebben. Een scan voegt eerst een nieuwe artiest toe en een ogenblik later het album. Liep de opruiming daar precies tussenin, dan meldde de scan een databasefout voor dat nummer en sloeg het over tot de volgende scan; een fractie later kon de opruiming het zojuist toegevoegde album weghalen, ook tot de volgende scan. Je muziekbestanden zijn nooit aangeraakt. De opruiming controleert en verwijdert nu in \u00e9\u00e9n stap die wacht op een scan die aan het schrijven is, en een scan die zijn artiest niet meer vindt, verwerkt het bestand nog een keer. Je hoeft niets te doen; een overgeslagen nummer komt terug bij de volgende scan."
            }
        }
    },
    // release-candidate:1.48.0
    "1.48.0": {
        "titles": {
            "Kima Hub 1.48.0 \u2014 Administrator rights for a linked computer": "Kima Hub 1.48.0 \u2014 Beheerdersrechten voor een gekoppelde computer"
        },
        "summaries": {
            "An administrator who links the Kima Hub desktop app can now give that computer administrator rights. Phones stay without them, and nothing changes unless you choose it.": "Een beheerder die de Kima Hub-desktop-app koppelt, kan die computer nu beheerdersrechten geven. Telefoons blijven zonder, en er verandert niets tenzij je ervoor kiest."
        },
        "items": {
            "fork.1480.admin": {
                "title": "Geef een gekoppelde computer beheerdersrechten",
                "summary": "Als je als beheerder de koppeling van de desktop-app goedkeurt, kun je die computer met een schakelaar de server laten beheren. Die staat standaard uit.",
                "body": "Tot nu toe kon een ge\u00efnstalleerde app de server nooit beheren, ook niet als je account beheerder is. Voor de Kima Hub-desktop-app kun je nu anders beslissen: als je de koppeling goedkeurt in Instellingen \u2192 Externe apps, geeft een schakelaar die computer beheerdersrechten. Iedereen die de app op die computer kan gebruiken, kan dan de server beheren; daarom staat de schakelaar standaard uit. Hij wordt nooit aangeboden voor een telefoon of aan een gewone gebruiker, en een app kan er niet zelf om vragen. Een computer met de rechten is gemarkeerd in de lijst met gekoppelde apparaten; verwijder hem daar om de rechten in te trekken. Een computer die al gekoppeld is, moet zich afmelden en opnieuw koppelen. Hiervoor is desktop-app 0.3.0-beta.1 nodig."
            },
            "fork.1480.pairing": {
                "title": "Een goedkeuring geldt voor het apparaat dat je zag",
                "summary": "Bij het goedkeuren van een koppeling wordt het apparaat nu aangewezen met zijn koppelnummer. Heeft een ander apparaat zijn plek ingenomen, dan wordt er niets goedgekeurd.",
                "body": "De pagina waar je een nieuw apparaat goedkeurt, toont de naam en een kort nummer dat het apparaat ook laat zien. De goedkeuring bevat nu dat nummer. Is het apparaat waar je naar keek weg en wacht er een ander op zijn plek, dan keurt de server niets goed en meldt de pagina dat er een ander apparaat wacht."
            }
        }
    },
    // release-candidate:1.47.0
    "1.47.0": {
        "titles": {
            "Kima Hub 1.47.0 \u2014 Play on a speaker from the Android app": "Kima Hub 1.47.0 \u2014 Afspelen op een speaker vanuit de Android-app"
        },
        "summaries": {
            "The server now gives the Android app what it needs to play on a Cast speaker and to control it. Casting from the web app works as before.": "De server geeft de Android-app nu wat die nodig heeft om op een Cast-speaker af te spelen en die te bedienen. Casten vanuit de webapp werkt zoals voorheen."
        },
        "items": {
            "fork.1470.apps": {
                "title": "Android Auto, een widget en speakers in de Android-app",
                "summary": "De volgende testversie van de Android-app werkt in de auto, heeft een widget voor het startscherm en kan op een Cast-speaker afspelen. Voor afspelen op een speaker is deze serverversie nodig.",
                "body": "De nieuwe testversie van de Kima Hub-app voor Android (android-v0.5.0-beta.1, op de releasepagina van het project) toont je bibliotheek in Android Auto, met zoeken via spraak. Er komt een widget voor het startscherm bij, een tegel in de snelle instellingen en snelkoppelingen op het app-pictogram. De app kan de muziek ook overdragen aan een Cast-speaker in je netwerk, die bedienen en de muziek weer terughalen naar de telefoon. Net als in de webapp speelt de server op de speaker af, dus de muziek gaat door als de telefoon in slaap valt. De auto en de widget werken met elke server; de speakerknop verschijnt alleen als de server deze versie of nieuwer draait."
            },
            "fork.1470.cast": {
                "title": "Duidelijkere antwoorden als casten mislukt",
                "summary": "Als een speaker niet bereikbaar is of niet kan afspelen, zegt de server nu welke reden het was, zodat een app het in jouw taal kan uitleggen.",
                "body": "Elke weigering om een cast te starten of te bedienen heeft nu een korte code naast de zin: de speaker is weg, de speaker is niet bereikbaar, niets in de wachtrij kan op een speaker worden afgespeeld, enzovoort. Spoelen of het volume wijzigen zonder waarde wordt geweigerd in plaats van geraden. Casten vanuit de webapp werkt zoals voorheen."
            }
        }
    },
    // release-candidate:1.46.0
    "1.46.0": {
        "titles": {
            "Kima Hub 1.46.0 \u2014 Podcasts, audiobooks and more, in the Android app": "Kima Hub 1.46.0 \u2014 Podcasts, luisterboeken en meer, in de Android-app"
        },
        "summaries": {
            "The server now gives the Android app what it needs for podcasts, audiobooks, notifications, search by sound, Discover Weekly and Release Radar. Nothing changes in the web app.": "De server geeft de Android-app nu wat die nodig heeft voor podcasts, luisterboeken, meldingen, zoeken op klank, Wekelijkse ontdekkingen en Release Radar. In de webapp verandert niets."
        },
        "items": {
            "fork.1460.apps": {
                "title": "Podcasts, luisterboeken en meer in de Android-app",
                "summary": "De volgende testversie van de Android-app speelt podcasts en luisterboeken af en toont je meldingen, Wekelijkse ontdekkingen en Release Radar. Daarvoor is deze serverversie nodig.",
                "body": "De nieuwe testversie van de Kima Hub-app voor Android (android-v0.4.0-beta.1, op de releasepagina van het project) brengt de rest van Kima naar de telefoon: podcasts met afleveringen die je offline kunt bewaren, luisterboeken met hoofdstukken, een afspeelsnelheid en spoelknoppen voor gesproken audio, je meldingen, zoeken op klank, Wekelijkse ontdekkingen en Release Radar. Waar je in een aflevering of boek was gebleven, wordt gedeeld met de webapp. Deze onderdelen verschijnen alleen in de app als de server deze versie of nieuwer draait; op een oudere server werkt de app zoals voorheen."
            },
            "fork.1460.podcasts": {
                "title": "Podcastvoortgang wordt gecontroleerd voordat die wordt opgeslagen",
                "summary": "De server bewaart geen luisterpositie meer voor een aflevering die niet bestaat of een show die je niet volgt.",
                "body": "Als een speler opslaat waar je in een podcastaflevering bent, controleert de server nu of de positie een echt getal is en of de aflevering bij een show hoort die je volgt. Luisteren in de webapp werkt zoals voorheen. Er verandert \u00e9\u00e9n ding: een positie die binnenkomt nadat je de show niet meer volgt, wordt niet meer bewaard."
            }
        }
    },
    // release-candidate:1.45.0
    "1.45.0": {
        "titles": {
            "Kima Hub 1.45.0 \u2014 Music for offline, in the Android app": "Kima Hub 1.45.0 \u2014 Muziek voor offline, in de Android-app"
        },
        "summaries": {
            "The Android app can keep albums, playlists and tracks on the phone and play them without a connection; an administrator decides who may. Installed apps never get administrator rights, and the vibe map appears sooner.": "De Android-app kan albums, playlists en nummers op de telefoon bewaren en zonder verbinding afspelen; een beheerder bepaalt wie dat mag. Ge\u00efnstalleerde apps krijgen nooit beheerdersrechten, en de vibe-kaart verschijnt eerder."
        },
        "items": {
            "fork.1450.offline": {
                "title": "Muziek offline bewaren in de Android-app",
                "summary": "De Android-app downloadt muziek en speelt die af zonder verbinding. Een nieuwe schakelaar bepaalt wie dat mag.",
                "body": "De nieuwe testversie van de Kima Hub-app voor Android (android-v0.3.0-beta.1, op de releasepagina van het project) kan albums, playlists en losse nummers op de telefoon bewaren en zonder verbinding afspelen. Likes en afspeelbeurten van zonder verbinding worden later verstuurd, en een afspeelbeurt wordt vastgelegd op het moment dat je luisterde. Instellingen \u2192 Gebruikersbeheer heeft per persoon een derde schakelaar, \"Muziek offline bewaren\", die standaard aanstaat. Zet je hem uit, dan verwijdert de app van die persoon zijn downloads zodra hij de server weer bereikt. De server kan een telefoon niet controleren: zie de schakelaar als een afspraak waar de app zich aan houdt, niet als een slot."
            },
            "fork.1450.appkeys": {
                "title": "Ge\u00efnstalleerde apps zijn nooit beheerder",
                "summary": "Een telefoon- of desktop-app die aan het account van een beheerder is gekoppeld kan luisteren, maar de server niet beheren.",
                "body": "Als een app met een code aan je account koppelt, krijgt hij een eigen sleutel. Zo'n sleutel heeft voortaan nooit beheerdersrechten, ook niet als het account beheerder is: met een verloren telefoon kan niemand gebruikers beheren of serverinstellingen wijzigen. Alles wat je in de app voor jezelf doet, blijft werken. Sleutels die je zelf onder Instellingen aanmaakt zijn ongewijzigd, net als de webapp. In de lijst met apparaten staat bij zo'n sleutel \"Geen beheerdersrechten\"."
            },
            "fork.1450.vibe": {
                "title": "De vibe-kaart verschijnt eerder",
                "summary": "De kaart wacht niet meer op een paar hardnekkige bestanden en laat zien hoe ver de analyse is.",
                "body": "De vibe-kaart wachtte tot elk nummer was geanalyseerd, waardoor een paar bestanden die bleven mislukken hem uren konden tegenhouden. Nu wacht hij alleen op nummers die nog niet zijn geprobeerd, en de pagina zegt hoeveel nummers zijn geanalyseerd terwijl je wacht. Nummers die je hebt verplaatst of hernoemd houden hun analyse en hun plek op de kaart. In de zijbalk opent de kop Playlists nu zelf alle playlists."
            }
        }
    },
    // release-candidate:1.44.0
    "1.44.0": {
        "titles": {
            "Kima Hub 1.44.0 \u2014 Continue at the same second": "Kima Hub 1.44.0 \u2014 Verder op dezelfde seconde"
        },
        "summaries": {
            "Pause a song on one device and continue it on another at the same second: the web app now saves and reads where you are inside a track. A first test version of the Kima Hub Android app is available.": "Pauzeer een nummer op het ene apparaat en ga op een ander verder op dezelfde seconde: de webapp bewaart en leest nu waar je in een nummer bent. Er is een eerste testversie van de Kima Hub-app voor Android."
        },
        "items": {
            "fork.1440.second": {
                "title": "Verder op dezelfde seconde",
                "summary": "De webapp onthoudt waar je in een nummer bent, op al je apparaten.",
                "body": "De webapp bewaart nu hoe ver je in een nummer bent: als je pauzeert, elke halve minuut tijdens het afspelen, en als je het tabblad verlaat. Open Kima op een ander apparaat of herlaad de pagina, en het nummer gaat verder op die seconde in plaats van bij het begin. Een pagina die openstaat maar stil is, volgt binnen een halve minuut; een apparaat dat afspeelt houdt zijn eigen plek. De Kima Hub-app voor Android deed dit al, dus een computer en een telefoon gaan nu bij elkaar verder."
            },
            "fork.1440.android": {
                "title": "De Android-app: een eerste testversie",
                "summary": "Een ondertekende voorversie van de Kima Hub-app voor Android staat op de releasepagina van het project.",
                "body": "De Kima Hub-app voor Android koppelt met je eigen server via een QR-code, speelt je bibliotheek op de achtergrond af en deelt zijn wachtrij met je andere apparaten. Een eerste ondertekende testversie staat als voorversie op de GitHub-releasepagina van het project. De app wordt nog getest: reken op ruwe randjes en laat weten wat je tegenkomt. Voor de webapp en voor Subsonic-apps verandert er niets."
            }
        }
    },
    // release-candidate:1.43.0
    "1.43.0": {
        "titles": {
            "Kima Hub 1.43.0 \u2014 Hearts and linked apps": "Kima Hub 1.43.0 \u2014 Hartjes en gekoppelde apps"
        },
        "summaries": {
            "Like songs with a heart in the web app, link an app to your account with a QR code instead of your password, and see and unlink your devices more easily. The server is also ready for the Kima Hub Android app, which is still being tested.": "Like nummers met een hartje in de webapp, koppel een app aan je account met een QR-code in plaats van je wachtwoord, en bekijk en ontkoppel je apparaten makkelijker. De server is ook klaar voor de Kima Hub-app voor Android, die nog getest wordt."
        },
        "items": {
            "fork.1430.hearts": {
                "title": "Een hartje voor je nummers",
                "summary": "Like nummers in albumlijsten en in de speler.",
                "body": "Nummers hebben een hartje in de albumlijsten (op tablets en grotere schermen), in de spelerbalk en in de volledige speler. Tik erop om een nummer te liken, tik nog eens om dat ongedaan te maken. Het zijn dezelfde likes die een Subsonic-app zoals Symfonium als sterren toont: een ster daar is een hartje hier, en andersom."
            },
            "fork.1430.link": {
                "title": "Een app koppelen zonder je wachtwoord",
                "summary": "Instellingen, Externe apps, Apparaat koppelen: een QR-code of een eenmalige code.",
                "body": "De pagina waarmee je een app aan je account koppelt, heeft nu een vaste plek in Instellingen onder Externe apps. Ze toont een QR-code en een eenmalige code. De app die gekoppeld wil worden toont een getal, en Kima toont hetzelfde getal voordat je goedkeurt, zodat je weet dat je je eigen apparaat goedkeurt. De app krijgt een eigen sleutel; je wachtwoord wordt er nooit op bewaard."
            },
            "fork.1430.devices": {
                "title": "Je apparaten kennen en ontkoppelen",
                "summary": "De apparatenlijst noemt de app achter elke sleutel, en bij een nieuw wachtwoord kun je alles ontkoppelen.",
                "body": "De lijst met gekoppelde apparaten zegt welke app een sleutel gebruikt, zodra die app verbinding heeft gemaakt. Als je je wachtwoord wijzigt, kun je \u2018Ook alle apps en apparaten ontkoppelen\u2019 aanvinken: elke app en Subsonic-client moet dan opnieuw gekoppeld worden. Laat je het vakje leeg, dan verandert er voor hen niets. Gebruik het na het verliezen van een telefoon."
            },
            "fork.1430.android": {
                "title": "Klaar voor de Android-app",
                "summary": "De server heeft nu wat de Kima Hub-app voor Android nodig heeft. De app zelf is nog niet uitgebracht.",
                "body": "Er wordt een Kima Hub-app voor Android gebouwd en getest: die koppelt met je eigen server, speelt je bibliotheek op de achtergrond af en deelt zijn wachtrij met je andere apparaten. Deze versie van de server bevat alles wat die app nodig heeft. De app is nog niet te downloaden; voor de webapp en voor Subsonic-apps verandert er niets."
            }
        }
    },
    // release-candidate:1.42.0
    "1.42.0": {
        "titles": {
            "Kima Hub 1.42.0 \u2014 Cleaner and more reliable": "Kima Hub 1.42.0 \u2014 Opgeruimd en betrouwbaarder"
        },
        "summaries": {
            "Kima Connect makes way for casting to speakers and TVs, songs that moved on disk play again, and over a hundred bugs across the player, pages, Subsonic and the server are fixed.": "Kima Connect maakt plaats voor casten naar speakers en tv's, verplaatste nummers spelen weer, en meer dan honderd bugs in de speler, pagina's, Subsonic en de server zijn opgelost."
        },
        "items": {
            "fork.1420.casting": {
                "title": "Afspelen op speakers en tv's",
                "summary": "De Connect-knop is nu een Cast-knop voor speakers en tv's.",
                "body": "Kima Connect, waarmee je afspelen tussen je eigen browsers en telefoons verplaatste, is verwijderd. De knop in de speler opent nu meteen de lijst met speakers: kies een Chromecast-speaker, soundbar of tv en Kima speelt daar. Wil je op een ander apparaat verder, open Kima daar en druk op afspelen."
            },
            "fork.1420.moved": {
                "title": "Verplaatste nummers spelen weer",
                "summary": "Nummers waarvan het bestand verplaatst of hernoemd is, spelen weer, met likes en afspeellijsten intact.",
                "body": "Als een bestand verplaatst of hernoemd werd, indexeerde Kima het opnieuw als nieuw nummer en bleef het oude item als ontbrekend staan. Afspeellijsten, likes en luistergeschiedenis bleven naar het oude item wijzen, waardoor die nummers niet speelden en de Bibliotheekdokter ze als ontbrekend telde. Kima koppelt zulke items nu aan het bestand op zijn nieuwe plek, automatisch bij het opstarten en na elke scan. Nummers die echt weg zijn, blijven als ontbrekend staan."
            },
            "fork.1420.player": {
                "title": "Een stabielere speler",
                "summary": "Shuffle, de slaaptimer, zoeken in een nummer en luisterboekvoortgang doen wat je verwacht.",
                "body": "Shuffle houdt zijn volgorde na herladen, de slaaptimer werkt ook als de volledige speler dicht is, Volgende werkt met herhaal-\u00e9\u00e9n, een klik op de tijdbalk springt \u00e9\u00e9n keer, en de voortgang van luisterboeken en podcasts wordt bewaard als je naar iets anders overschakelt. Overslaan op een ander apparaat laat dit apparaat niet meer het oude nummer spelen."
            },
            "fork.1420.apps": {
                "title": "Beter met Subsonic-apps",
                "summary": "Apps zoals Symfonium krijgen de formaten, bitrates, podcasts en zoekresultaten waar ze om vragen.",
                "body": "Podcastafleveringen spelen in Subsonic-apps, de bitrate die een app vraagt wordt gerespecteerd, zoekresultaten scrollen zonder sprongen of dubbelingen, en wijzigingen in afspeellijsten blijven gelijk met wat de app toont."
            },
            "fork.1420.fixes": {
                "title": "Overal veel fixes",
                "summary": "Sessies overleven een herstart van de server, pagina's zijn volledig vertaald en enkele rechtenlekken zijn gedicht.",
                "body": "Je blijft ingelogd als de server kort herstart, slepen in afspeellijsten landt waar je loslaat, releasedatums verschuiven niet meer een dag, en meer teksten zijn vertaald. Op de server worden rechten strenger gecontroleerd, kunnen twee mensen die Kima tegelijk instellen niet meer allebei beheerder worden, en worden Discover-downloads zorgvuldiger afgehandeld."
            }
        }
    },
    // release-candidate:1.41.2
    "1.41.2": {
        "titles": {
            "Kima Hub 1.41.2 \u2014 Casting that just works": "Kima Hub 1.41.2 \u2014 Casten dat gewoon werkt"
        },
        "summaries": {
            "While Kima plays on a speaker, the song you tap plays there; speakers are also found when you open Kima on your own domain; and player menus open over the side panel.": "Terwijl Kima op een speaker speelt, speelt het nummer waarop je tikt daar; speakers worden ook gevonden als je Kima via je eigen domein opent; en spelermenu's openen boven het zijpaneel."
        },
        "items": {
            "fork.1412.speaker-play": {
                "title": "Het nummer dat je kiest speelt op de speaker",
                "summary": "Tik je op een nummer tijdens het casten, dan speelt het op de speaker.",
                "body": "Terwijl Kima op een speaker speelde, begon een nummer waarop je tikte op je telefoon of computer, en ging de speaker door met de oude wachtrij. Nu spelen het nummer waarop je tikt en de nummers erna op de speaker waarnaar je cast. Afspelen, pauzeren, volgende en vorige in de gewone speler bedienen de speaker ook. Stop je met casten, dan spelen nummers weer op je eigen apparaat. Tip: als een app zoals Symfonium ook naar dezelfde speaker castte, stop daar eerst met casten."
            },
            "fork.1412.find-anywhere": {
                "title": "Speakers overal gevonden",
                "summary": "Je speakers verschijnen ook als je Kima via je eigen webadres opent.",
                "body": "Als je Kima via je eigen webadres opende, bijvoorbeeld via een tunnel of proxy, wist Kima niet in welk thuisnetwerk het moest zoeken en bleef het castmenu leeg. Kima probeert nu ook de netwerken die thuisrouters standaard gebruiken en onthoudt waar het je speakers vond, zodat ze verschijnen zonder dat je een IP-adres hoeft in te vullen."
            },
            "fork.1412.menus": {
                "title": "Spelermenu's boven het zijpaneel",
                "summary": "Sound Lab en het castmenu openen boven het zijpaneel.",
                "body": "Met het zijpaneel rechts open, openden de menu's Sound Lab en casten van de speler erachter. Ze openen nu erboven."
            }
        }
    },
    // release-candidate:1.41.1
    "1.41.1": {
        "titles": {
            "Kima Hub 1.41.1 \u2014 Speakers without setup": "Kima Hub 1.41.1 \u2014 Speakers zonder instellen"
        },
        "summaries": {
            "Kima now finds Chromecast speakers and TVs on your home network by itself: open the cast menu and tap your speaker.": "Kima vindt Chromecast-speakers en -tv's in je thuisnetwerk nu zelf: open het castmenu en tik op je speaker."
        },
        "items": {
            "fork.1411.speakers": {
                "title": "Speakers zonder instellen",
                "summary": "Je speakers verschijnen vanzelf in het castmenu.",
                "body": "Open het castmenu naast de speler: Kima zoekt in het thuisnetwerk van je telefoon of computer en toont je Chromecast-speakers en -tv's, ook soundbars met ingebouwde Chromecast. Tik erop en de muziek speelt daar. Je hoeft een speaker niet meer via zijn IP-adres toe te voegen of het Docker-netwerk aan te passen; die optie blijft onder Staat je speaker er niet bij? voor de zeldzame speaker die niet gevonden wordt."
            }
        }
    },
    // release-candidate:1.41.0
    "1.41.0": {
        "titles": {
            "Kima Hub 1.41.0 \u2014 Play on your speakers": "Kima Hub 1.41.0 \u2014 Afspelen op je speakers"
        },
        "summaries": {
            "Kima now plays on Chromecast speakers and TVs from the server, the way Spotify Connect works, and Subsonic apps such as Symfonium see every song in your playlists again.": "Kima speelt nu vanaf de server af op Chromecast-speakers en -tv's, zoals Spotify Connect, en Subsonic-apps zoals Symfonium zien weer alle nummers in je afspeellijsten."
        },
        "items": {
            "fork.1410.speakers": {
                "title": "Afspelen op je speakers",
                "summary": "Kies een speaker of tv in het castmenu; de Kima-server speelt erop af en je telefoon is de afstandsbediening.",
                "body": "Open het castmenu naast de speler en kies een speaker onder Speakers en tv's. Je wachtrij speelt daar verder vanaf het huidige nummer. De Kima-server speelt zelf af op de speaker, dus de muziek gaat door als je telefoon in slaap valt of weggaat, en het werkt in elke browser, ook op een iPhone. Vorige, afspelen/pauzeren, volgende, doorspoelen en volume gaan rechtstreeks naar de speaker, en op elke pagina staat een balk Speelt op. Vindt Kima je speaker niet, dan voegt een beheerder hem in hetzelfde menu toe via zijn IP-adres; de Google Home-app toont dat adres bij de instellingen van de speaker. Dit vervangt casten vanuit Chrome."
            },
            "fork.1410.symfonium": {
                "title": "Alle nummers in Symfonium-afspeellijsten",
                "summary": "Apps zoals Symfonium zien de afspeellijsten weer compleet.",
                "body": "Een volledige synchronisatie van apps zoals Symfonium kon tegen Kima's limiet per minuut aanlopen, en de geweigerde verzoeken lieten nummers weg uit de bibliotheek van de app en daarmee uit de afspeellijsten. De limiet is nu net zo ruim als die van de web-app en hoesjes tellen niet meer mee. Doe na de update \u00e9\u00e9n keer een volledige synchronisatie in de app."
            }
        }
    },
    // release-candidate:1.40.0
    "1.40.0": {
        "titles": {
            "Kima Hub 1.40.0 \u2014 Cast to a Chromecast": "Kima Hub 1.40.0 \u2014 Casten naar een Chromecast"
        },
        "summaries": {
            "Cast your queue to a Chromecast, use the cast menu comfortably on phones, and keep Subsonic apps such as Symfonium playing from song to song.": "Cast je wachtrij naar een Chromecast, gebruik het castmenu gemakkelijk op je telefoon en laat Subsonic-apps zoals Symfonium van nummer naar nummer doorspelen."
        },
        "items": {
            "fork.1400.chromecast": {
                "title": "Casten naar een Chromecast",
                "summary": "Speel je wachtrij af op een Chromecast vanuit het castmenu, in Chrome.",
                "body": "Open het castmenu en kies Casten naar een Chromecast. Je wachtrij speelt op de Chromecast vanaf het huidige nummer en dezelfde plek, en de muziek op je telefoon of computer pauzeert. Tijdens het casten heeft het menu vorige, afspelen/pauzeren, volgende en Casten stoppen. Casten werkt in Chrome op Android en op computers; browsers op een iPhone en Firefox kunnen niet casten. Podcasts en luisterboeken kunnen nog niet gecast worden."
            },
            "fork.1400.connectmobile": {
                "title": "Castmenu past op telefoons",
                "summary": "Het castmenu valt op telefoons niet meer buiten beeld.",
                "body": "Op telefoons viel het castmenu over de linkerrand van het scherm. Het opent nu over de breedte van het scherm en scrolt als het hoger is dan het scherm. Op computers opent het zoals voorheen naast de knop."
            },
            "fork.1400.subsonic": {
                "title": "Subsonic-apps spelen door",
                "summary": "Apps zoals Symfonium stoppen niet meer aan het einde van een nummer.",
                "body": "Apps zoals Symfonium doen veel verzoeken terwijl ze je bibliotheek bijwerken en hoesjes laden. Kwam een app aan Kima's limiet per minuut, dan werd het verzoek voor het volgende nummer geweigerd en stopte het afspelen tot je zelf op volgende drukte. Nummers afspelen en downloaden telt niet meer mee voor die limiet. Een nummer waarvan het bestand halverwege niet te lezen is, laat de app niet meer eindeloos wachten, en m4a- en Ogg-bestanden geven hun echte formaat door."
            }
        }
    },
    // release-candidate:1.39.1
    "1.39.1": {
        "titles": {
            "Kima Hub 1.39.1 \u2014 The right song in the player": "Kima Hub 1.39.1 \u2014 Het juiste nummer in de speler"
        },
        "summaries": {
            "While a song preview plays, the player now shows that song instead of the paused one.": "Terwijl een voorbeeld speelt, toont de speler nu dat nummer in plaats van het gepauzeerde."
        },
        "items": {
            "fork.1391.preview": {
                "title": "Voorbeelden zichtbaar in de speler",
                "summary": "De speler toont het nummer waarvan je een voorbeeld hoort, niet het gepauzeerde.",
                "body": "Nummers met het label Voorbeeld staan niet in je bibliotheek, dus Kima speelt een kort fragment en pauzeert je muziek. De speler bleef het gepauzeerde nummer tonen, waardoor het leek alsof het verkeerde nummer speelde. Nu toont de speler het voorbeeldnummer met Voorbeeld speelt, wordt de afspeelknop Voorbeeld stoppen en is de rij van het voorbeeld gemarkeerd. Stop je het voorbeeld, dan gaat je muziek verder zoals voorheen."
            }
        }
    },
    // release-candidate:1.39.0
    "1.39.0": {
        "titles": {
            "Kima Hub 1.39.0 \u2014 A leaner image": "Kima Hub 1.39.0 \u2014 Een slanker image"
        },
        "summaries": {
            "The all-in-one image drops a second Python, removing 21 HIGH scanner findings.": "Het all-in-one image laat een tweede Python vallen, goed voor 21 HIGH-scanbevindingen minder."
        },
        "items": {
            "fork.1390.image": {
                "title": "E\u00e9n Python in plaats van twee",
                "summary": "Het image bevat niet langer Debians extra Python 3.13.",
                "body": "Supervisor, de procesbeheerder die de diensten van Kima draaiende houdt, draait nu op de eigen Python 3.11 van het image in plaats van een tweede Python mee te nemen. De imagescan daalt van 516 naar 495 HIGH-bevindingen. Er verandert niets aan hoe Kima werkt en er is geen databasemigratie."
            }
        }
    },
    // release-candidate:1.38.0
    "1.38.0": {
        "titles": {
            "Kima Hub 1.38.0 \u2014 Your language, everywhere": "Kima Hub 1.38.0 \u2014 Jouw taal, overal"
        },
        "summaries": {
            "Your language now follows your account to every device, pages load lighter, and What's New speaks German, French and Spanish.": "Je taal volgt nu je account naar elk apparaat, pagina's laden lichter en Wat is er nieuw spreekt Duits, Frans en Spaans."
        },
        "items": {
            "fork.1380.account": {
                "title": "Jouw taal op elk apparaat",
                "summary": "Kima onthoudt je taal in je account.",
                "body": "Als je bent ingelogd, wordt de taal die je kiest in je account bewaard. Log in op een andere telefoon, computer of tv en Kima opent meteen in die taal. Een taal die Kima alleen uit je browser afleidde, wordt nooit bewaard."
            },
            "fork.1380.lighter": {
                "title": "Lichtere pagina's",
                "summary": "Pagina's in jouw taal zijn kleiner en laden sneller.",
                "body": "Kima stopt niet langer de hele vertaling in elke pagina. Je browser downloadt die \u00e9\u00e9n keer en bewaart haar, en pagina's verschijnen nog steeds meteen in jouw taal, zonder eerst Engels."
            },
            "fork.1380.copy": {
                "title": "Beter Duits, Frans en Spaans",
                "summary": "Releasenotes in jouw taal en soepelere vertalingen.",
                "body": "Wat is er nieuw verschijnt nu ook in het Duits, Frans en Spaans. De vertalingen zijn nagelopen: overal \u00e9\u00e9n woord per begrip, kortere knoplabels en een paar verbeterde zinnen, waaronder de Ontdekken-regel in Statistieken."
            }
        }
    },
    // release-candidate:1.37.0
    "1.37.0": {
        "titles": {
            "Kima Hub 1.37.0 \u2014 Your language from the first page": "Kima Hub 1.37.0 \u2014 Jouw taal vanaf de eerste pagina"
        },
        "summaries": {
            "Kima opens in your browser's language and shows it straight away, without English first.": "Kima opent in de taal van je browser en toont die meteen, zonder eerst Engels."
        },
        "items": {
            "fork.1370.detect": {
                "title": "Jouw taal vanaf het begin",
                "summary": "Nieuwe bezoekers zien Kima in de taal van hun browser.",
                "body": "Bij een eerste bezoek gebruikt Kima de taal van je browser als die beschikbaar is: Duits, Frans, Spaans of Nederlands, en anders Engels. Een taal die je zelf kiest gaat altijd voor en wordt in deze browser onthouden."
            },
            "fork.1370.noflash": {
                "title": "Geen Engelse flits",
                "summary": "Pagina's verschijnen meteen in jouw taal.",
                "body": "Kima bouwt elke pagina nu in jouw taal op voordat die de browser bereikt, dus je ziet niet meer even Engelse tekst terwijl de vertaling laadt. Eerder gemaakte keuzes worden automatisch overgenomen."
            }
        }
    },
    // release-candidate:1.36.0
    "1.36.0": {
        "titles": {
            "Kima Hub 1.36.0 \u2014 Speaks your language": "Kima Hub 1.36.0 \u2014 Spreekt jouw taal"
        },
        "summaries": {
            "Kima now speaks German, French and Spanish too, and loads only the language you use.": "Kima spreekt nu ook Duits, Frans en Spaans, en laadt alleen de taal die je gebruikt."
        },
        "items": {
            "fork.1360.languages": {
                "title": "Deutsch, Fran\u00e7ais, Espa\u00f1ol",
                "summary": "Kies Duits, Frans of Spaans naast Engels en Nederlands.",
                "body": "Elk scherm van Kima is nu beschikbaar in het Duits, Frans en Spaans. Kies je taal in de bovenbalk, het mobiele menu of Instellingen; die wordt in deze browser bewaard. Datums, getallen, relatieve tijden en de labels in Statistieken volgen je keuze. Releasenotes zoals deze blijven voor de nieuwe talen in het Engels."
            },
            "fork.1360.lighter": {
                "title": "Lichter voor iedereen",
                "summary": "Kima downloadt alleen de taal die je gebruikt.",
                "body": "Elke taal laadt nu pas als iemand haar kiest, ook het Nederlands. Engelse pagina's downloaden geen vertalingen meer, en een bewaarde taal begint al te laden voordat de pagina verschijnt. Zinnen met een naam of getal erin worden nu als geheel vertaald, zodat elke taal haar eigen woordvolgorde kan gebruiken."
            }
        }
    },
    // release-candidate:1.35.0
    "1.35.0": {
        "titles": {
            "Kima Hub 1.35.0 \u2014 A newer foundation": "Kima Hub 1.35.0 \u2014 Een nieuwere basis"
        },
        "summaries": {
            "The all-in-one image now runs on Debian 13, with fewer known vulnerabilities and current system libraries.": "Het all-in-one-image draait nu op Debian 13, met minder bekende kwetsbaarheden en actuele systeembibliotheken."
        },
        "items": {
            "fork.1350.debian13": {
                "title": "Debian 13 onder de motorkap",
                "summary": "Het image stapt over van Debian 12 naar Debian 13, met minder bekende kwetsbaarheden.",
                "body": "Het all-in-one-image van Kima wordt nu gebouwd op Debian 13 met actuele systeembibliotheken, waaronder FFmpeg 7.1. De scan van het image daalt van 553 naar 516 ernstige en van 17 naar 10 kritieke meldingen. PostgreSQL blijft op versie 16 en de audio-analyse houdt dezelfde gevalideerde Python-versies, dus je bibliotheek, geluidsanalyse en GPU-instelling gaan gewoon mee."
            },
            "fork.1350.reindex": {
                "title": "Eenmalig indexen herbouwen bij de eerste start",
                "summary": "De eerste start na de update bouwt de tekstindexen van de database \u00e9\u00e9n keer opnieuw op.",
                "body": "Debian 13 sorteert tekst net iets anders, daarom bouwt de eerste start de tekstindexen van de database opnieuw op voordat Kima opent. Bij grote bibliotheken kan dat een paar minuten duren; latere herstarts slaan het over. Maak v\u00f3\u00f3r het updaten een koude back-up van /data: terug naar v1.34.1 of ouder kan daarna alleen met die kopie van v\u00f3\u00f3r de update."
            }
        }
    },
    // release-candidate:1.34.1
    "1.34.1": {
        "titles": {
            "Kima Hub 1.34.1 \u2014 Finishing touches": "Kima Hub 1.34.1 \u2014 De laatste puntjes op de i"
        },
        "summaries": {
            "Buttons in the new style, the last texts translated into Dutch, and quieter code and tests behind the scenes.": "Knoppen in de nieuwe stijl, de laatste teksten in het Nederlands, en rustigere code en tests achter de schermen."
        },
        "items": {
            "fork.1341.polish": {
                "title": "Knoppen en vertalingen",
                "summary": "Elke knop volgt het nieuwe ontwerp en de laatste Engelstalige teksten zijn vertaald.",
                "body": "De gedeelde knoppen hebben nu dezelfde afgeronde vorm, dunne randen en focusrand in accentkleur als de rest van het nieuwe ontwerp, met de accentkleur uit je huisstijl. De titel van Luisterboeken, de onboarding, de tellers en selectieknoppen bij het importeren van afspeellijsten, de verwijderdialogen in de bibliotheek, meldingen als iets niet gevonden is en het activiteitenpaneel zijn nu in het Engels en Nederlands beschikbaar."
            },
            "fork.1341.quality": {
                "title": "Rustigere code achter de schermen",
                "summary": "Minder codewaarschuwingen en betrouwbaardere automatische tests; Kima werkt verder precies hetzelfde.",
                "body": "Menu's en selecties worden nu direct teruggezet als je van pagina wisselt in plaats van een stap later, en een aantal automatische backend-tests deelt \u00e9\u00e9n vaste opzet zodat ze niet meer af en toe falen. Er verandert niets aan je bibliotheek, instellingen of koppelingen."
            },
            "fork.1341.security": {
                "title": "Beveiligingsupdate voor het opschonen van tekst",
                "summary": "De bibliotheek die HTML in beschrijvingen en notities opschoont is bijgewerkt voor een gemeld beveiligingsprobleem.",
                "body": "Kima gebruikt DOMPurify om onveilige code uit teksten zoals podcastbeschrijvingen te halen voordat ze getoond worden. Versie 3.5.0 lost een ernstig probleem op dat in 3.4.17 was gemeld. Er verandert niets aan hoe deze teksten eruitzien."
            }
        }
    },
    // release-candidate:1.34.0
    "1.34.0": {
        "titles": {
            "Kima Hub 1.34.0 \u2014 Every page in the new look": "Kima Hub 1.34.0 \u2014 Elke pagina in de nieuwe stijl"
        },
        "summaries": {
            "The redesign now reaches every page: playlists, albums, artists, podcasts, audiobooks, Discover, stats, queue and search share one calm style.": "Het nieuwe ontwerp geldt nu voor elke pagina: afspeellijsten, albums, artiesten, podcasts, luisterboeken, Ontdekken, statistieken, wachtrij en zoeken delen \u00e9\u00e9n rustige stijl."
        },
        "items": {
            "fork.134.pages": {
                "title": "Elke pagina in het nieuwe ontwerp",
                "summary": "E\u00e9n rustige stijl in de hele app, in de kleur van je huisstijl.",
                "body": "Afspeellijsten, albums, artiesten, je bibliotheek, Home, podcasts, luisterboeken, Ontdekken, Flow, Release Radar, statistieken, de wachtrij met DJ Studio, zoeken, downloads en apparaten gebruiken nu dezelfde donkere vlakken, dunne randen, afgeronde vormen, velden en knoppen als Studio en Instellingen. Paginakoppen volgen dezelfde opbouw en de accentkleur komt overal uit je huisstijl in plaats van vaste paarse, groene of blauwe accenten. De pagina's werken precies zoals voorheen."
            },
            "fork.134.polish": {
                "title": "TV-navigatie en vertalingen",
                "summary": "De juiste TV-tab blijft geselecteerd op detailpagina's en er is meer tekst vertaald.",
                "body": "In de TV-weergave blijft op pagina's van afspeellijsten, albums en artiesten de bijbehorende tab geselecteerd, en Terug brengt je naar die tab in plaats van naar Home. Zo'n 110 resterende teksten, waaronder het Sound Lab-paneel, de overdrachtsmelding van Kima Connect, DJ Studio, de wachtrij en Flow, komen nu uit de Engelse en Nederlandse vertalingen."
            }
        }
    },
    // release-candidate:1.33.0
    "1.33.0": {
        "titles": {
            "Kima Hub 1.33.0 \u2014 Make the glow yours": "Kima Hub 1.33.0 \u2014 Een gloed naar jouw smaak"
        },
        "summaries": {
            "Appearance and Branding on one page, with a choice of glow colour, glow effect and an optional film grain.": "Weergave en Huisstijl op \u00e9\u00e9n pagina, met keuze uit kleur en effect voor de gloed en optionele filmkorrel."
        },
        "items": {
            "fork.133.appearance": {
                "title": "Weergave en Huisstijl op \u00e9\u00e9n pagina",
                "summary": "Alle visuele keuzes staan nu onder Instellingen > Weergave, met een live voorbeeld.",
                "body": "Weergave begint nu met een live voorbeeld, gevolgd door de sfeergloed, hoofdletters en de Bladeren-snelkoppeling. Beheerders vinden de huisstijl van de installatie (naam, kleuren, logo en icoon) verderop op dezelfde pagina, dus Huisstijl is geen apart menu-item meer. Oude links naar Huisstijl openen de nieuwe pagina."
            },
            "fork.133.glow": {
                "title": "Kies de kleur en het effect van de gloed",
                "summary": "Volg de albumhoes, gebruik de accentkleur of kies zelf een kleur, in vier effecten.",
                "body": "De sfeergloed kan de hoes volgen van wat er speelt, de accentkleur gebruiken of een eigen kleur: een van zeven rustige kleuren of elke kleur die je kiest. Kies uit Zacht, Spotlight, Aurora (twee in elkaar overlopende tinten) en Waas, en zet eventueel filmkorrel aan. De gloed blijft een stilstaand kleurverloop zonder vervaging of animatie, en de keuzes worden in deze browser bewaard."
            }
        }
    },
    // release-candidate:1.32.0
    "1.32.0": {
        "titles": {
            "Kima Hub 1.32.0 \u2014 Settings in the new look": "Kima Hub 1.32.0 \u2014 Instellingen in de nieuwe stijl"
        },
        "summaries": {
            "Settings redesigned to match the rest of the app, and expandable Library and Discover menus in the sidebar.": "Instellingen vernieuwd in dezelfde stijl als de rest van de app, en uitklapbare Bibliotheek- en Ontdekken-menu's in de zijbalk."
        },
        "items": {
            "fork.132.settings": {
                "title": "Instellingen in het nieuwe ontwerp",
                "summary": "Een rustigere, duidelijkere instellingenpagina in dezelfde stijl als Studio en de speler.",
                "body": "Instellingen heeft een nieuw overzicht met een tegel per groep, een menu dat eruitziet als de hoofdnavigatie met een zoekveld, en elk onderdeel op een eigen kaart met dezelfde velden, knoppen en schakelaars als de rest van de app. Op telefoons vervangt \u00e9\u00e9n keuzemenu de rij die opzij scrolde. Alle instellingen werken precies zoals voorheen en de accentkleur volgt je Branding-instellingen."
            },
            "fork.132.nav": {
                "title": "Uitklapbare menu's voor Bibliotheek en Ontdekken",
                "summary": "Pijltjes in de zijbalk tonen en verbergen de pagina's onder Bibliotheek en Ontdekken.",
                "body": "Bibliotheek en Ontdekken hebben nu rechts in de zijbalk een pijltje. Daarmee open of sluit je hun pagina's zonder de huidige pagina te verlaten. Het onderdeel waar je bent gaat vanzelf open en je keuze wordt in deze browser onthouden. Het mobiele menu werkt op dezelfde manier."
            }
        }
    },
    // release-candidate:1.31.0
    "1.31.0": {
        "titles": {
            "Kima Hub 1.31.0 \u2014 A new look": "Kima Hub 1.31.0 \u2014 Een nieuwe look"
        },
        "summaries": {
            "A redesigned app: calm dark design in your own Branding color, simpler navigation, a Studio area, quick search with \u2318K and a new player.": "Een vernieuwde app: rustig donker ontwerp in je eigen Branding-kleur, eenvoudigere navigatie, een Studio-gebied, snel zoeken met \u2318K en een nieuwe speler."
        },
        "items": {
            "fork.131.look": {
                "title": "Een rustiger, modern ontwerp in jouw kleur",
                "summary": "Bijna zwarte vlakken met \u00e9\u00e9n accentkleur die je Branding-instellingen volgt.",
                "body": "De hele app gebruikt nu \u00e9\u00e9n consistente set vlakken, randen en afgeronde hoeken. De accentkleur overal, ook in de nieuwe speler en Studio, komt uit de kleur die je kiest in de Branding-instellingen, en de speler toont alleen een zachte gloed van de huidige albumhoes."
            },
            "fork.131.nav": {
                "title": "Eenvoudigere navigatie en snel zoeken",
                "summary": "Home, Bibliotheek, Ontdekken en Studio, plus een opdrachtpalet.",
                "body": "De zijbalk en de tabbalk op mobiel hebben nu vier duidelijke onderdelen: Home, Bibliotheek, Ontdekken en Studio. Druk overal op \u2318K of Ctrl+K (of /) om muziek te zoeken of direct een actie te kiezen, zoals Feestmodus starten of Sound Lab openen."
            },
            "fork.131.studio": {
                "title": "Studio: alle geluid- en DJ-tools bij elkaar",
                "summary": "Sound Lab, overgangen, DJ Studio en Feestmodus op \u00e9\u00e9n plek.",
                "body": "De equalizer en nachtmodus, Auto DJ-overgangen, DJ Studio en Feestmodus zitten niet meer verstopt in menu's. Het nieuwe Studio-gebied toont ze naast elkaar, met hun huidige status."
            },
            "fork.131.player": {
                "title": "Nieuwe speler en Nu afspelen",
                "summary": "Een zwevende speler met Studio-knoppen en een Nu afspelen-scherm met tabbladen.",
                "body": "De speler op desktop zweeft boven de pagina en heeft snelknoppen voor Sound Lab, Auto DJ, Feestmodus, de wachtrij en apparaten. Nu afspelen heeft de tabbladen Wachtrij, Songtekst, Geluid en DJ en toont de volgende overgang. Op telefoons is de minispeler kleiner en heeft Nu afspelen snelknoppen voor de wachtrij, songtekst, geluid en Auto DJ."
            }
        }
    },
    // release-candidate:1.30.0
    "1.30.0": {
        "titles": {
            "Kima Hub 1.30.0 \u2014 Faster, smoother and safer": "Kima Hub 1.30.0 \u2014 Sneller, soepeler en veiliger"
        },
        "summaries": {
            "A quality release: smoother playback, faster pages and libraries, security hardening and many fixes.": "Een kwaliteitsupdate: soepeler afspelen, snellere pagina's en bibliotheken, extra beveiliging en veel verbeteringen."
        },
        "items": {
            "fork.130.smooth": {
                "title": "Soepeler afspelen en vloeiendere pagina's",
                "summary": "Pagina's worden tijdens het afspelen niet meer meerdere keren per seconde opnieuw getekend.",
                "body": "De afspeelpositie werkt nu alleen de tijdbalk, songteksten en andere tijdweergaven bij. Album-, artiest-, afspeellijst- en wachtrijpagina's blijven rustig tijdens het afspelen, waardoor scrollen en typen soepeler gaat, vooral op telefoons. Lange wachtrijen tekenen alleen de zichtbare rijen en elke pagina laadt minder JavaScript."
            },
            "fork.130.faster": {
                "title": "Snellere bibliotheek en afspeellijsten",
                "summary": "Kleinere antwoorden en snellere databasevragen voor grote bibliotheken.",
                "body": "Nummerlijsten, albums en afspeellijsten versturen veel minder gegevens, grote afspeellijsten laden meerdere keren sneller, genres op de startpagina en statistieken worden veel sneller berekend en bewaard, en het synchroniseren van de wachtrij tussen apparaten verstuurt niet meer steeds de hele wachtrij. OpenSubsonic-apps krijgen snellere afspeellijsten en geen onterechte meldingen over foute wachtwoorden meer als ze veel verzoeken tegelijk sturen."
            },
            "fork.130.edits": {
                "title": "Bewerkte gegevens laten de rest automatisch",
                "summary": "E\u00e9n veld bewerken zet de andere velden niet meer vast.",
                "body": "Als een beheerder een artiest, album of nummer bewerkt, worden alleen de echt gewijzigde velden als handmatige waarde opgeslagen, zodat latere verrijking de rest blijft verbeteren. Een verwijderd genre verdwijnt nu echt, en een leeggemaakte naam of biografie toont weer de automatische waarde, in de app en in OpenSubsonic-apps."
            },
            "fork.130.security": {
                "title": "Extra beveiliging",
                "summary": "Veiliger ophalen van afbeeldingen en podcasts, en serveracties alleen voor beheerders.",
                "body": "Hoesafbeeldingen, kleuren en podcastfeeds controleren nu elke doorverwijzing, hebben tijd- en groottelimieten en kunnen niet meer worden gebruikt om interne netwerkadressen te bereiken. Soulseek verbinden of verbreken, verrijking starten en een Audiobookshelf-synchronisatie starten vereisen nu een beheerder. Diverse externe onderdelen zijn bijgewerkt."
            },
            "fork.130.fixes": {
                "title": "Verbeteringen en afwerking",
                "summary": "Synchronisatie tussen apparaten, kleine afbeeldingen, vertalingen en vensters.",
                "body": "Wachtrijsynchronisatie tussen apparaten hangt niet meer af van de klok van elk apparaat, zodat wijzigingen niet worden gemist of overschreven. Kleine hoesafbeeldingen worden bijgewerkt als het origineel verandert. Meer schermen zijn volledig vertaald, een paar knoppen werken nu op aanraakschermen en alle vensters openen boven de pagina. Kima Connect doet veel minder achtergrondverzoeken."
            }
        }
    },
    // release-candidate:1.29.1
    "1.29.1": {
        "titles": {
            "Kima Hub 1.29.1 \u2014 Edit and artwork fixes": "Kima Hub 1.29.1 \u2014 Bewerk- en afbeeldingsfixes"
        },
        "summaries": {
            "Edit and artwork buttons on artist and album pages are visible again, and their windows now open properly above the page.": "De bewerk- en afbeeldingsknoppen op artiest- en albumpagina's zijn weer zichtbaar, en hun vensters openen nu netjes boven de pagina."
        },
        "items": {
            "fork.1291.edit-buttons": {
                "title": "Bewerk- en afbeeldingsknoppen zijn zichtbaar",
                "summary": "Je vindt Bewerken en Artwork Studio naast de naam van de artiest of het album.",
                "body": "Op artiest- en albumpagina's waren de knoppen voor bewerken (potlood) en Artwork Studio (afbeelding) naast de naam onzichtbaar, omdat ze alleen verschenen bij een hover-effect dat nooit werkte. Ze staan nu altijd zichtbaar voor beheerders, met een groter raakvlak, zodat ze ook op telefoons en tablets werken."
            },
            "fork.1291.dialogs": {
                "title": "Bewerkvensters openen boven de pagina",
                "summary": "Metadata bewerken en Artwork Studio worden niet meer bedekt door de pagina erachter.",
                "body": "De vensters Metadata bewerken en Artwork Studio konden achter delen van de artiest- of albumpagina verschijnen, zoals de lijst Populair. Ze openen nu altijd bovenop alles. Het veld voor de afbeeldings-URL toont niet langer Kima's interne id van een opgeslagen afbeelding; het blijft leeg, legt uit dat de afbeelding via Artwork Studio wordt beheerd en wijzigt de afbeelding alleen als je een nieuwe URL invult."
            }
        }
    },
    // release-candidate:1.29.0
    "1.29.0": {
        "titles": {
            "Kima Hub 1.29.0 \u2014 Auto DJ, Artwork Studio, smart playlists and party mode": "Kima Hub 1.29.0 \u2014 Auto-DJ, Artwork Studio, slimme afspeellijsten en feestmodus"
        },
        "summaries": {
            "Smarter transitions, even volume, your own artwork, self-updating playlists and a party queue for your guests.": "Slimmere overgangen, gelijk volume, eigen afbeeldingen, afspeellijsten die zichzelf bijwerken en een wachtrij voor je gasten."
        },
        "items": {
            "fork.129.autodj": {
                "title": "Automatische DJ-overgangen",
                "summary": "Laat Kima per overgang de juiste lengte kiezen.",
                "body": "Kies Automatisch (DJ) in Sound Lab in een desktopbrowser. Bij elke wissel kijkt Kima naar de gemeten outro en intro: een abrupt einde krijgt een korte overgang, een uitfadend nummer een langere, tot 8 seconden. Stilte aan het eind en begin van nummers wordt overgeslagen. Tempo en toonhoogte veranderen nooit. Zonder metingen gebruikt Kima een gewone crossfade van 4 seconden."
            },
            "fork.129.leveling": {
                "title": "Gelijk volume tussen nummers",
                "summary": "Harde nummers gaan zachter zodat alles ongeveer even hard klinkt.",
                "body": "Zet volume gelijk trekken aan via Instellingen > Afspelen. Kima gebruikt de geschatte luidheid van elk nummer om harde nummers naar een gelijk niveau te brengen. Zachte nummers worden nooit versterkt, dus er ontstaat geen vervorming. Werkt in desktop- en Android-browsers; iPhone en iPad staan volume per nummer niet toe."
            },
            "fork.129.artwork": {
                "title": "Artwork Studio",
                "summary": "Upload, snijd bij of kies afbeeldingen voor artiesten en albums.",
                "body": "Beheerders openen Artwork Studio vanaf een album- of artiestenpagina. Upload een eigen afbeelding en snijd die bij, kies uit afbeeldingen die Kima vindt in je bestanden, mappen, Cover Art Archive, Fanart.tv, Deezer of Wikidata, of ga altijd terug naar automatisch. Je muziekbestanden worden nooit gewijzigd en de gekozen afbeelding verschijnt ook in gedeelde links."
            },
            "fork.129.smart": {
                "title": "Slimme afspeellijsten",
                "summary": "Afspeellijsten die zichzelf bijwerken met jouw regels.",
                "body": "Maak een slimme afspeellijst en combineer regels zoals genre, BPM, toonsoort, energie, stemming, jaar, duur, favorieten, aantal keer gespeeld, laatst gespeeld en recent toegevoegd. Een live voorbeeld laat zien wat er past. Kima ververst de lijst na bibliotheekscans, dagelijks en op verzoek. Alleen afspeelbare nummers uit je eigen bibliotheek komen erin."
            },
            "fork.129.party": {
                "title": "Feestmodus",
                "summary": "Gasten vragen nummers aan vanaf hun telefoon via een QR-code.",
                "body": "Start een feest vanaf de Wachtrij-pagina en toon de QR-code. Gasten doorzoeken je bibliotheek op hun telefoon zonder account en vragen nummers aan. Jij accepteert of weigert, of laat aanvragen automatisch toe, en geaccepteerde nummers komen na het huidige nummer. Gasten streamen zelf nooit muziek. Limieten per gast, een knop voor een nieuwe link en een eindtijd houden het overzichtelijk."
            }
        }
    },
    // release-candidate:1.28.2
    "1.28.2": {
        "titles": {
            "Kima Hub 1.28.2 \u2014 Security update": "Kima Hub 1.28.2 \u2014 Beveiligingsupdate"
        },
        "summaries": {
            "Patch a newly published vulnerability in a queue-library dependency of the audio analyzer.": "Herstelt een nieuw gemelde kwetsbaarheid in een onderdeel van de wachtrijbibliotheek van de audio-analyse."
        },
        "items": {
            "fork.1282.semver": {
                "title": "Onderdeel van de audio-analyse bijgewerkt",
                "summary": "De audio-analyse gebruikt nu een gerepareerde versie van een bibliotheek voor versienummers.",
                "body": "De wachtrijclient van de audio-analyse gebruikt python-semver, waarin een nieuw gemeld denial-of-servicelek (CVE-2026-140095) zat bij het lezen van versienummers. Kima installeert nu de gerepareerde versie 3.1.3. De analyse leest alleen de versie van Kima's eigen interne Redis, dus het risico in de praktijk was klein. Instellingen, gegevens en muziekbestanden veranderen niet."
            }
        }
    },
    // release-candidate:1.28.1
    "1.28.1": {
        "titles": {
            "Kima Hub 1.28.1 \u2014 Release Radar downloads": "Kima Hub 1.28.1 \u2014 Downloads via Release Radar"
        },
        "summaries": {
            "Request new and upcoming albums from Release Radar again, with a documented review of a new FFmpeg advisory.": "Vraag nieuwe en aankomende albums weer aan via Release Radar, met een gedocumenteerde beoordeling van een nieuwe FFmpeg-melding."
        },
        "items": {
            "fork.1281.radar-download": {
                "title": "Downloads via Release Radar werken weer",
                "summary": "Een album aanvragen via Release Radar faalt niet meer door een ontbrekende artiest of titel.",
                "body": "De downloadknop in Release Radar stuurt nu de artiest en albumtitel van de kaart mee, waarmee de downloadservice de release opzoekt. Voorheen stopte elke aanvraag met \"artistName and albumTitle are required\". Downloads volgen nog steeds je ingestelde Lidarr- of Soulseek-bron en je recht om albums aan te vragen."
            },
            "fork.1281.ffmpeg-review": {
                "title": "FFmpeg-melding beoordeeld",
                "summary": "De audioverwerking van Kima gebruikt het getroffen FFmpeg-videofilter niet.",
                "body": "Een nieuw gepubliceerde FFmpeg-melding (CVE-2026-135736) betreft het deband-videofilter. Kima decodeert en transcodeert alleen audio met vaste opties en gebruikt dat filter of externe filtercommando's nooit. Het Debian-FFmpeg-pakket blijft ge\u00efnstalleerd tot er een gerepareerde versie is; details staan in het beveiligingsrapport van de image."
            }
        }
    },
    // release-candidate:1.28.0
    "1.28.0": {
        "titles": {
            "Kima Hub 1.28.0": "Kima Hub 1.28.0"
        },
        "summaries": {
            "Prepare intelligent DJ sets, customize desktop sound, blend songs with measured timing, and organize your playlists.": "Bereid slimme DJ-sets voor, pas desktopgeluid aan, mix nummers met gemeten timing en organiseer je afspeellijsten."
        },
        "items": {
            "fork.128.duplicate": {
                "title": "Maak een priv\u00e9kopie van een afspeellijst",
                "summary": "Dupliceer een toegankelijke afspeellijst zonder het origineel of de nummervolgorde te wijzigen.",
                "body": "Kopieer een afspeellijst waarvoor je leesrechten hebt naar een zelfstandige priv\u00e9afspeellijst met een nieuwe naam. Lokaal afspeelbare nummers blijven in dezelfde volgorde staan. Wachtende of niet-beschikbare nummers worden overgeslagen en geteld, zodat de kopie alleen afspeelbare nummers bevat. Het origineel verandert niet; een veilige maximumomvang beschermt grote bibliotheken."
            },
            "fork.128.cover": {
                "title": "Geef afspeellijsten een eigen hoes",
                "summary": "Upload een afbeelding of herstel de automatische moza\u00efek met albumhoezen.",
                "body": "Eigenaren kunnen een JPEG-, PNG- of WebP-afbeelding uploaden. Kima controleert de afbeelding, verwijdert metadata en slaat een begrensde vierkante WebP-versie bij de afspeellijst in de database op. Verwijder de eigen hoes om de automatische albumhoesmoza\u00efek te herstellen. Afbeeldingen van priv\u00e9afspeellijsten volgen dezelfde leesrechten. Muziekbestanden en bestaande albumhoezen blijven ongemoeid."
            },
            "fork.128.studio": {
                "title": "Blader door alle toegankelijke afspeellijsten",
                "summary": "Zoeken, eigenaarsfilters, sorteren en pagina's, ook voorbij de oude limiet van 50.",
                "body": "Playlist Studio doorzoekt titels van de volledige toegankelijke collectie op de server. Filter op eigen lijsten of openbare lijsten van anderen, sorteer op datum of alfabet en blader door pagina's. De verborgen weergave gebruikt dezelfde bediening en eigenaren kunnen verborgen lijsten herstellen. Zoeken geeft nooit toegang tot priv\u00e9afspeellijsten van anderen."
            },
            "fork.128.dj": {
                "title": "DJ Studio",
                "summary": "Bereid een set uit je eigen bibliotheek voor op basis van tempo, toonsoort en energie.",
                "body": "Open DJ Studio in de wachtrij, kies een vloeiend, opbouwend of afbouwend energieprofiel en bekijk maximaal 60 geselecteerde nummers. Het eerste nummer blijft staan. Bekijk de benaderde harmonische en tempocompatibiliteit en start de voorgestelde volgorde expliciet. Actuele intro- en outroprofielen tonen gemeten beats en RMS-signaalsterkte per seconde. Voorbereiden start geen downloads en verandert de wachtrij niet."
            },
            "fork.128.sound": {
                "title": "Sound Lab",
                "summary": "Pas het desktopgeluid aan zonder muziekbestanden te wijzigen.",
                "body": "Activeer de experimentele desktopaudioketen vanuit Wachtrij of Instellingen > Afspelen. Stel drie EQ-banden binnen +/-6 dB in, kies Neutraal, Bass, Stem, Warm of Eigen instelling, gebruik nachtcompressie en bekijk het uitgangssignaal. Het lokale profiel blijft bewaard; effecten staan na herladen uit. Bypass houdt een droge Web Audio-route actief totdat herladen de oorspronkelijke speler herstelt. Mobiele en native Subsonic-clients blijven ongemoeid."
            },
            "fork.128.crossfade": {
                "title": "Slimme crossfades",
                "summary": "Mix muziek met optionele overlap op basis van gemeten beats.",
                "body": "Activeer Sound Lab en kies 2, 4, 6 of 8 seconden overlap. Optionele beatsturing gebruikt actuele gemeten intro- en outrotiming, past de overlap maximaal 750 ms aan en bewaakt de afspeelklokken. Ontbrekende metingen, te late starts en afwijkingen gebruiken de normale overgang. Overlap werkt alleen bij desktopmuziek op de voorgrond. Er is geen tempoaanpassing, exacte beatsynchronisatie of maat- en frasesynchronisatie. Bestaande nummers krijgen cueprofielen bij gewone of aangevraagde analyse, zonder geforceerde volledige heranalyse."
            }
        }
    },
    // release-candidate:1.27.0
    "1.27.0": {
        "titles": {
            "Kima Hub 1.27.0": "Kima Hub 1.27.0"
        },
        "summaries": {
            "Customize text and navigation, choose audiobook speed, safely diagnose Redis startup failures, and improve OpenSubsonic direct-play decisions.": "Kies je eigen tekst- en menuweergave, stel de snelheid van luisterboeken in, controleer Redis-startproblemen veilig en verbeter de direct-play-herkenning voor OpenSubsonic."
        },
        "items": {
            "fork.127.appearance": {
                "title": "Pas de weergave aan",
                "summary": "Toon originele hoofdletters en kies of Bladeren in het menu staat.",
                "body": "Instellingen \u2192 Weergave bevat voor elke ingelogde gebruiker een hoofdletterkeuze en schakelaar voor de snelkoppeling Bladeren op de desktop. De bestaande stijl met kleine letters blijft standaard. Deze keuzes wijzigen geen opgeslagen artiesten-, album- of nummernamen en schakelen geen routes, bladwijzers of rechten uit. De voorkeuren worden per browser bewaard en direct tussen tabbladen gesynchroniseerd."
            },
            "fork.127.audiobook": {
                "title": "Luisterboeken op jouw snelheid",
                "summary": "Kies 0,75\u00d7, 1\u00d7, 1,25\u00d7, 1,5\u00d7, 1,75\u00d7 of 2\u00d7 voor luisterboeken.",
                "body": "Kies de afspeelsnelheid op de luisterboekpagina, in de desktopspeler of via de mobiele speleropties. De snelheid blijft gelijk bij hoofdstukwissels en herstel van de speler met twee audio-elementen. De browser onthoudt je keuze; muziek en podcasts blijven op 1\u00d7, terwijl de voortgang de originele tijdpositie van het luisterboek gebruikt."
            },
            "fork.127.redis": {
                "title": "Onderzoek Redis-opstartproblemen veilig",
                "summary": "Controleer mogelijk beschadigde AOF-bestanden zonder gegevens te veranderen.",
                "body": "Als Redis in de alles-in-\u00e9\u00e9n-container niet beschikbaar wordt, noemt de startlog mogelijke oorzaken zoals volle opslag, onleesbare bestanden of AOF-schade. Een begrensde alleen-lezen controle en herstelhandleiding ondersteunen de diagnose. Kima verwijdert, repareert of verkort nooit automatisch een Redis-bestand. Stop schrijvende processen en controleer de fysieke opslag en een afzonderlijk herstelbare koude back-up van het volledige /data-volume v\u00f3\u00f3r handmatig herstel."
            },
            "fork.127.subsonic": {
                "title": "Nauwkeurigere OpenSubsonic direct-play-informatie",
                "summary": "Herken MP3, FLAC en vergelijkbare codecbenamingen zonder onnodige transcode-adviezen.",
                "body": "OpenSubsonic getTranscodeDecision herkent nu bekende overeenkomsten zoals mp3 en audio/mpeg, of flac en audio/flac. Onbekende audioformaten worden nooit automatisch als MP3 beschouwd. De verbetering corrigeert alleen de formaatmelding aan ondersteunde muziekclients; muziekbestanden, streamingroutes en toegangsrechten blijven ongewijzigd."
            },
            "fork.127.artist-bio": {
                "title": "Bestaande artiestbiografie\u00ebn blijven behouden",
                "summary": "Ontbrekende brongegevens wissen geen opgeslagen artiestbeschrijving meer.",
                "body": "Artiestverrijking slaat een nieuwe biografie alleen op wanneer er een bruikbare, niet-lege vervangende tekst is. Een lege reactie van Wikidata of tijdelijke problemen met MusicBrainz laten de bestaande biografie intact. Gegevens die aantoonbaar bij een verkeerde MusicBrainz-artiest horen, kunnen nog steeds bewust worden verwijderd. Deze correctie beschermt ook bestaande bibliotheken bij updates zonder muziekbestanden of afspeellijsten te wijzigen."
            }
        }
    },
    // release-candidate:1.26.0
    "1.26.0": {
        "titles": {
            "Kima Hub 1.26.0 \u2014 Kima Flow": "Kima Hub 1.26.0 \u2014 Kima Flow"
        },
        "summaries": {
            "Listen with guided Flow, continuous local queues and private Music DNA feedback; explore new artists and albums on demand, and review possible duplicate recordings safely.": "Luister met de vernieuwde Kima Flow, automatisch aangevulde lokale wachtrijen en persoonlijke Music DNA-voorkeuren. Ontdek artiesten en albums op aanvraag en controleer mogelijke dubbele opnamen veilig."
        },
        "items": {
            "fork.126.flow": {
                "title": "Luister direct met Kima Flow",
                "summary": "Kies een luisterstijl, energie en ontdekniveau zonder de 3D-kaart te bedienen.",
                "body": "Kima Flow gebruikt de bestaande Vibe-analyse om een afspeelbare wachtrij met muziek uit je eigen bibliotheek samen te stellen. Kies Mijn favorieten, Van allebei wat of Verras me en stel Energie en Ontdekken in. Je ziet waarom nummers passen. Afspelen begint pas na een klik op Start Flow. De uitgebreide 3D Vibe-kaart blijft beschikbaar."
            },
            "fork.126.continuous": {
                "title": "Laat je Flow doorgaan",
                "summary": "Vul je lokale wachtrij aan zonder het huidige nummer of handmatige wijzigingen te overschrijven.",
                "body": "Nadat je Flow zelf start, kan de geopende browser de wachtrij vanuit je lokale bibliotheek aanvullen. Kima controleert het account, de afspeelsessie en de actuele wachtrij. Handmatige wijzigingen of het kiezen van een andere luistermodus stoppen het automatisch aanvullen zonder muziek te pauzeren. Automatisch aanvullen stoppen is altijd beschikbaar. Dit is geen achtergrondspeler op de server of onbeperkte externe muziekdienst."
            },
            "fork.126.dna": {
                "title": "Leer Flow je muzieksmaak met Music DNA",
                "summary": "Geef Meer zoals dit of Minder zoals dit aan en maak die keuze weer ongedaan.",
                "body": "Je expliciete voorkeuren worden alleen voor je eigen Kima-account bewaard en staan los van Favorieten. Ze be\u00efnvloeden toekomstige Flow-voorstellen en kunnen met een tweede klik worden teruggedraaid. De huidige wachtrij blijft ongemoeid en de voorkeuren worden niet met externe diensten gedeeld. Music DNA voegt een databasetabel toe: maak voor het bijwerken een volledig herstelbare back-up van het /data-volume."
            },
            "fork.126.radar": {
                "title": "Ontdek artiesten buiten je bibliotheek",
                "summary": "Zoek via Discovery Radar vergelijkbare artiesten zonder afspeelbare lokale nummers.",
                "body": "Met Ontdek nieuwe artiesten vraag je bewust aanbevelingen op via de bestaande externe vergelijkingsbronnen. Kima controleert daarna welke artiesten al afspeelbare nummers in je bibliotheek hebben. Suggesties openen de normale artiestenpagina. Flow openen of de wachtrij aanvullen start deze externe zoekactie niet. Radar wijzigt de speler niet en begint geen download. Tijdelijk onbereikbare bronnen worden duidelijk vermeld."
            },
            "fork.126.guardian": {
                "title": "Controleer mogelijk dubbele opnamen veilig",
                "summary": "Vergelijk als beheerder mogelijke dubbele MusicBrainz-opnamen in Library Guardian.",
                "body": "Onder Instellingen en Library Doctor kun je als beheerder een beperkte lijst met mogelijk dubbele lokale opnamen laten zien. Gedeelde MusicBrainz-opname-ID's, speelduur en ge\u00efndexeerde akoestische kenmerken helpen bij handmatige controle. Een overeenkomst bewijst niet dat audiobestanden exact gelijk zijn. Guardian verplaatst, hernoemt, verwijdert of bewerkt geen muziekbestanden."
            },
            "fork.126.albums": {
                "title": "Bekijk albums van ontdekte artiesten",
                "summary": "Open vanuit Discovery Radar een klein MusicBrainz-albumoverzicht.",
                "body": "Bij voorgestelde artiesten met een geldige MusicBrainz-ID haalt Toon albums pas na je klik maximaal drie ongerangschikte album- of EP-vermeldingen op. Elk resultaat leidt naar de bestaande albumdetailpagina. Deze catalogusgegevens bewijzen niet dat muziek fysiek ontbreekt en starten nooit automatisch afspelen, aanvragen, downloaden of scannen."
            }
        }
    },
    // release-candidate:1.25.0
    "1.25.0": {
        "titles": {
            "Kima Hub 1.25.0 \u2014 Kima Connect": "Kima Hub 1.25.0 \u2014 Kima Connect"
        },
        "summaries": {
            "Discover your signed-in Kima browsers, request remote playback controls, and explicitly hand off local-library music with verified acknowledgements and safe fallbacks.": "Ontdek je aangemelde Kima-browsers, bedien andere spelers en draag muziek uit je bibliotheek bewust over met bevestigingen en veilige terugvalopties."
        },
        "items": {
            "fork.125.devices": {
                "title": "Bekijk je eigen actieve Kima-spelers",
                "summary": "Vind browservensters van je eigen account zonder apparaten van anderen te tonen.",
                "body": "Kima Connect toont recente desktop-, mobiele, tablet- en tv-browsers die met hetzelfde account zijn aangemeld. De server bewaart tijdelijke apparaatstatus in Redis, geen muziekbestanden of aanmeldgegevens. Elk browsertabblad is een afzonderlijke speler; willekeurige speakers of OpenSubsonic-apps worden niet automatisch ontdekt."
            },
            "fork.125.handoff": {
                "title": "Draag je wachtrij over naar een andere browser",
                "summary": "De ontvangende browser moet zelf op Hier afspelen klikken.",
                "body": "Vanuit een afspelend nummer uit je eigen bibliotheek kun je maximaal 50 nummer-ID's, de wachtrijpositie en een geschatte afspeelpositie aanbieden aan een andere actieve browser onder hetzelfde account. Het ontvangende apparaat laadt eerst de benodigde nummergegevens en start pas na een lokale klik de bestaande afspeelengine. De bron pauzeert alleen als de ontvanger afspelen bevestigt en het oorspronkelijke nummer en de afspeelpositie nog overeenkomen. Een gewijzigde luistersessie wordt niet onderbroken. Aanbiedingen verlopen automatisch; dit is geen multiroomfunctie of gegarandeerd naadloze overgang."
            },
            "fork.125.receipts": {
                "title": "Controleer of bediening op afstand is verwerkt",
                "summary": "Pauzeren, Vorige en Volgende tonen een eerlijke opdrachtstatus.",
                "body": "Opdrachten komen eerst in een tijdelijke Redis-wachtrij. De ontvangende browser bevestigt wanneer een bestaande speleractie is aangeroepen of wanneer een verouderde opdracht is genegeerd. De verzender ziet de status in plaats van automatisch succes aan te nemen. 'Verwerkt' betekent dat de browser de bediening heeft aangeroepen, niet dat hoorbaar geluid of een voltooide nummerwisseling is gegarandeerd."
            },
            "fork.125.events": {
                "title": "Snellere reactie met een veilige terugval",
                "summary": "Hergebruik de beveiligde liveverbinding zonder extra poorten.",
                "body": "Als de bestaande SSE-verbinding beschikbaar is, laat een accountgebonden signaal de bedoelde browser direct zijn Redis-opdracht controleren. Anders blijft de controle elke zeven seconden werken. Zo'n signaal bevat alleen het doelapparaat-ID, geen opdracht, wachtwoord, streamadres of wachtrij. Bij een inactieve browser, netwerkstoring of meerdere serverprocessen kan de aflevering alsnog vertraging oplopen."
            },
            "fork.125.recovery": {
                "title": "Veiligere overdracht en herstel na fouten",
                "summary": "De bron krijgt sneller bevestiging en tijdelijke Redis-fouten worden veilig verwerkt.",
                "body": "Nadat de ontvanger echt afspelen heeft bevestigd, krijgt de bron een melding via het bestaande eventkanaal. De bron controleert nog steeds zijn nummer en positie voordat hij pauzeert. Een mislukte Redis-transactie wordt niet als geslaagde overdracht gemeld. Als het opruimen na een vastgelegde statuswijziging mislukt, verlopen de tijdelijke sleutels vanzelf en kan een herhaalde bevestiging het opruimen opnieuw proberen. Muziekbestanden, accounts, opslagmounts en historische databaserecords blijven ongemoeid."
            }
        }
    },
    // release-candidate:1.24.1
    "1.24.1": {
        "titles": {
            "Kima Hub 1.24.1 \u2014 Reliable Library Scans": "Kima Hub 1.24.1 \u2014 Betrouwbaar scannen van de muziekbibliotheek"
        },
        "summaries": {
            "Keep importing readable music when an individual folder denies access, preserve existing library records, and remove retired Downtify scanqueue code.": "Blijf leesbare muziek importeren als \u00e9\u00e9n map geen toegang geeft, behoud bestaande bibliotheekgegevens en verwijder verouderde Downtify-scanqueue-code."
        },
        "items": {
            "fork.1241.scan-permissions": {
                "title": "Bibliotheek verversen gaat verder",
                "summary": "Een geblokkeerde submap stopt niet langer de volledige muziekscan.",
                "body": "De bibliotheekscanner verwerkt nu gewoon leesbare artiest- en albummappen als een onderliggende map de toegang weigert (EACCES of EPERM). Nieuwe muziek van Lidarr of Soulseek kan daardoor verschijnen zonder te wachten op herstel van rechten in een oude importmap. Als de hoofdmap onleesbaar is of een onverwachte I/O-fout optreedt, stopt de scan nog steeds om de bibliotheek te beschermen."
            },
            "fork.1241.keep-history": {
                "title": "Behoud geschiedenis bij gedeeltelijke scans",
                "summary": "Ontoegankelijke nummers worden niet als verwijderd beschouwd.",
                "body": "Nummers in een overgeslagen, onleesbare submap behouden hun bestaande bibliotheekregistratie en status. Een handmatige scan wordt afgerond met een duidelijke waarschuwing die de ontoegankelijke map noemt, in plaats van stilzwijgend succes te melden. Beheerders kunnen de bestandsrechten herstellen zonder muziek of bestaande geschiedenis te wissen."
            },
            "fork.1241.legacy-cleanup": {
                "title": "Oude Downtify-scanqueue-code opgeruimd",
                "summary": "De verwijderde integratie maakt geen eigen scanopdrachten meer aan.",
                "body": "Het ongebruikte Downtify-veld voor scanverzoeken en de bijbehorende oude tests zijn verwijderd. Gewone Lidarr-, Soulseek- en volledige bibliotheekscans blijven ondersteund. Historische databasemigraties en muziekbestanden blijven behouden voor veilige upgrades en back-ups."
            }
        }
    },
    // release-candidate:1.24.0
    "1.24.0": {
        "titles": {
            "Kima Hub 1.24.0 \u2014 Artist Artwork & Faster Pages": "Kima Hub 1.24.0 \u2014 Artiestenfoto's en snellere pagina's"
        },
        "summaries": {
            "More reliable artist images, less duplicated work on artist pages, consistent custom album covers, and correct library/discovery navigation in the OxygenGS fork.": "Betrouwbaardere artiestenfoto's, minder dubbel werk bij artiestpagina's, consistente eigen albumcovers en correcte navigatie in onze OxygenGS-fork."
        },
        "items": {
            "fork.124.artist-photos": {
                "title": "Vind de juiste artiestenfoto",
                "summary": "Controleer Deezer-resultaten en probeer ontbrekende foto's opnieuw te herstellen.",
                "body": "Deezer controleert nu meerdere zoekresultaten en accepteert alleen foto's van artiesten met een overeenkomende naam. Een handmatig gestarte herstelactie probeert eerder gemiste foto's opnieuw te vinden. Het bestaande herstel, de voorrang voor eigen afbeeldingen en de beheerdersrechten blijven behouden."
            },
            "fork.124.artist-performance": {
                "title": "Snellere artiestpagina's met minder dubbel werk",
                "summary": "Hergebruik geladen albums en opgeslagen foto's in plaats van dubbele zoekopdrachten.",
                "body": "De volledige artiestweergave hergebruikt albumgegevens voor nummers en populaire tracks. Daardoor hoeft de database dezelfde albumrelatie niet per nummer opnieuw op te halen. Opgeslagen artiestenfoto's worden direct gebruikt en vergelijkbare artiesten uit de eigen bibliotheek krijgen zo mogelijk hun lokale foto. De daadwerkelijke snelheidswinst hangt af van de omvang van de bibliotheek."
            },
            "fork.124.custom-covers": {
                "title": "Behoud je zelfgekozen albumcovers",
                "summary": "Eigen covers blijven zichtbaar bij albums, populaire nummers en vernieuwde albumkaarten.",
                "body": "Een zelfgekozen albumcover heeft voorrang in zowel de snelle eerste weergave als de volledig geladen artiestpagina. Populaire en lokaal afgespeelde nummers houden dezelfde afbeelding. Albumkaarten tonen nieuwe of gewijzigde afbeeldingen meteen in plaats van een oude of ontbrekende cover vast te houden."
            },
            "fork.124.artist-navigation": {
                "title": "Correcte acties voor lokale en ontdekte artiesten",
                "summary": "Herken de herkomst via de API, niet via het formaat van een artiest-ID.",
                "body": "Een lokale artiest met streepjes of een UUID als ID wordt niet langer automatisch als externe artiest gezien. De app gebruikt de werkelijke reactie van de bibliotheek of de externe zoekfunctie om de juiste bediening, afbeelding en navigatie te tonen."
            }
        }
    },
    // release-candidate:1.23.0
    "1.23.0": {
        "titles": {
            "Kima Hub 1.23.0 \u2014 Security, Playback & Library": "Kima Hub 1.23.0 \u2014 Beveiliging, afspelen en bibliotheek"
        },
        "summaries": {
            "Upstream Kima 1.12.3\u20131.12.4 security and playback improvements, carefully adapted to the independent OxygenGS fork.": "Beveiliging en afspeelverbeteringen uit Kima 1.12.3\u20131.12.4, zorgvuldig aangepast aan onze onafhankelijke OxygenGS-fork."
        },
        "items": {
            "fork.123.security": {
                "title": "Veiligere aanmelding en geheimen",
                "summary": "Versleutelde gegevens blijven bewaard als ze tijdelijk onleesbaar zijn; herhaald raden van wachtwoorden wordt beperkt.",
                "body": "Als een opgeslagen versleuteld verbindingsgeheim niet kan worden ontsleuteld, bewaart Kima de oorspronkelijke waarde bij het opslaan van andere instellingen. Aanmeldingen via web en Subsonic krijgen afzonderlijke limieten per gebruikersnaam voor mislukte wachtwoorden. Geldige app-sleutels en bestaande sessies blijven werken. Accounts en ingestelde verbindingen blijven behouden."
            },
            "fork.123.devices": {
                "title": "Apparaten goedkeuren en gedeelde links beveiligen",
                "summary": "Nieuwe apparaten hebben toestemming van de eigenaar nodig; gedeelde links tonen minder interne informatie.",
                "body": "Zelfs met de juiste koppelcode krijgt een nieuw apparaat pas toegang na goedkeuring door de accounteigenaar. Publieke muzieklinks geven alleen gegevens terug die nodig zijn om de gedeelde inhoud weer te geven. Moderne OpenSubsonic-authenticatie met app-sleutels blijft beschikbaar."
            },
            "fork.123.library": {
                "title": "Veiligere bibliotheekscans en ontbrekende bestanden",
                "summary": "Verwerk verwijzingen binnen de muziekmap, voorkom onveilig verwijderen en behandel ontbrekende audio correct.",
                "body": "De scanner volgt symbolische links naar bestanden en mappen binnen de muziekroot en voorkomt dubbele nummers. Onze OxygenGS-fork weigert bewust links die buiten de muziekroot verwijzen, in overeenstemming met de bestaande afspeel- en verwijderbeveiliging. Discover Weekly controleert links ook voordat Lidarr of de opruimfunctie bestanden verwijdert. Ontbrekende audio geeft een duidelijke niet-beschikbaarmelding in plaats van een algemene serverfout."
            },
            "fork.123.playback": {
                "title": "Consistente weergave op al je apparaten",
                "summary": "Leeggemaakte wachtrijen blijven leeg en voortgangsresets voor audioboeken blijven bewaard.",
                "body": "Na het leegmaken van de wachtrij verschijnt het laatste nummer niet opnieuw bij het herladen. Een gewiste wachtrij wordt doorgegeven aan andere apparaten. Het opnieuw openen van een pagina overschrijft de actuele weergave op een ander apparaat niet met verouderde informatie. Het resetten van audioboekvoortgang blijft behouden."
            },
            "fork.123.integrations": {
                "title": "Veiligere imports en gedeelde bibliotheek",
                "summary": "Verbeteringen voor Soulseek, Lidarr en muzieklinks, met versie 2 van de publieke bibliotheekfeed.",
                "body": "Soulseek/slskd weigert downloads die buiten de downloadmap verwijzen en kan de volgende bron proberen. Lidarr herstelt onleesbare webhookgeheimen zonder onbeveiligde gebeurtenissen te accepteren. Imports controleren ondersteunde muziek-URL's; de niet meer werkende Bandcamp-import is verwijderd. De optionele publieke bibliotheekfeed gebruikt versie 2 en toont dagelijkse afspeeltellingen volgens de ingestelde deelrechten. Settings Studio 2.0, Nederlands/Engels, OxygenGS-branding, Lidarr, Soulseek en moderne OpenSubsonic-clients blijven behouden."
            }
        }
    },
    // release-candidate:1.22.0
    "1.22.0": {
        "titles": {
            "Kima Hub 1.22.0 \u2014 Settings Studio": "Kima Hub 1.22.0 \u2014 Settings Studio"
        },
        "summaries": {
            "A redesigned Settings Studio with grouped navigation, a calmer visual hierarchy, and responsive forms that retain unfinished changes.": "Een volledig vernieuwd instellingenmenu met duidelijke categorie\u00ebn, rustige vormgeving en mobiele formulieren die onopgeslagen wijzigingen behouden."
        },
        "items": {
            "fork.122.overview": {
                "title": "Settings Studio-overzicht",
                "summary": "Persoonlijke instellingen, weergave, verbindingen, bibliotheek en beheer in \u00e9\u00e9n overzicht.",
                "body": "De lange instellingenpagina is vervangen door een overzicht met categoriekaarten. Kies een onderdeel en werk in \u00e9\u00e9n gericht paneel. De donkere kaarten, subtiele amberaccenten en typografie sluiten aan op de vormgeving van onze fork. Bestaande muziek, downloads en accountinstellingen veranderen niet."
            },
            "fork.122.navigation": {
                "title": "Instellingen sneller vinden op ieder scherm",
                "summary": "Doorzoekbare desktopnavigatie, mobiele categorieknoppen en een keuzemenu per onderdeel.",
                "body": "Op desktop is er een vaste gegroepeerde sidebar met zoekfunctie en markering van het actieve onderdeel. Op mobiel gebruik je categorieknoppen en een gegroepeerd keuzemenu. Bestaande directe links naar geldige instellingen blijven werken. Ongeldige of afgeschermde beheerderslinks worden veilig naar het overzicht geleid. Nederlandse en Engelse teksten zijn inbegrepen."
            },
            "fork.122.controls": {
                "title": "Consistente en toegankelijke bediening",
                "summary": "Vernieuwde sectiekaarten, grotere aanraakvlakken, duidelijke focus en brede invoervelden op mobiel.",
                "body": "Formulieren hebben consistente tussenruimte, kaders en focuskleuren. Knoppen voor het tonen van wachtwoorden hebben toegankelijke labels. URL-, API-sleutel- en opslagvelden gebruiken waar nodig de beschikbare breedte op telefoons. Bestaande verbindingstests, schakelaars, opslagfuncties en accountbeveiliging blijven hetzelfde werken."
            },
            "fork.122.data": {
                "title": "Instellingen en muziek blijven behouden",
                "summary": "Wissel van onderdeel zonder onopgeslagen wijzigingen te verliezen; API's en databasegeschiedenis blijven intact.",
                "body": "Settings Studio houdt de onderliggende formulieren actief terwijl je tussen zichtbare onderdelen wisselt. Niet-opgeslagen wijzigingen en tijdelijke formulierstatus blijven daardoor bewaard. Wijzigingen opslaan blijft beschikbaar. Beheerdersopties zijn verborgen voor gewone gebruikers. Deze interface-update wijzigt geen backendroutes, Prisma-migraties, Docker-opslagkoppelingen of bestaande muziekbestanden. Maak v\u00f3\u00f3r een live-update een volledige back-up van /data en controleer dat herstel werkt."
            }
        }
    },
    // release-candidate:1.21.0
    "1.21.0": {
        "titles": {
            "Kima Hub 1.21.0 \u2014 Streamlined Music Integrations": "Kima Hub 1.21.0 \u2014 opgeschoonde muziekintegraties"
        },
        "summaries": {
            "Retires the experimental Downtify connector while preserving Lidarr, Soulseek, existing music and upgrade history.": "De experimentele Downtify-koppeling verdwijnt. Lidarr, Soulseek, bestaande muziek en updategeschiedenis blijven behouden."
        },
        "items": {
            "fork.121.retired-connector": {
                "title": "Experimentele Downtify-koppeling verwijderd",
                "summary": "De instabiele koppeling, instellingen, achtergrondimport en handmatig verzenden naar Downtify zijn verwijderd.",
                "body": "De eerdere optionele Downtify-integratie maakt geen deel meer uit van Kima. De koppelingsinterface, statusknoppen, automatische importtaken, externe API-routes, bestandscontroles en optionele gedeelde stagingkoppeling zijn verwijderd. Kima verstuurt vanuit deze versie geen nieuwe Downtify-opdrachten. Een afzonderlijk ge\u00efnstalleerde Downtify-server wordt niet automatisch gestopt of verwijderd; de beheerder kan die apart uitzetten."
            },
            "fork.121.downloads": {
                "title": "Normale downloads via Lidarr en Soulseek blijven werken",
                "summary": "Het Downloadsoverzicht toont nog steeds de Kima-downloadgeschiedenis van de aangemelde gebruiker.",
                "body": "De bestaande Lidarr-albumaanvragen, Soulseek-downloads en muziekbibliotheekscanner blijven beschikbaar. De Downloadspagina is vereenvoudigd tot de eigen Kima-downloadtaken, zonder afzonderlijke externe wachtrij of voorbereide Spotify-verzendknoppen. Deze broncodewijziging past geen live muziekpaden of inloggegevens van downloadclients aan."
            },
            "fork.121.preserve-media": {
                "title": "Eerder ge\u00efmporteerde muziek en databasegeschiedenis blijven behouden",
                "summary": "De update verwijdert, verplaatst of herschrijft geen bestaande muziek en wist geen importgeschiedenis.",
                "body": "Bestaande muziek in /music, gebruikersgegevens in /data, historische PostgreSQL-migraties en oude importregistraties blijven bewust bewaard. Het historische databaseschema blijft staan om updates uit oudere versies niet-destructief te maken. Dit is een verwijdering van applicatiecode, geen opdracht om opslag op te schonen. Eerder ge\u00efmporteerde bestanden blijven beschikbaar voor normale bibliotheekscans en afspelen. Verwijder geen oude muziekmap alleen omdat een eerdere importeur deze heeft gemaakt."
            },
            "fork.121.upgrade": {
                "title": "Gecontroleerd bijwerken na bouw- en veiligheidstests",
                "summary": "Laat de bestaande image staan tot de nieuwe versie de offici\u00eble releasecontroles heeft doorlopen.",
                "body": "De verwijdering heeft frontend- en backendtests, een database-upgrade met hersteltest, non-rootcontroles en AMD64/ARM64 Docker-builds doorstaan. Een offici\u00eble image vereist daarnaast een release-preflight op exact dezelfde main-commit en beoordeling van beveiligingsbevindingen. Maak v\u00f3\u00f3r een productie-update een volledige back-up van /data en controleer een onafhankelijk herstel. Behoud de bestaande /music-koppeling. Een los ge\u00efnstalleerde Downtify-server blijft onafhankelijk beheerd."
            }
        }
    },
    // release-candidate:1.20.0
    "1.20.0": {
        "titles": {
            "Kima Hub 1.20.0 \u2014 Native Downtify Imports": "Kima Hub 1.20.0 \u2014 Downtify automatisch importeren"
        },
        "summaries": {
            "Import new verified Downtify tracks into Kima or optionally let Lidarr manage the final file, with independent receipts in both libraries.": "Importeer nieuwe, gecontroleerde Downtify-nummers in Kima of laat optioneel Lidarr de uiteindelijke bestanden beheren, met afzonderlijke bevestiging in beide bibliotheken."
        },
        "items": {
            "fork.120.native-import": {
                "title": "Downtify-nummers automatisch importeren",
                "summary": "Nieuwe voltooide Spotify-nummers worden gecontroleerd en ge\u00efndexeerd zonder apart importscript op de host.",
                "body": "Beheerders koppelen Downtify in Instellingen, leggen een startpunt vast en schakelen de automatische import expliciet in. Alleen nieuwe, aan het gekoppelde account toebehorende voltooide nummers worden verwerkt. Kima controleert de originele bestandsidentiteit, metadata, volledige audiodecodering, grootte en SHA-256. Bestaande downloads en onduidelijke taken worden niet stilzwijgend opnieuw verwerkt."
            },
            "fork.120.lidarr-handoff": {
                "title": "Optioneel importeren via Lidarr",
                "summary": "Laat Lidarr zelf het definitieve muziekbestand beheren; Kima bepaalt de opslaglocatie niet.",
                "body": "Kies Kima of Lidarr als beheerder van de import. Kima blijft de standaard; Lidarr is niet nodig voor een normale installatie. Bij Lidarr slaat Kima een volledig gecontroleerd bestand op in een afzonderlijke gedeelde downloadsmap. Alleen \u00e9\u00e9n exacte artiest-, album-, release- en trackmatch wordt zonder overschrijven via de Lidarr-import-API overgedragen. Lidarr kiest zelf de uiteindelijke bestandsnaam en map. Automatisch artiesten toevoegen staat standaard UIT."
            },
            "fork.120.dual-receipts": {
                "title": "Afzonderlijke bevestiging door Lidarr en Kima",
                "summary": "Een download of voltooide Lidarr-opdracht is pas ge\u00efmporteerd na controle van de echte bestanden en bibliotheekrecords.",
                "body": "Kima controleert de exacte Lidarr-trackfile met de vastgelegde artiest-, album- en track-ID, speelduur, bestandsgrootte en volledige SHA-256 van het definitieve bestand. Een voltooide opdracht met resultaat onbekend wordt alleen aanvaard wanneer alle fysieke controles slagen. Daarna controleert Kima zijn eigen bibliotheekscan. Instellingen toont afzonderlijke wacht- en successtatussen."
            },
            "fork.120.file-safety": {
                "title": "Veilige stagingrechten en herstel zonder dubbele imports",
                "summary": "Gecontroleerde stagingbestanden blijven leesbaar na het kopi\u00ebren door Lidarr, zonder ongecontroleerde tijdelijke bestanden vrij te geven.",
                "body": "Een tijdelijk audiobestand blijft priv\u00e9 totdat de volledige validatie slaagt. Daarna krijgen uitsluitend de gecontroleerde stagingbestanden passende leesrechten, ook als Lidarr en Kima als verschillende systeemgebruikers werken. De Kima-only-modus behoudt zijn bestaande bestandsrechten. Pad- en mountcontroles, publiceren zonder overschrijven, eenmalige importopdrachten en duurzame databasebevestigingen voorkomen dubbele imports. Bestaande muziek wordt niet massaal verplaatst of verwijderd."
            },
            "fork.120.portable-setup": {
                "title": "Draagbare Docker-configuratie en Nederlandse statusweergave",
                "summary": "Gebruik ondersteunde Docker-installaties met expliciete opslagkoppelingen en heldere Nederlands/Engelse importstatussen.",
                "body": "De optionele Compose-uitbreiding koppelt alleen een bestaande gedeelde stagingmap. Een normale installatie zonder Lidarr heeft die niet nodig. Kima verifieert de muziekschijf, de aparte downloadsmap en of Lidarr de stagingmap kan zien voordat de koppeling actief wordt. De interface maakt onderscheid tussen wachten op Lidarr, wachten op de Kima-scan, door Lidarr bevestigd en door Kima ge\u00efmporteerd."
            },
            "fork.120.safe-upgrade": {
                "title": "Aanvullende migraties en gecontroleerd bijwerken",
                "summary": "Oudere RC6-imports en bestaande Docker-koppelingen blijven behouden; een gecontroleerde back-up is vereist voor een veilige upgrade.",
                "body": "De extra databasevelden en het importregister zijn aanvullend en standaard uitgeschakeld. Kima verandert bij het bijwerken geen bestaande muziekmappen, externe scripts, oude imports of gebruikerssessies. Maak v\u00f3\u00f3r een productie-upgrade een volledige back-up van /data en de configuratie en controleer een onafhankelijk herstel. Een oudere container terugzetten draait PostgreSQL-migraties niet terug. Voor de offici\u00eble versie blijven onafhankelijke AMD64/ARM64-controles en beoordeling van beveiligingsbevindingen verplicht."
            }
        }
    },
    // release-candidate:1.19.0
    "1.19.0": {
        "titles": {
            "Kima Hub 1.19.0 \u2014 Downtify Settings": "Kima Hub 1.19.0 \u2014 Downtify-instellingen"
        },
        "summaries": {
            "Pair a Downtify device in Settings and manage safe, individually enabled Spotify request and manual download controls.": "Koppel een Downtify-apparaat in Instellingen en beheer veilige, afzonderlijk in te schakelen Spotify-aanvragen en handmatige downloads."
        },
        "items": {
            "fork.119.downtify-settings": {
                "title": "Downtify instellen vanuit Instellingen",
                "summary": "Beheerders kunnen een Downtify-apparaat testen en koppelen zonder Docker-geheimen te bewerken.",
                "body": "Open Instellingen > Integraties > Downtify om een vertrouwd serveradres en gekoppeld apparaattoken in te voeren. Controleer eerst de server en het account. De gepubliceerde v1.18.0-image bevat deze functie niet; zij is pas beschikbaar na afzonderlijke goedkeuring, publicatie en installatie van deze versie."
            },
            "fork.119.device-security": {
                "title": "Versleutelde, accountgebonden koppeling",
                "summary": "Bewaar apparaatgeheimen versleuteld en bind aanvragen aan een gecontroleerde server en gebruiker.",
                "body": "Downtify gebruikt de bestaande versleutelingssleutel voor instellingen en bewaart de exacte externe server, het numerieke gebruikers-ID, de gebruikersnaam en de Kima-beheerder. De API geeft het apparaattoken nooit terug. Bij opnieuw koppelen gaan alle functieschakelaars weer UIT. Een gebruiker kan geen willekeurige download-URL of extern account opgeven."
            },
            "fork.119.manual-controls": {
                "title": "Afzonderlijke schakelaars voor handmatige aanvragen",
                "summary": "Schakel wachtrijweergave, opgeslagen Spotify-nummers en bewust verzenden per functie in.",
                "body": "Alle schakelaars staan standaard UIT. Een beheerder kan de accountgebonden wachtrij, het bewaren van Spotify-nummeraanvragen, het handmatig verzenden van \u00e9\u00e9n nummer na uitdrukkelijke bevestiging en handmatige statuscontroles afzonderlijk activeren. Mislukte of onduidelijke verzendingen worden niet automatisch herhaald. Een voltooide externe taak bewijst geen geslaagde bibliotheekimport of opname-identiteit."
            },
            "fork.119.docker-compatibility": {
                "title": "Bestaande Docker-instellingen blijven behouden",
                "summary": "Vervang bestaande tokens niet stilzwijgend en verander niets aan opslag of import.",
                "body": "Een bestaande, via Docker beheerde Downtify-verbinding of apparaattoken blokkeert koppeling via de browser totdat de beheerder bewust migreert. Database-instellingen werken per aanvraag zonder process.env te wijzigen. Geavanceerde bron- en audiocontroles blijven in databasemodus uitgeschakeld totdat een afzonderlijke alleen-lezen staging-koppeling is beoordeeld. Importer v5 en de DAS-opslag blijven ongewijzigd."
            },
            "fork.119.backup": {
                "title": "Controleer een volledige back-up v\u00f3\u00f3r het bijwerken",
                "summary": "E\u00e9n aanvullende PostgreSQL-migratie vereist een herstelbare back-up van /data.",
                "body": "Deze versie voegt de tabel DowntifyIntegration toe. Maak voor elke productie-update een back-up van het volledige permanente /data-volume, controleer een onafhankelijk herstel, bewaar de bestaande Compose/Dockge-configuratie en opslagkoppelingen en beoordeel de beveiligingsresultaten van de AMD64- en ARM64-images. Alleen een oudere image terugzetten maakt de migratie niet ongedaan. Een broncodemerge en CI-goedkeuring geven geen toestemming tot publiceren of installeren."
            }
        }
    },
    // release-candidate:1.17.1
    "1.17.1": {
        "titles": {
            "Kima Hub 1.17.1 \u2014 Upstream Polish": "Kima Hub 1.17.1 \u2014 Upstream-verbeteringen"
        },
        "summaries": {
            "Faster home loading, sharper protected covers, Release Radar navigation, better Docker health and more polished controls.": "Een sneller startscherm, scherpere beveiligde hoezen, Release Radar in het menu, betere Docker-controle en verfijnde bediening."
        },
        "items": {
            "fork.1171.health": {
                "title": "Betrouwbare controle van de volledige Docker-container",
                "summary": "De container is pas gezond als web, API, database, Redis en benodigde analyzers werken.",
                "body": "De alles-in-\u00e9\u00e9n-container controleert nu het startscherm, de backend, PostgreSQL en Redis en ook MusiCNN en CLAP, tenzij CLAP is uitgeschakeld. Een opstartmarge van vijf minuten voorkomt foutieve meldingen tijdens het starten. Problemen worden met een duidelijke oorzaak in het Docker-gezondheidslog gemeld.",
                "links": {}
            },
            "fork.1171.home": {
                "title": "Het startscherm laadt onderdelen afzonderlijk",
                "summary": "Bekijk beschikbare aanbevelingen en collecties zonder op de langzaamste aanvraag te wachten.",
                "body": "Recent beluisterde muziek, nieuwe toevoegingen, aanbevelingen, mixes, populaire artiesten, podcasts en luisterboeken laden onafhankelijk. Alleen onderdelen die nog laden krijgen een tijdelijke weergave; de beveiliging bij accountwisselingen blijft intact. Statistieken passen zich bovendien aan de beschikbare breedte aan wanneer zijpanelen geopend zijn.",
                "links": {
                    "/": "Open startscherm",
                    "/stats": "Bekijk statistieken"
                }
            },
            "fork.1171.artwork": {
                "title": "Scherpere albumhoezen en minder lege afbeeldingen",
                "summary": "Krijg geschikte afbeeldingsgroottes op scherpe schermen en blader zonder snelle limietoverschrijding.",
                "body": "De browser kiest voortaan een passende afbeeldingsgrootte voor bibliotheekhoezen, met een bestaande maximale breedte van 2048 pixels. Beveiligde afbeelding-URL's, controle per aanvraag en afbeeldingen van andere bronnen blijven ongewijzigd. De limiet voor albumhoezen gaat van 500 naar 3000 aanvragen per minuut per IP-adres; alle andere API-, login- en webhooklimieten blijven gelijk.",
                "links": {
                    "/collection?tab=albums": "Bekijk albums"
                }
            },
            "fork.1171.radar": {
                "title": "Release Radar in het menu op desktop en mobiel",
                "summary": "Open nieuwe en binnenkort verschijnende albums rechtstreeks via de navigatie.",
                "body": "De al bestaande pagina Release Radar staat nu in het desktopmenu onder Verkennen en bij de snelle links op mobiel. De gegevens van gevolgde artiesten en de bestaande bevoegdheden voor albumaanvragen blijven ongewijzigd. Engelse en Nederlandse labels volgen de gekozen interfacetaal.",
                "links": {
                    "/releases": "Open Release Radar"
                }
            },
            "fork.1171.mosaics": {
                "title": "Nettere hoezen voor mixes en afspeellijsten",
                "summary": "Vul de afbeeldingsruimte zonder dubbele hoezen of lege vlakken.",
                "body": "Bij twee hoezen staan ze naast elkaar, bij drie staat \u00e9\u00e9n grote naast twee kleinere en vier hoezen vullen een raster van twee bij twee. Dubbele afbeeldingen verdwijnen en een mislukte hoes laat geen leeg vlak achter. Nederlandse knoppen, afspeellijsten, toetsenbordbediening, voortgang en toegangsrechten blijven behouden.",
                "links": {
                    "/browse/playlists": "Bekijk afspeellijsten"
                }
            },
            "fork.1171.polish": {
                "title": "Donkere systeembediening en toegankelijke speler",
                "summary": "Verbeter invoervelden, tekstselectie en herkenning van Nu afspelen voor schermlezers.",
                "body": "De eigen invoervelden, datumkiezers, geselecteerde tekst, invoercursor en Firefox-schuifbalken volgen beter de donkere vormgeving. Schermlezers herkennen de speler op desktop en mobiel als Nu afspelen; de afspeelknoppen houden een afzonderlijke naam. De audio-engine, wachtrij, OpenSubsonic-inlogmethode en database blijven ongewijzigd.",
                "links": {}
            }
        }
    },
    // release-candidate:1.17.0
    "1.17.0": {
        "titles": {
            "Kima Hub 1.17.0 \u2014 Library Intelligence": "Kima Hub 1.17.0 \u2014 Bibliotheekintelligentie"
        },
        "summaries": {
            "Check library health and Soulseek imports, preview possible matches, and confirm reversible album corrections.": "Controleer de bibliotheek en Soulseek-imports, bekijk mogelijke koppelingen en bevestig herstelbare albumcorrecties."
        },
        "items": {
            "fork.117.doctor": {
                "title": "Library Doctor: veilige bibliotheekcontrole",
                "summary": "Controleer ontbrekende nummers, beschadigde bestanden, missend artwork en mogelijke importproblemen.",
                "body": "Beheerders kunnen in Instellingen een rapport op aanvraag starten. Het toont volgens de bestaande bibliotheekindex ontbrekende of beschadigde nummers, ontbrekende albumhoezen en artiestenfoto's en mogelijke problemen met Soulseek-imports. Er start geen volledige scan, bestandsverplaatsing of metadatawijziging.",
                "links": {
                    "/settings": "Open instellingen"
                }
            },
            "fork.117.inbox": {
                "title": "Slimme downloadinbox",
                "summary": "Maak onderscheid tussen voltooide Soulseek-downloads en nummers die echt zijn ge\u00efndexeerd.",
                "body": "De alleen voor beheerders beschikbare inbox controleert maximaal 25 recente eigen Soulseek-downloadtaken. Met een veilig relatief pad onder de muziekmap kunnen nieuwe imports exact aan een ge\u00efndexeerd nummer worden gekoppeld. Oude downloads zonder betrouwbaar bestandsbewijs blijven ongeverifieerd. Mislukte, nog niet ge\u00efndexeerde, ontbrekende en verdachte imports krijgen afzonderlijke statussen.",
                "links": {
                    "/settings": "Controleer Soulseek-imports"
                }
            },
            "fork.117.suggestions": {
                "title": "Voorstellen voor artiest en album vergelijken",
                "summary": "Bekijk de aanwijzingen voordat je een gedownload nummer aan een bestaande artiest of album koppelt.",
                "body": "Bij geschikte imports stelt de app bestaande bibliotheekartiesten en, alleen wanneer de gegevens ondubbelzinnig zijn, een bestaand album voor op basis van de mapnaam of exacte titel en vergelijkbare speelduur. Een tegenstrijdige artiest, dubbele release of ontbrekend bestand levert geen uitvoerbare correctie op. Een voorbeeldweergave wijzigt niets.",
                "links": {
                    "/collection?tab=artists": "Bekijk artiesten"
                }
            },
            "fork.117.repair": {
                "title": "Albumkoppelingen bevestigen en terugdraaien",
                "summary": "Corrigeer na controle een albumkoppeling met een herstelrecord en maak de wijziging veilig ongedaan.",
                "body": "Bij een bevestiging in twee stappen controleert de server binnen \u00e9\u00e9n database-transactie opnieuw de eigenaar, het ge\u00efndexeerde nummer, bron- en doelalbum, bestandsgrootte en wijzigingsdatum. Alleen de albumkoppeling in de database verandert; artiestenaantallen worden bijgewerkt en de scanner kan de handmatige keuze niet ongemerkt overschrijven. Herstellen brengt de oorspronkelijke koppeling veilig terug. Audiobestanden worden niet verplaatst, opnieuw getagd of verwijderd. Deze release bevat een PostgreSQL-migratie: maak v\u00f3\u00f3r de update een afzonderlijk herstelbare /data-back-up.",
                "links": {
                    "/settings": "Open downloadinbox"
                }
            },
            "fork.117.hardening": {
                "title": "Privacy en verbeterde Soulseek-herkenning",
                "summary": "Verbeter accountisolatie, priv\u00e9afbeeldingen, live verbindingen en herkenning van afspeelbare singles.",
                "body": "De privacyfix uit PR #175 beschermt accountgegevens en priv\u00e9afbeeldingen, herstelt SSE-verbindingen en voorkomt dubbele Soulseek-acties. De catalogusfix uit PR #176 herkent lokaal ge\u00efndexeerde afspeelbare Soulseek-singles zonder te beweren dat het hele album aanwezig is; echte lokale nummer-ID's blijven behouden. Moderne authenticatie voor Symfonium en Feishin blijft werken. Het nieuwe upstream muziekmodel uit Kima v1.12 en automatische heranalyse maken geen deel uit van deze versie.",
                "links": {
                    "/collection?tab=albums": "Bekijk albums"
                }
            }
        }
    },
    // release-candidate:1.16.2
    "1.16.2": {
        "titles": {
            "Kima Hub 1.16.2 \u2014 Soulseek Singles in Artist Albums": "Kima Hub 1.16.2 \u2014 Soulseek-singles zichtbaar bij artiesten"
        },
        "summaries": {
            "Show verified locally downloaded Soulseek singles as playable tracks on their artist and MusicBrainz album pages.": "Toon gecontroleerde, lokaal gedownloade Soulseek-singles als afspeelbare nummers op artiest- en MusicBrainz-albumpagina's."
        },
        "items": {
            "fork.1162.catalog": {
                "title": "Gedownloade singles staan bij de juiste artiest en release",
                "summary": "Herken lokaal ge\u00efndexeerde singles in MusicBrainz-albumlijsten zonder muziekbestanden te verplaatsen.",
                "body": "Na downloaden en indexeren kan een Soulseek-single op de bijbehorende artiesten- en MusicBrainz-releasepagina als beschikbaar verschijnen, ook als het bestand andere albumtags of Unknown Album heeft. Kima koppelt catalogusnummers uitsluitend aan afspeelbare lokale bestanden van dezelfde gecontroleerde artiest. Een overeenkomende MusicBrainz-opname-ID krijgt voorrang; anders moeten titel, versie, artiest en speelduur voldoende precies overeenkomen. Ook ondubbelzinnige nummerprefixen in bestandsnamen binnen Singles/Kima Downloads worden herkend. Een andere uitvoerder, remix, liveversie of andere opname wordt niet zomaar gelijkgesteld. Bij elk verzoek wordt de gecachete MusicBrainz-informatie gecombineerd met de actuele lokale beschikbaarheid. De muziekbestanden en oorspronkelijke albumidentiteiten blijven ongewijzigd.",
                "links": {
                    "/collection?tab=artists": "Bekijk artiesten"
                }
            },
            "fork.1162.playback": {
                "title": "Speel aanwezige nummers af zonder het hele album als bezit te markeren",
                "summary": "Gebruik echte lokale nummer-ID's voor afspelen en wachtrijen; ontbrekende nummers blijven previews.",
                "body": "Een release kan zowel aanwezige lokale nummers als alleen voorbeeldnummers bevatten. Gecontroleerde lokale nummers krijgen nu afspeelknoppen op de albumpagina bij de artiest. Afspelen en toevoegen aan de wachtrij gebruiken de werkelijke lokale nummer-ID en albuminformatie. Bij het afspelen of willekeurig afspelen van een gedeeltelijk aanwezig album worden uitsluitend beschikbare nummers gebruikt. Voorbeeldnummers komen niet in de wachtrij of afspeellijst terecht. E\u00e9n aanwezige single maakt niet automatisch het hele album eigendom. Een aanvraag voor het volledige album blijft mogelijk als de gebruiker daarvoor rechten heeft. Ontbrekende of beschadigde bestanden worden niet als afspeelbaar getoond.",
                "links": {
                    "/collection?tab=albums": "Bekijk albums"
                }
            },
            "fork.1162.indexing": {
                "title": "Vernieuw de beschikbaarheid na het scannen van nieuwe singles",
                "summary": "Nieuwe Soulseek-imports horen bij je bibliotheek; ververs artiest- en albumpagina's na een geslaagde scan.",
                "body": "Nieuwe handmatige Soulseek-downloads worden als lokale bibliotheekbestanden verwerkt, ook als de artiest eerder alleen via Ontdekken bekend was. Ook bestaande imports uit de speciale downloadmap tellen mee bij het koppelen van nummers. Na een geslaagde bibliotheekscan vernieuwt Kima de relevante artiest-, album- en bibliotheekgegevens, zodat nieuwe nummers niet onnodig achter verouderde catalogusinformatie verborgen blijven. Deze patch voegt geen databasemigratie toe, verplaatst of herschrijft geen muziek en verandert niets aan Soulseek-transport, maprechten, OpenSubsonic-authenticatie of Artwork Recovery. Maak v\u00f3\u00f3r het bijwerken een volledige back-up van het blijvende /data-volume en controleer of herstel werkt. Native AMD64/ARM64-controles, kwetsbaarheids- en geheime-sleutelscans, expliciete beveiligingsbeoordeling en beveiligde publicatie blijven verplicht.",
                "links": {
                    "/collection?tab=tracks": "Open muziekbibliotheek"
                }
            }
        }
    },
    // release-candidate:1.16.1
    "1.16.1": {
        "titles": {
            "Kima Hub 1.16.1 \u2014 Soulseek Download Fix": "Kima Hub 1.16.1 \u2014 Soulseek-downloads hersteld"
        },
        "summaries": {
            "Fix Soulseek permission-denied downloads in the all-in-one Docker installation while preserving music-library permissions.": "Herstel Soulseek-downloads die vastlopen op toegangsrechten in de all-in-one Docker-installatie, zonder schrijfrechten voor de hele muziekbibliotheek."
        },
        "items": {
            "fork.1161.soulseek": {
                "title": "Soulseek-downloads werken weer met de niet-rootbackend",
                "summary": "Sla P2P-downloads op in een afzonderlijke importmap met beperkte schrijfrechten.",
                "body": "De backend in de all-in-one-container draait als gebruiker zonder rootrechten. Voorheen probeerde Soulseek nieuwe artiest- en albummappen direct in de muziekmap aan te maken. Dit kon mislukken met EACCES: permission denied. Zowel handmatige P2P-downloads als automatische Soulseek-downloads worden voortaan in Singles/Kima Downloads binnen de ingestelde muziekbibliotheek opgeslagen. Bij het opstarten bereidt de container uitsluitend deze importmap voor de backendgebruiker voor. Andere muziekbestanden en maprechten blijven ongewijzigd. Nieuwe downloads kunnen daarna via de bestaande muziekscan worden ge\u00efmporteerd.",
                "links": {
                    "/collection?tab=tracks": "Open muziekbibliotheek"
                }
            },
            "fork.1161.permissions": {
                "title": "De rest van je muziekbibliotheek blijft beschermd",
                "summary": "Geen algemene schrijfrechten, geen rootbackend en geen automatische wijzigingen aan bestaande muziekmappen.",
                "body": "Een bestaande Soulseek-importmap krijgt niet zonder toestemming een andere eigenaar. Er worden geen recursieve chmod- of chown-opdrachten op de muziekbibliotheek uitgevoerd. Is de /music-koppeling alleen-lezen, gebruikt de host root-squash of blokkeert het bestandssysteem het aanmaken van de importmap, dan zijn nog beperkte rechten voor /music/Singles/Kima Downloads nodig op de host. Kima blijft opstarten en geeft een gerichte foutmelding. Bestandsnamen en mapnamen worden gecontroleerd op onveilige paden. Bestaande muziek en eerdere downloads worden niet verplaatst. Afspelen, moderne Symfonium- en Feishin-authenticatie en Artwork Recovery veranderen niet. Deze hotfix voegt geen databasemigratie toe. Maak v\u00f3\u00f3r de update een volledige back-up van het blijvende /data-volume. Bestaande kwetsbaarheden in Docker-images moeten voor publicatie apart beoordeeld worden.",
                "links": {
                    "/settings": "Open instellingen"
                }
            }
        }
    },
    // release-candidate:1.16.0
    "1.16.0": {
        "titles": {
            "Kima Hub 1.16.0 \u2014 Artwork Recovery": "Kima Hub 1.16.0 \u2014 Herstel van afbeeldingen"
        },
        "summaries": {
            "Find more local covers and repair missing album and artist artwork from Settings without rescanning your music library.": "Vind meer lokale hoezen en herstel ontbrekende album- en artiestenafbeeldingen via Instellingen, zonder de hele muziekbibliotheek opnieuw te scannen."
        },
        "items": {
            "fork.1160.folder": {
                "title": "Meer albumhoezen uit je muziekmappen",
                "summary": "Herken ingebedde hoezen en afbeeldingen met de naam cover, folder, front of album.",
                "body": "Wanneer een audiobestand geen ingebedde hoes heeft, zoekt Kima voortaan in dezelfde map naar afbeeldingen met de naam cover, folder, front of album (JPG, JPEG, PNG of WebP). Pas daarna worden externe aanbieders geraadpleegd. Ingebedde hoezen krijgen voorrang; gevonden mapafbeeldingen worden gecontroleerd en als echte JPEG in de afbeeldingscache opgeslagen.\n\nDit werkt wanneer een nummer wordt verwerkt. De normale scanner slaat ongewijzigde, eerder ge\u00efndexeerde nummers nog steeds over. Gebruik daarvoor de aparte herstelknop.",
                "links": {
                    "/collection?tab=albums": "Bekijk albums"
                }
            },
            "fork.1160.album": {
                "title": "Ontbrekende hoezen van bestaande albums herstellen",
                "summary": "Herstel albumhoezen in begrensde rondes vanuit Instellingen, zonder volledige muziekscan.",
                "body": "Beheerders kunnen bij Instellingen > Artwork het herstellen van albumhoezen starten. Per ronde worden maximaal 200 albums gecontroleerd. Als er meer albums zijn, kun je daarna verdergaan. De herstelactie kijkt naar ontbrekende of lege hoezen en naar lokale cacheverwijzingen waarvan het bestand verdwenen kan zijn. Eerst worden ingebedde afbeeldingen en lokale hoezen geprobeerd, vervolgens de bestaande externe bronnen Deezer, Cover Art Archive en Fanart.tv.\n\nGeldige lokale hoezen, bestaande externe afbeeldingsadressen en zelfgekozen afbeeldingen blijven behouden. Muziekbestanden, nummertags en afspeellijsten veranderen niet. De voortgang toont lokale en online vondsten, overgeslagen albums en fouten. Niet ieder album heeft bij de aanbieders een afbeelding.",
                "links": {
                    "/settings": "Open afbeeldingsinstellingen"
                }
            },
            "fork.1160.artist": {
                "title": "Ontbrekende artiestenfoto's terugvinden",
                "summary": "Herstel lokale artiestenfoto's of gebruik bestaande afbeeldingsbronnen zonder eigen keuzes te vervangen.",
                "body": "Een tweede herstelknop in Instellingen > Artwork behandelt maximaal 100 bestaande artiesten per ronde. Kima zoekt naar artist.jpg, artist.jpeg, artist.png of artist.webp bij hun muziek. Een bestand met de naam folder wordt alleen als artiestenfoto gebruikt wanneer de mapnaam bij de artiest past. Een gewone albumhoes wordt dus niet zomaar een artiestenportret.\n\nAls er lokaal niets gevonden wordt, gebruikt Kima de bestaande Fanart.tv- en Deezer-bronnen. Goede huidige afbeeldingen, handmatig gekozen foto's en bestaande externe adressen worden niet vervangen. Voortgang en resultaten staan in Instellingen; zo nodig kun je meer rondes starten.",
                "links": {
                    "/collection?tab=artists": "Bekijk artiesten",
                    "/settings": "Open afbeeldingsinstellingen"
                }
            },
            "fork.1160.safety": {
                "title": "Afbeeldingen herstellen zonder databasemigratie",
                "summary": "Afspeelfuncties en muziekapps blijven hetzelfde; controleer de back-up en beveiligingsmeldingen.",
                "body": "De herstelcode controleert of muziekbestanden binnen de ingestelde muziekbibliotheek staan en weigert onveilige lokale afbeeldingkandidaten. Er gelden limieten voor de bestandsgrootte en afbeeldingen worden gecontroleerd voordat ze in de cache komen. Beide herstelacties zijn alleen voor beheerders toegankelijk, zijn begrensd en vervangen geen afbeelding die ondertussen handmatig werd aangepast. De voortgang en de batchpositie staan in het API-proces en beginnen opnieuw als dat proces herstart. Daarna kun je veilig een nieuwe herstelronde starten.\n\nEr is geen nieuwe databasemigratie en er verandert niets aan de audiomotor, authenticatie of moderne verbindingen met Symfonium en Feishin. Maak voor het bijwerken een volledige back-up van het blijvende gegevensvolume en test het terugzetten afzonderlijk. Kom je van een versie ouder dan v1.14.0, controleer dan ook de eerdere databasemigratie. Bestaande beveiligingsmeldingen over Docker-images vragen nog steeds beoordeling; geslaagde tests betekenen niet dat een image geen kwetsbaarheden bevat.",
                "links": {
                    "/settings": "Open instellingen"
                }
            }
        }
    },
    // release-candidate:1.15.0
    "1.15.0": {
        "titles": {
            "Kima Hub 1.15.0 \u2014 Faster Artist Navigation & Clearer Browsing": "Kima Hub 1.15.0 \u2014 Sneller naar artiesten en duidelijker bladeren"
        },
        "summaries": {
            "Local-first artist navigation, more consistent search tabs and clearer music browsing without changing playback or native clients.": "Sneller naar artiesten vanuit lokale gegevens, betrouwbaardere zoekfilters en duidelijkere navigatie zonder wijzigingen aan afspelen of externe muziekapps."
        },
        "items": {
            "fork.1150.loading": {
                "title": "Rustigere overgangen tussen pagina's",
                "summary": "Album-, collectie- en zoekpagina's behouden hun indeling tijdens het laden.",
                "body": "Nieuwe tijdelijke laadweergaven volgen de vorm van de albumpagina, de collectie met muziektegels en de zoekpagina. In plaats van \u00e9\u00e9n algemeen laadscherm blijft de structuur van de bestemming zichtbaar terwijl de inhoud verschijnt.\n\nDe wijzigingen richten zich op een rustigere, stabielere interface. Er wordt geen gemeten snelheidswinst geclaimd.",
                "links": {
                    "/collection": "Bekijk je collectie"
                }
            },
            "fork.1150.search": {
                "title": "Zoekfilters die de gekozen bron volgen",
                "summary": "Bibliotheek, Ontdekken en P2P mengen geen ongerelateerde resultaten of laadstatussen meer.",
                "body": "Het filter Bibliotheek toont lokale muziek en Ontdekken toont de bijbehorende artiestresultaten. Lege kopjes boven nummers en onjuiste hoofdresultaten worden niet meer getoond. Een P2P-zoekactie houdt een al geladen Bibliotheek- of Ontdekken-weergave niet langer in een laadstatus. Ook de geselecteerde filters en het Nederlandse artiestlabel zijn verbeterd.\n\nDe bestaande zoekdiensten en gebruikersrechten blijven behouden. Dit is een aanpassing van de interface, niet van opslag of aanmelding.",
                "links": {
                    "/search": "Open zoeken"
                }
            },
            "fork.1150.artist": {
                "title": "Lokale artiestinformatie eerder in beeld",
                "summary": "Artiestkaarten bereiden de lokale samenvatting voor en tonen de voortgang van aanvullende gegevens.",
                "body": "Wanneer je met de muis of het toetsenbord een lokale artiestkaart selecteert, bereidt Kima voortaan eerst de kleinere samenvatting uit de eigen database voor. De volledige externe verrijking start pas bij het openen van de artiestpagina. Beide resultaten gebruiken verschillende cachevermeldingen, zodat opgeslagen albums alvast beschikbaar kunnen zijn.\n\nEen zichtbare melding laat zien dat aanvullende informatie nog laadt. Als die optionele gegevens niet beschikbaar komen, kun je het opnieuw proberen terwijl de lokale gegevens zichtbaar blijven. De daadwerkelijke tijdwinst is niet gemeten en hangt onder meer af van netwerk en caches.",
                "links": {
                    "/collection?tab=artists": "Bekijk artiesten"
                }
            },
            "fork.1150.sections": {
                "title": "Direct naar onderdelen van een artiest",
                "summary": "Artiestprofielen krijgen snelkoppelingen naar aanwezige biografie\u00ebn, nummers en albums.",
                "body": "Onder de artiestkop staat een compacte, horizontaal schuifbare navigatie naar onderdelen die echt aanwezig zijn: Over, Populair, Discografie, Beschikbare albums en Vergelijkbare artiesten. De koppelingen werken met toetsenbord en tv-bediening en verwijzen ook bij uitsluitend singles of EP's naar het juiste onderdeel.\n\nAls een artiestprofiel minder dan twee gevulde onderdelen heeft, wordt de navigatie niet getoond.",
                "links": {
                    "/collection?tab=artists": "Bekijk de artiestencollectie"
                }
            },
            "fork.1150.upgrade": {
                "title": "Compatibiliteit en veilig bijwerken",
                "summary": "Afspeelfuncties en clientaanmelding blijven behouden; maak v\u00f3\u00f3r het bijwerken een volledige gegevensback-up.",
                "body": "De wijzigingen van v1.15 zijn beperkt tot de frontend. Deze update voegt geen databasemigratie, vervanging van de audiomotor, ander rechtenmodel of nieuwe eis voor clientaanmelding toe. De moderne ondersteuning voor Symfonium en Feishin blijft behouden.\n\nMaak v\u00f3\u00f3r het bijwerken een volledige back-up van het blijvende /data-volume en controleer een afzonderlijke herstelprocedure. Bij een upgrade vanaf een versie ouder dan v1.14.0 kunnen eerdere databasemigraties nog wel worden uitgevoerd. Voor teruggaan naar een oudere versie moet de back-up van v\u00f3\u00f3r de upgrade worden hersteld; alleen de container terugzetten is niet veilig. Eventuele beveiligingsmeldingen moeten v\u00f3\u00f3r goedkeuring van de stabiele image worden beoordeeld.",
                "links": {
                    "/settings": "Open instellingen"
                }
            }
        }
    },
    // release-candidate:1.14.0
    "1.14.0": {
        "titles": {
            "Kima Hub 1.14.0 \u2014 Smoother Artwork & Smarter Search": "Kima Hub 1.14.0 \u2014 Soepelere afbeeldingen en slimmer zoeken"
        },
        "summaries": {
            "Less blocking image work and more forgiving local music search, with familiar playback and clients.": "Minder blokkerend afbeeldingswerk en slimmer zoeken in je eigen muziek, met vertrouwde spelers en muziekapps."
        },
        "items": {
            "fork.1140.artwork": {
                "title": "Blijven bladeren terwijl afbeeldingen laden",
                "summary": "Lokale afbeeldingen delen bewerkingen en blokkeren geen bestandslezingen en -schrijfacties meer.",
                "body": "Lokale album- en artiestafbeeldingen worden nu gecontroleerd met asynchrone bestandsbewerkingen. Als meerdere schermen tegelijkertijd hetzelfde nog niet voorbereide afbeeldingsformaat vragen, gebruikt Kima \u00e9\u00e9n verkleining. Verschillende verkleiningen worden begrensd om de actieve bediening minder te belasten. De bestanden worden pas beschikbaar na volledig wegschrijven.\n\nDe bestaande bescherming van bestandspaden blijft behouden. Bij een mislukte verkleining gebruikt Kima de oorspronkelijke afbeelding. De code is hiermee beter voorbereid op belasting; hoeveel sneller dit voor jouw opslag en bibliotheek is, hebben we nog niet gemeten.",
                "links": {
                    "/collection?tab=albums": "Bekijk albums"
                }
            },
            "fork.1140.search": {
                "title": "Makkelijker de juiste muziek vinden",
                "summary": "Namen met accenten, exacte treffers en kleine typefouten worden beter verwerkt.",
                "body": "Zoeken in de eigen bibliotheek behoudt nu letters en combinatietekens uit verschillende talen. Exacte artiest-, album- en nummertitels komen v\u00f3\u00f3r ruimere tekstovereenkomsten. Als zowel gewone tekstzoekopdrachten als gedeeltelijke overeenkomsten niets vinden, kan PostgreSQL met trigrammen een kleine spelfout opvangen.\n\nDe fouttolerante zoekopdracht wordt alleen gebruikt vanaf drie tekens en voor muziek uit je eigen bibliotheek. Extern ontdekken blijft ongewijzigd en ontbrekende nummers worden niet als afspeelbaar resultaat aangeboden. Bestaande zoekcaches blijven behouden.",
                "links": {
                    "/collection": "Open bibliotheek"
                }
            },
            "fork.1140.upgrade": {
                "title": "Veilig bijwerken zonder nieuwe audiomotor",
                "summary": "Drie extra zoekindexen worden toegevoegd; je bestaande spelers en muziekclients blijven werken.",
                "body": "Bij deze update wordt de ingebouwde PostgreSQL-extensie pg_trgm ingeschakeld en worden GIN-indexen toegevoegd voor artiestnamen, albumtitels en nummertitels. Bestaande muziekregels en zoektriggers blijven ongemoeid. Het opbouwen van indexen kan tijdelijk extra opslagruimte, processorkracht en database-I/O gebruiken, vooral bij een grote collectie.\n\nMaak v\u00f3\u00f3r het updaten een volledige back-up van het blijvende /data-volume. Teruggaan naar een vorige versie vereist een onafhankelijke back-up van v\u00f3\u00f3r de databasemigratie. De audiomotor, muziekanalyse, rechten en moderne Symfonium-/Feishin-aanmelding veranderen niet. Bestaande meldingen over imagebeveiliging moeten nog steeds beoordeeld worden.",
                "links": {
                    "/settings": "Open instellingen"
                }
            }
        }
    },
    // release-candidate:1.13.1
    "1.13.1": {
        "titles": {
            "Kima Hub 1.13.1 \u2014 Faster Artist Pages": "Kima Hub 1.13.1 \u2014 Snellere artiestpagina's"
        },
        "summaries": {
            "Open saved artist information and local albums without waiting for external metadata providers.": "Open opgeslagen artiestinformatie en lokale albums zonder op externe metadatadiensten te wachten."
        },
        "items": {
            "fork.1131.local-first": {
                "title": "Je lokale albums eerst",
                "summary": "Bij het eerste bezoek aan een artiest hoeft lokale muziek niet meer op externe verrijking te wachten.",
                "body": "Artiestpagina's vragen nu een overzicht uit de eigen database op, los van de volledige verrijkte gegevens. Opgeslagen artiestinformatie, afbeeldingen en afspeelbare lokale albums kunnen verschijnen zodra dat lokale antwoord binnen is. De externe discografie, populaire nummers en aanbevelingen worden aangevuld wanneer hun eigen aanvraag klaar is.\n\nDaardoor houdt een trage externe dienst de eerste weergave van je lokale bibliotheek niet meer tegen. Externe diensten zelf worden niet sneller en we beloven geen vaste laadtijd. Artiesten die alleen via ontdekken beschikbaar zijn, hebben nog steeds externe informatie nodig.",
                "links": {
                    "/collection?tab=artists": "Blader door artiesten"
                }
            },
            "fork.1131.continuity": {
                "title": "Blijf bladeren bij trage externe diensten",
                "summary": "Lokale artiestgegevens blijven beschikbaar als de aanvullende aanvraag mislukt.",
                "body": "Het lokale overzicht heeft een eigen cache en overschrijft de volledige artiestgegevens niet. Eerder geladen volledige gegevens blijven direct bruikbaar. Na voltooide downloads worden de artiestgegevens vernieuwd. Alles afspelen, Shuffle, albumnavigatie en bestaande gebruikersrechten blijven behouden.\n\nDeze onderhoudsupdate voegt geen databasemigratie toe, verandert niets aan de audiomotor of aanmelding van externe muziekapps en reset de muziekanalyse niet.",
                "links": {
                    "/collection": "Open bibliotheek"
                }
            }
        }
    },
    // release-candidate:1.13.0
    "1.13.0": {
        "titles": {
            "Kima Hub 1.13.0 \u2014 A New Look for Your Music": "Kima Hub 1.13.0 \u2014 Een nieuwe uitstraling voor je muziek"
        },
        "summaries": {
            "A redesigned home, music pages, players and queue, with the same music library and familiar controls.": "Een vernieuwde startpagina, muziekpagina's, spelers en wachtrij, met dezelfde bibliotheek en vertrouwde bediening."
        },
        "items": {
            "fork.1130.home": {
                "title": "Een nieuwe start voor je bibliotheek",
                "summary": "Een nieuw welkomstpaneel, gegroepeerde navigatie en vernieuwde muziekkaarten.",
                "body": "De startpagina toont afbeeldingen uit je eigen bibliotheek en geeft directe toegang tot albums, nummers, ontdekkingen en radio. De desktopnavigatie heeft groepen, pictogrammen en een duidelijke markering van de geopende pagina. Muziekkaarten hebben een samenhangende afgeronde vormgeving en volgen je accentkleur. Een lege bibliotheek krijgt een passende weergave, zonder verzonnen luisterstatistieken.",
                "links": {
                    "/": "Open startpagina",
                    "/collection": "Open bibliotheek"
                }
            },
            "fork.1130.details": {
                "title": "Vernieuwde artiest- en albumpagina's",
                "summary": "Grotere afbeeldingen, volledige titels en duidelijke tekstlabels bij de acties.",
                "body": "De koppen van artiest- en albumpagina's geven afbeeldingen en gegevens meer ruimte, met afgebakende achtergronden en een directe teruglink naar de bibliotheek. Lange titels lopen door op meerdere regels. Afspelen, Shuffle, radio en afspeellijstacties hebben zichtbare labels. De indeling en laadweergaven passen zich aan de beschikbare ruimte aan, ook met een geopend zijpaneel.",
                "links": {
                    "/collection?tab=albums": "Bekijk albums"
                }
            },
            "fork.1130.players": {
                "title": "Een samenhangende speler op elk scherm",
                "summary": "Een vernieuwde desktopspeler, mobiele minispeler en schermvullende luisterweergave.",
                "body": "De desktopspeler scheidt muziekgegevens, afspelen en extra functies. De mobiele speler behoudt de veeggebaren voor verkleinen en verbergen en biedt ook expliciete knoppen. De schermvullende speler ondersteunt grotere afbeeldingen, doorlopende titels, songteksten en kleine liggende schermen. Spoelen, volume, sleeptimer, shuffle, herhalen en Vibe gebruiken het bestaande afspeelsysteem. Alleen duidelijke horizontale gebaren wisselen muziek; verticaal scrollen doet dat niet."
            },
            "fork.1130.queue": {
                "title": "Overzicht van wat hierna komt",
                "summary": "Een paneel voor het geselecteerde nummer, duidelijke gedeelten en zichtbare bewerkingsknoppen.",
                "body": "De wachtrij scheidt het geselecteerde nummer, komende muziek en eerder afgespeelde nummers. De knoppen voor verplaatsen, afspelen en verwijderen blijven zichtbaar en staan op smalle schermen onder de gegevens. Verplaatsen blijft beperkt tot komende posities, ook bij meerdere exemplaren van hetzelfde nummer. De wachtrij wissen vereist nog steeds bevestiging.",
                "links": {
                    "/queue": "Open wachtrij"
                }
            },
            "fork.1130.continuity": {
                "title": "Je bibliotheek en instellingen blijven behouden",
                "summary": "Nederlandse en Engelse teksten, toetsenbordbediening en bestaande muziekclients blijven ondersteund.",
                "body": "Dit is een visuele update, geen nieuwe audiomotor of integratie. Bestaande rechten, branding, afspeellijsten en moderne authenticatie voor Symfonium en Feishin blijven behouden. Deze release notes voegen geen toestemmingskeuzes toe en vragen niet om verrijkingsgegevens opnieuw op te bouwen. Maak voor iedere update een volledige back-up van het gegevensvolume. Teruggaan vereist een afzonderlijke back-up van voor de update."
            }
        }
    },
    "1.12.1": {
        titles: {
            "Kima Hub 1.12.1 — Release Notes Update": "Kima Hub 1.12.1 — Release notes bijgewerkt",
        },
        summaries: {
            "The in-app release history now includes Project Turbo + UI 2.0 and the latest fork improvements.":
                "De releasegeschiedenis in de app bevat nu Project Turbo + UI 2.0 en de nieuwste verbeteringen van de fork.",
        },
        items: {
            "fork.1121.release-history": {
                title: "Releasegeschiedenis bijgewerkt",
                summary: "Het venster Wat is er nieuw bevat nu de ontbrekende release notes van 1.12.0.",
                body: "De Docker-release van 1.12.0 bevatte nog de oorspronkelijke releasecatalogus van 1.11. Daarom zag je in de app verouderde release notes. Met deze patch is de geschiedenis aangevuld met de verbeteringen van OxygenGS 1.12.0. Je muziek, instellingen en rechten blijven ongewijzigd.\n\nKlik op het versienummer naast het logo om de nieuwste release notes opnieuw te lezen.",
            },
        },
    },
    "1.12.0": {
        titles: {
            "Kima Hub 1.12.0 — Project Turbo + UI 2.0": "Kima Hub 1.12.0 — Project Turbo + UI 2.0",
        },
        summaries: {
            "Faster artist and album browsing, less waiting, and smoother controls on desktop and mobile.":
                "Sneller door artiesten en albums bladeren, minder wachttijd en soepelere bediening op desktop en mobiel.",
        },
        items: {
            "fork.1120.turbo": {
                title: "Project Turbo: sneller door je muziek bladeren",
                summary: "Eerder geladen artiest- en albumgegevens opnieuw gebruiken in plaats van opnieuw opvragen.",
                body: "Artiestpagina's laden onafhankelijke gegevens gelijktijdig en gebruiken eerder opgehaalde informatie opnieuw. Bij het openen en afspelen van albums worden gegevens uit de cache gedeeld. Alles afspelen en Shuffle gebruiken beschikbare albumnummers zonder de volledige discografie opnieuw op te halen.\n\nBibliotheekpagina's laden gericht vooraf en albumhoezen buiten beeld worden pas opgehaald als ze nodig zijn. We claimen geen ongemeten snelheidswinst.",
                links: { "/collection": "Open je bibliotheek" },
            },
            "fork.1120.ui": {
                title: "UI 2.0: een soepelere interface",
                summary: "Stabiele laadweergaven, vernieuwde artiest- en albumpagina's en betere mobiele bediening.",
                body: "Laadspinners in de bibliotheek zijn vervangen door skeletweergaven die de lay-out stabiel houden. Artiest- en albumkoppen passen zich beter aan kleine schermen aan. Nummerregels, speleracties, afbeeldingen, toetsenbordfocus en aanraakvlakken zijn verder verfijnd.",
                links: { "/collection": "Open je bibliotheek" },
            },
            "fork.1120.clients": {
                title: "Je bestaande muziekapps blijven werken",
                summary: "Bestaande ondersteuning voor Symfonium en Feishin zonder verouderde aanmelding blijft behouden.",
                body: "De OxygenGS-fork behoudt de verbeteringen uit 1.11.9 en 1.11.10: nieuw gemaakte Native Apps-API-sleutels werken met Symfonium en Feishin zonder Legacy Authentication. Symfonium synchroniseert zonder Compatibility Mode.\n\nGebruik je nog een sleutel van vóór 1.11.9? Maak dan een nieuwe in Instellingen → Native Apps. Dit is geen nieuw toegevoegde integratie.",
                links: { "/settings#subsonic": "Open Native Apps-instellingen" },
            },
            "fork.1120.security": {
                title: "Verbeteringen voor betrouwbaarheid en beveiliging",
                summary: "Bijgewerkte CLAP-worker en uitgebreidere controles voor native Docker-releases.",
                body: "De CLAP Python-worker gebruikt bijgewerkte BullMQ- en msgpack-afhankelijkheden, met een integratietest voor verwerking van Redis-taken. Native AMD64- en ARM64-builds worden vóór publicatie gecontroleerd op kwetsbaarheden en geheimen. Bestaande beveiligingsmeldingen over afhankelijkheden blijven gedocumenteerd; geslaagde controles betekenen niet dat elk risico is uitgesloten.",
            },
        },
    },
    "1.11.0": {
        titles: {
            "One thing left from 1.11": "Nog één punt uit 1.11",
        },
        summaries: {
            "Songs match on sound, feel and genre, there's a new vibe map, the enrichment engine is rebuilt, and Last.fm is gone.":
                "Nummers worden nu gematcht op geluid, sfeer en genre. Er is een nieuwe sfeermap, de analyse-engine is vernieuwd en Last.fm is verwijderd.",
            "Your old mood mix is still waiting for an answer.":
                "Je oude sfeermix wacht nog op een keuze.",
        },
        // Kevin's personal message is translated faithfully; it is not a
        // system-generated consent request, and the author attribution remains.
        noteBody: [
            "Hé allemaal.",
            "Ik weet dat updates lang op zich hebben laten wachten. Ben je blijven hangen? Bedankt. Installeer je Kima voor het eerst, dan heb je een mooi moment gekozen.",
            "Sinds de lancering van Kima is er gek genoeg veel ellende geweest. Kort na elkaar zijn dierbaren in de familie overleden, waren er noodgevallen met dieren waardoor we 's nachts bij de dierenarts zaten, en natuurlijk is er de ellende van de Amerikaanse bedrijfscultuur. Ik heb ook ADHD: ik kan me zo sterk op iets vastbijten dat ik daarna besef dat ik mijn grote jongen heb verwaarloosd. Daar maak ik nu een einde aan. Mijn aandacht gaat naar Kima: de mobiele app en vooral de sfeer-engine.",
            "Ondanks alles heb ik aan Kima v2 gewerkt. Deze vernieuwde analyse-engine is fase 1. Voor deze update moeten de oude analysegegevens volledig worden gewist en opnieuw opgebouwd. Alleen gegevens van de engine worden gewist; je muziek, afspeellijsten, afspeelbeurten en likes blijven precies zoals ze zijn. Ik denk dat je blij zult zijn met het resultaat.",
            "Het plan is Kima modulair te maken, met een modulewinkel. De basisapp blijft draaien om muziek en sfeer. Al het andere — luisterboeken, podcasts en toekomstige uitbreidingen — komt uit die winkel. Zo bepaal je zelf wat jouw Kima bevat. Mensen hebben gevraagd of ze luisterboeken kunnen weglaten; dat wordt mogelijk. En ik wil ruimte bieden om zelf modules te publiceren die anderen kunnen installeren.",
            "Ben je gebleven, roep je soms gefrustreerd tegen de app (dat doe ik ook) maar houd je toch vol: ik hou van jullie. Nogmaals bedankt. Ik hoop dat deze update jullie een goed gevoel geeft. Dat kunnen we in deze wereld gebruiken.",
        ].join("\n\n"),
        items: {
            "engine.wipe": {
                title: "Analysegegevens wissen en opnieuw opbouwen",
                summary: "De engine is vernieuwd en moet één keer opnieuw draaien. Alleen de eigen analysegegevens worden gewist.",
                body: [
                    "Alles wat Kima over je muziek heeft berekend, komt uit de oude engine. Met deze actie worden de resultaten daarvan gewist: audioanalyse, sfeergegevens, de sfeermap, artiestenbiografieën en vergelijkbare artiesten. Daarna analyseert de nieuwe engine je volledige bibliotheek opnieuw.",
                    "Je muziekbestanden, afspeellijsten, afspeelbeurten, likes en handmatige bewerkingen blijven behouden. De nieuwe analyse draait op de achtergrond en kan bij een grote bibliotheek enkele uren duren. Daarna verschijnt de sfeermap weer.",
                ].join("\n\n"),
                cta: "Wissen en opnieuw analyseren",
                confirmTitle: "Analysegegevens wissen en opnieuw opbouwen?",
                confirmMessage: "Dit wist wat Kima over je muziek heeft berekend: de identiteit van opnamen, audioanalyse, sfeergegevens, de sfeermap, artiestenbiografieën en vergelijkbare artiesten. Vervolgens berekent de nieuwe engine alles opnieuw. Je muziekbestanden, afspeellijsten, afspeelbeurten, likes en bewerkingen blijven behouden. Bij een grote bibliotheek kan dit enkele uren duren. De sfeermap komt terug zodra de verwerking klaar is.",
                confirmLabel: "Analysegegevens wissen en opnieuw opbouwen",
                ifClosed: "Als je nu sluit, wordt niets gewist. Je kunt deze actie ook vinden bij Instellingen, onder Bibliotheekverrijking.",
                links: { "/settings#cache": "Voortgang bekijken in Instellingen" },
            },
            "vibe.engine": {
                title: "De nieuwe sfeer-engine",
                summary: "Nummers worden nu gematcht op hun geluid, sfeer en de genres van hun artiest.",
                body: [
                    "Voorheen matchte Kima nummers alleen op geluid. Nu weegt iedere match drie zaken mee: hoe het nummer klinkt, hoe het aanvoelt (rustig of intens, licht of donker, vergeleken met de rest van je bibliotheek) en de genres van de artiest. Die genres tellen alleen mee bij het vergelijken van verschillende artiesten.",
                    "Vergelijkbare nummers, Song Path, Blend en aanbevelingen gebruiken dit allemaal. Een lijst bevat maximaal twee nummers van hetzelfde album en vier van dezelfde artiest. Zoeken met woorden blijft alleen het geluid vergelijken, omdat een zin geen sfeer of genre heeft.",
                    "Elke weging is vóór invoering getoetst aan hoe mensen muziek beoordelen.",
                ].join("\n\n"),
                links: { "/vibe": "Open de sfeermap" },
            },
            "vibe.map": {
                title: "De nieuwe sfeermap",
                summary: "Je bibliotheek in kaart gebracht door de sfeer-engine. De kaart is van jou en verschuift niet telkens.",
                body: [
                    "Elk nummer krijgt een plaats op de kaart op basis van de sfeer-engine. Nummers die bij elkaar passen, staan dicht bij elkaar. Achter de kaart zie je een heel zachte gloed en enkele verre sterren voor diepte.",
                    "Je kaart wordt één keer ingedeeld nadat de bibliotheek is geanalyseerd. Nieuwe nummers krijgen een plaats tussen de bestaande nummers en behouden die. Als je de analysegegevens wist en opnieuw opbouwt, wordt ook de hele kaart opnieuw ingedeeld.",
                ].join("\n\n"),
                links: { "/vibe": "Open de sfeermap" },
            },
            "engine.rebuilt": {
                title: "Vernieuwde analyse-engine",
                summary: "Betere identificatie, geen verzonnen meetwaarden en een lichtere analyser.",
                body: [
                    "Kima identificeert nummers eerst aan de hand van tags en bestandsnamen en vergelijkt die met de muziek die je daadwerkelijk bezit. Audiofingerprinting wordt alleen gebruikt als die informatie onvoldoende is.",
                    "De analysers rapporteren uitsluitend wat echt is gemeten. Wat niet kan worden vastgesteld, blijft leeg in plaats van dat er een waarde wordt gegokt.",
                    "Alles draait nu op ONNX Runtime: zowel de geluidsvectoren als de audioanalyse. PyTorch wordt nergens meer gebruikt. Dat maakt de engine lichter. Met een instelling kun je zware taken naar een NVIDIA-videokaart verplaatsen als Kima die herkent. De volledige engine bouwt en draait rechtstreeks op x86 en ARM. Ook Macs met Apple Silicon krijgen dus de volledige analyse, niet een uitgeklede versie.",
                ].join("\n\n"),
            },
            "moods.fixed": {
                title: "Sferen gecorrigeerd",
                summary: "Sommige sferen werden omgekeerd herkend. Dat is opgelost. Er zijn nu vijf sferen.",
                body: [
                    "Rustige nummers konden bij Intens terechtkomen en verdrietige nummers bij Opgewekt. Dat is gecorrigeerd.",
                    "Er zijn nu vijf sferen: Opgewekt, Melancholisch, Rustig, Intens en Energiek. Akoestisch en elektronisch zijn geen afzonderlijke sferen meer. Ze maten deels hetzelfde en verdrongen daardoor andere eigenschappen. Energie stapelt zich ook niet meer bovenaan op: voorheen kreeg ongeveer een derde van een bibliotheek de hoogste energiewaarde.",
                ].join("\n\n"),
            },
            "moods.mixes": {
                title: "Je sfeermix",
                summary: "Je mix is gemaakt met de oude sferen. Maak hem opnieuw, behoud hem of sla hem op als afspeellijst.",
                body: [
                    "Je opgeslagen sfeermix is samengesteld met de oude, onjuiste sferen. Met Opnieuw maken wis je die mix, zodat je op de startpagina met de Sfeermixer een nieuwe kunt maken. Met Behouden blijft de bestaande mix ongewijzigd.",
                    "Wil je de nummers hoe dan ook bewaren? Sla de mix dan eerst op als afspeellijst.",
                ].join("\n\n"),
                cta: "Opnieuw maken",
                ifClosed: "Als je nu sluit, blijft je sfeermix ongewijzigd.",
            },
            "moods.mixes.retired": {
                title: "Je oude sfeermix",
                summary: "De bijbehorende sfeer bestaat niet meer. Sla de mix op als afspeellijst of verwijder hem.",
                body: [
                    "Je opgeslagen sfeermix is gemaakt met een sfeer die niet meer bestaat. Daarom kan Kima hem niet meer tonen. Alle nummers staan nog in je bibliotheek.",
                    "Sla hem op als afspeellijst om de nummers bij elkaar te houden, of verwijder de mix. Er wordt niets verwijderd totdat je zelf een keuze maakt.",
                ].join("\n\n"),
                cta: "Opslaan als afspeellijst",
                ifClosed: "Als je nu sluit, wordt niets verwijderd. De volgende keer wordt deze vraag opnieuw gesteld.",
            },
            "stats.page": {
                title: "Statistieken",
                summary: "Bekijk wat je echt beluistert. Ook de speler toont nu het aantal afspeelbeurten.",
                body: [
                    "De pagina Statistieken toont welke nummers je het vaakst opnieuw beluistert, welke artiesten het grootste deel van je luistergedrag bepalen en welk deel van je bibliotheek je nog nooit hebt afgespeeld. Je kunt kiezen voor de afgelopen 30 dagen, 12 maanden of de volledige periode.",
                    "De volledige speler laat zien hoe vaak je het huidige nummer hebt afgespeeld.",
                ].join("\n\n"),
                links: { "/stats": "Open Statistieken" },
            },
            "lastfm.gone": {
                title: "Geen accounts, geen sleutels",
                summary: "Last.fm is verdwenen. Aanmelden of configureren is niet nodig.",
                body: [
                    "Vergelijkbare artiesten komen van ListenBrainz, met Deezer als reservebron. Namen komen van MusicBrainz, artiestenbiografieën van Wikidata en albumhoezen van Deezer en Cover Art Archive. Hiervoor heb je geen account of API-sleutel nodig.",
                    "ListenBrainz wordt aanbevolen voor populariteitsgegevens, maar is niet verplicht. Als je daar een account maakt en scrobbling inschakelt, schakelt Kima voor populariteit automatisch over naar jouw ListenBrainz-gegevens. Tot die tijd vult Deezer die aan.",
                ].join("\n\n"),
            },
            "gpu.accelerate": {
                title: "Een NVIDIA-videokaart gebruiken",
                summary: "Optioneel: voer de zwaarste taak uit op je videokaart. Dit staat uit totdat je het zelf inschakelt.",
                body: [
                    "Het berekenen van sfeergegevens is de zwaarste taak van Kima. Als je server Linux draait en Kima een NVIDIA-videokaart herkent, kan die kaart dit werk overnemen. Met een hoog ingestelde werker-schuifregelaar gaat dit ongeveer twee tot drie keer zo snel. Je processor blijft dan vrij voor andere taken.",
                    "Je kunt deze optie ook tijdens een lopende analyse inschakelen. De instelling is op elk moment te wijzigen bij Instellingen, onder Bibliotheekverrijking.",
                ].join("\n\n"),
                discloses: "Kima downloadt twaalf vastgepinde pakketten (ongeveer 2 GB) van PyPI, controleert elk bestand aan de hand van een vaste vingerafdruk en installeert ze in je gegevensmap, waar ze ongeveer 3,4 GB ruimte innemen. Er worden geen gegevens uit jouw muziekbibliotheek van de server verstuurd.",
            },
        },
    },
    "1.10.1": {
        titles: { "What counts as a play": "Wat telt als afspeelbeurt" },
        summaries: {
            "Play counts now track what you've listened to, not what started loading. There's a one-off cleanup for the counts you've already got.":
                "Afspeelbeurten tellen voortaan wat je hebt beluisterd, niet wat alleen begon te laden. Je kunt eerdere tellingen eenmalig opschonen.",
        },
        items: {
            "plays.rule": {
                title: "Een afspeelbeurt betekent dat je hebt geluisterd",
                summary: "Een nummer telt mee zodra je de helft of vier minuten hebt gehoord.",
                body: "Vroeger telde Kima een afspeelbeurt zodra een nummer begon te laden. Daardoor telde snel door een album bladeren elk nummer mee. Nu telt een nummer pas als je de helft of vier minuten hebt beluisterd, afhankelijk van wat het eerst wordt bereikt. Last.fm en ListenBrainz gebruiken dezelfde regel. Nummers van dertig seconden of korter tellen nooit mee.",
            },
            "plays.repair": {
                title: "Oude afspeelbeurten opschonen",
                summary: "Zoek overgeslagen nummers die onterecht meetelden en verwijder die tellingen.",
                body: [
                    "Oude afspeeltellingen bevatten mogelijk nog zulke overgeslagen nummers. Een hulpmiddel op de pagina Statistieken zoekt naar afspeelbeurten die enkele seconden later werden gevolgd door een andere afspeelbeurt. Je kunt ieder geval bekijken en ervoor kiezen de telling te verwijderen of te behouden.",
                    "Het hulpmiddel verwijdert alleen wat aantoonbaar is overgeslagen. Je muziekbestanden worden nooit aangeraakt.",
                ].join("\n\n"),
                links: { "/stats#false-starts": "Open de opschoonfunctie" },
            },
        },
    },
};

/**
 * Consent notices and destructive confirmations must never display an obsolete
 * translation if upstream changes what is sent or deleted. These expected
 * English originals are pinned to the released 1.11 catalog; a mismatch
 * intentionally falls back to the new original English warning until its translation is updated and checked.
 */
/**
 * German, French and Spanish copy, from v1.36.0 on. Older releases keep the
 * server's English for these languages.
 */
const german: Record<string, VersionCopy> = {
    // release-candidate:1.48.14
    "1.48.14": {
        "titles": {
            "Kima Hub 1.48.14 \u2014 security fixes, downloads that finish and a faster scan": "Kima Hub 1.48.14 \u2014 Sicherheitskorrekturen, Downloads, die fertig werden, und ein schnellerer Scan"
        },
        "summaries": {
            "Two ways to take over an administrator's session are closed, Soulseek downloads are no longer failed while they run, and a library scan is faster.": "Zwei Wege, die Sitzung eines Administrators zu \u00fcbernehmen, sind geschlossen, Soulseek-Downloads werden nicht mehr als fehlgeschlagen gemeldet, w\u00e4hrend sie laufen, und ein Bibliotheksscan ist schneller."
        },
        "items": {
            "fork.14814.audit": {
                "title": "Sicherheitskorrekturen, stabilere Downloads und ein schnellerer Scan",
                "summary": "Zwei Wege, die Sitzung eines Administrators zu \u00fcbernehmen, sind geschlossen, Soulseek-Downloads werden nicht mehr als fehlgeschlagen gemeldet, w\u00e4hrend sie laufen, und ein Bibliotheksscan ist schneller.",
                "body": "Ein Podcast-Feed oder eine Cover-Adresse konnte so gebaut werden, dass eigener Code im Browser der Person lief, die einen Link darauf \u00f6ffnete, mit den Rechten dieser Person. Beides ist geschlossen: Kima entscheidet jetzt selbst, als welche Art von Datei es etwas sendet, und Texte von Podcasts und K\u00fcnstlern k\u00f6nnen keine Formulare mehr zeigen oder die Seite umgestalten. Adressen aus einem Feed k\u00f6nnen nicht mehr benutzt werden, um Dienste in deinem eigenen Netzwerk zu erreichen, und eine Flut erfundener Benutzernamen bei der Anmeldung kann den Server nicht mehr blockieren.\n\nEin Soulseek-Album oder ein Album, das noch auf seinen Platz wartete, wurde nach zehn Minuten als fehlgeschlagen gemeldet, obwohl es noch in der Warteschlange stand oder lud. Das passiert nicht mehr. Eine gro\u00dfe Datei von einem langsamen Nutzer kann jetzt fertig werden, ein \u00fcber Releases geladenes Album erscheint von selbst in der Bibliothek, und ein durch einen Neustart abgebrochener Download bleibt nicht mehr f\u00fcr immer als aktiv in der Liste.\n\nEin Playlist-Import ist nicht mehr zu fr\u00fch fertig, wenn sein erstes Album fehlschl\u00e4gt, und ein abgebrochener Import kommt nicht als fehlgeschlagen zur\u00fcck.\n\nIn der Web-App leert 'Warteschlange leeren' sie jetzt wirklich, Abspielen auf einer pausierten Playlist macht dort weiter, wo sie war, und der Cast-Bildschirm friert nach einer verlorenen Anfrage nicht mehr ein.\n\nEin Scan einer gro\u00dfen Bibliothek auf einer Netzwerkfreigabe ist schneller, und beim Stoppen des Containers bekommt die Datenbank Zeit, sauber zu schlie\u00dfen."
            }
        }
    },
    // release-candidate:1.48.13
    "1.48.13": {
        "titles": {
            "Kima Hub 1.48.13 \u2014 a steadier player, whole-artist downloads and a clean analyzer stop": "Kima Hub 1.48.13 \u2014 ein stabilerer Player, vollst\u00e4ndige K\u00fcnstler-Downloads und ein sauber stoppender Analyzer"
        },
        "summaries": {
            "A failed stream keeps your place, progress bars move while you listen, and downloading a whole artist misses nothing.": "Ein fehlgeschlagener Stream beh\u00e4lt deine Stelle, Fortschrittsbalken laufen beim H\u00f6ren mit, und der Download eines ganzen K\u00fcnstlers l\u00e4sst nichts aus."
        },
        "items": {
            "fork.14813.upstream1132": {
                "title": "Ein fehlgeschlagener Stream beh\u00e4lt deine Stelle, und weitere Korrekturen",
                "summary": "Ein H\u00f6rbuch oder Podcast macht dort weiter, wo es war, Fortschrittsbalken laufen beim H\u00f6ren mit, und ein K\u00fcnstler-Download ist vollst\u00e4ndig.",
                "body": "Ein H\u00f6rbuch oder Podcast mit einem Streamfehler konnte wieder von vorn beginnen. Jetzt wird es an der Stelle erneut versucht, an der du warst, und ein fehlgeschlagener Stream speichert nicht mehr Position null \u00fcber deine Stelle. Ein langsames Neuladen l\u00f6st au\u00dferdem keinen unn\u00f6tigen Wiederherstellungsversuch mehr aus, kurz bevor die Wiedergabe beginnt.\n\nDie Fortschrittsbalken auf der H\u00f6rbuchseite, in der Reihe Weiterh\u00f6ren auf der Startseite und auf einer Serienseite laufen jetzt beim H\u00f6ren mit.\n\nDer Download eines ganzen K\u00fcnstlers stellt jedes Album und jede EP in die Warteschlange, auch \u00fcber die ersten 100 hinaus, und l\u00e4sst Live-, Compilation-, Soundtrack- und Remix-Ver\u00f6ffentlichungen aus. Die Downloads starten zu viert gleichzeitig.\n\nPodcast-Episoden ohne ID, Link oder Titel werden nicht mehr zu einer Episode zusammengelegt.\n\nKima zu stoppen oder neu zu starten bricht die Audioanalyse nicht mehr hart ab: laufende Titel bekommen ein paar Sekunden zum Abschlie\u00dfen, der Rest geht direkt zur\u00fcck in die Warteschlange.\n\nDas Backend erh\u00e4lt das Sicherheitsupdate axios 1.23.0."
            }
        }
    },
    // release-candidate:1.48.12
    "1.48.12": {
        "titles": {
            "Kima Hub 1.48.12 \u2014 the server keeps watch over a speaker that is casting": "Kima Hub 1.48.12 \u2014 der Server beh\u00e4lt einen castenden Lautsprecher im Blick"
        },
        "summaries": {
            "A cast goes on with the next song when the speaker gives up on a song or falls silent without saying so.": "Ein Cast macht mit dem n\u00e4chsten Titel weiter, wenn der Lautsprecher einen Titel aufgibt oder verstummt, ohne es zu melden."
        },
        "items": {
            "fork.14812.castwatch": {
                "title": "Casten l\u00e4uft weiter, wenn der Lautsprecher von selbst stoppt",
                "summary": "Kima pr\u00fcft den Lautsprecher alle zehn Sekunden und greift ein, wenn er stillsteht.",
                "body": "Beim Casten konnte ein Lautsprecher bei einem Titel stoppen und nicht zum n\u00e4chsten weitergehen, bis du dein Telefon in die Hand nahmst. Der Server von Kima reagierte nur auf das, was der Lautsprecher von sich aus meldete, und ein Lautsprecher meldet nicht immer, dass er gestoppt hat.\n\nAb dieser Version fragt der Server den Lautsprecher alle zehn Sekunden, was er tut. Steht der Lautsprecher still, obwohl noch Titel \u00fcbrig sind, bekommt er den n\u00e4chsten Titel. Gibt der Lautsprecher einen Titel auf, geht die Playlist mit dem n\u00e4chsten weiter; ein Titel, der mittendrin abbrach, startet ab dieser Sekunde erneut. Nach drei Titeln in Folge, die sich nicht abspielen lassen, stoppt das Casten.\n\nIm Server-Log steht jetzt, warum ein Lautsprecher gestoppt hat."
            }
        }
    },
    // release-candidate:1.48.11
    "1.48.11": {
        "titles": {
            "Kima Hub 1.48.11 \u2014 casting plays on when the connection to the speaker drops": "Kima Hub 1.48.11 \u2014 Casten spielt weiter, wenn die Verbindung zum Lautsprecher abbricht"
        },
        "summaries": {
            "A playlist that is cast to a speaker no longer stops after a while when the connection between Kima and the speaker drops for a moment.": "Eine Playlist, die an einen Lautsprecher gecastet wird, stoppt nicht mehr nach einer Weile, wenn die Verbindung zwischen Kima und dem Lautsprecher kurz abbricht."
        },
        "items": {
            "fork.14811.castreconnect": {
                "title": "Casten stoppt nicht mehr nach einer Weile",
                "summary": "Kima verbindet sich erneut mit dem Lautsprecher, wenn die Verbindung abbricht, und die Playlist spielt weiter.",
                "body": "Der Server von Kima spielt selbst auf dem Lautsprecher ab und gibt ihm die Playlist jeweils einige Titel auf einmal. Brach die Verbindung zwischen Server und Lautsprecher kurz ab, gab der Server auf. Der Lautsprecher spielte die Titel, die er noch hatte, und verstummte dann, bis du dein Telefon in die Hand nahmst und neu gestartet hast.\n\nAb dieser Version verbindet sich der Server erneut mit dem Lautsprecher und macht mit dem weiter, was gerade l\u00e4uft. Hat der Lautsprecher bereits alle seine Titel gespielt, bekommt er die Playlist ab dem n\u00e4chsten Titel.\n\nEin Lautsprecher, den du w\u00e4hrend des Castens ausschaltest, wird noch bis zu zwei Minuten als castend angezeigt."
            }
        }
    },
    // release-candidate:1.48.10
    "1.48.10": {
        "titles": {
            "Kima Hub 1.48.10 \u2014 an older image no longer runs on a newer database": "Kima Hub 1.48.10 \u2014 ein \u00e4lteres Image l\u00e4uft nicht mehr auf einer neueren Datenbank"
        },
        "summaries": {
            "An image now refuses to start on a database that a newer version has already updated, and the image tag latest follows the newest stable version.": "Ein Image verweigert jetzt den Start auf einer Datenbank, die eine neuere Version bereits aktualisiert hat, und das Image-Tag latest folgt der neuesten stabilen Version."
        },
        "items": {
            "fork.14810.newerdb": {
                "title": "Schutz vor dem Zur\u00fcckgehen auf eine \u00e4ltere Version",
                "summary": "Ein \u00e4lteres Image stoppt beim Start, statt auf einer neueren Datenbank zu laufen.",
                "body": "Wenn eine neuere Version von Kima die Datenbank aktualisiert hat, kann eine \u00e4ltere Version nicht damit arbeiten. Bisher startete ein solches \u00e4lteres Image trotzdem. Es sah dann wie eine leere Installation aus, und die verkn\u00fcpften Apps verwarfen ihre Verkn\u00fcpfung.\n\nAb dieser Version pr\u00fcft das Image das zuerst. Ist die Datenbank neuer als das Image, stoppt es, meldet das im Container-Log und \u00e4ndert nichts. Setze das Image-Tag zur\u00fcck auf die Version, die du verwendet hast, oder auf eine neuere, und Kima startet wie zuvor."
            },
            "fork.14810.latest": {
                "title": "Das Tag latest folgt der neuesten Version",
                "summary": "ghcr.io/oxygengs/kima-hub:latest zeigt jetzt auf die neueste stabile Version.",
                "body": "Das Image-Tag latest war auf Version 1.10.0 stehen geblieben. Ab dieser Version wandert es mit jeder stabilen Ver\u00f6ffentlichung mit, sodass ein Pull zum Aktualisieren gen\u00fcgt.\n\nEin nummeriertes Tag wie v1.48.10 h\u00e4lt eine Installation weiterhin auf der gew\u00e4hlten Version. Erstelle vor dem Aktualisieren eine Sicherung des Daten-Volumes."
            }
        }
    },
    // release-candidate:1.48.9
    "1.48.9": {
        "titles": {
            "Kima Hub 1.48.9 \u2014 Debian security update in the image": "Kima Hub 1.48.9 \u2014 Debian-Sicherheitsupdate im Image"
        },
        "summaries": {
            "The image now carries a Debian security update for the packages that manage system accounts. Nothing changes in how Kima works.": "Das Image enth\u00e4lt jetzt ein Debian-Sicherheitsupdate f\u00fcr die Pakete, die Systemkonten verwalten. An der Funktionsweise von Kima \u00e4ndert sich nichts."
        },
        "items": {
            "fork.1489.debian": {
                "title": "Debian-Sicherheitsupdate",
                "summary": "Das Image hat die neueste Debian-Korrektur f\u00fcr die Kontowerkzeuge des Systems.",
                "body": "Debian hat eine Korrektur f\u00fcr einen Fehler in den Paketen ver\u00f6ffentlicht, die die Konten des Systems selbst verwalten (passwd und login.defs, CVE-2026-150246). Das Image der Version 1.48.8 wurde vor dieser Korrektur gebaut. Diese Version enth\u00e4lt sie.\n\nKima selbst ist gleich wie in 1.48.8. Aktualisiere wie gewohnt; deine Bibliothek und deine Einstellungen bleiben, wie sie sind."
            }
        }
    },
    // release-candidate:1.48.8
    "1.48.8": {
        "titles": {
            "Kima Hub 1.48.8 \u2014 Shuffle and repeat on a speaker, and your AcoustID key": "Kima Hub 1.48.8 \u2014 Zufall und Wiederholen auf einem Lautsprecher, und dein AcoustID-Schl\u00fcssel"
        },
        "summaries": {
            "While you cast, shuffle, repeat and changes to the queue now reach the speaker. Settings has a new field for your own AcoustID key, which AcoustID asks for from 1 January 2027.": "Beim Casten kommen Zufallswiedergabe, Wiederholen und \u00c4nderungen an der Warteschlange jetzt beim Lautsprecher an. In den Einstellungen gibt es ein neues Feld f\u00fcr deinen eigenen AcoustID-Schl\u00fcssel, den AcoustID ab dem 1. Januar 2027 verlangt."
        },
        "items": {
            "fork.1488.cast": {
                "title": "Zufall, Wiederholen und die Warteschlange auf einem Lautsprecher",
                "summary": "Was du beim Casten im Player \u00e4nderst, kommt jetzt beim Lautsprecher an.",
                "body": "Beim Casten spielte der Lautsprecher nur die Liste, die er beim Start bekam. Jetzt folgt er dem Player in deinem Browser: Schalte die Zufallswiedergabe ein oder aus, w\u00e4hle Wiederholen oder f\u00fcge einen Titel zur Warteschlange hinzu, und der Lautsprecher macht dasselbe. Der laufende Titel spielt weiter.\n\nDie Android-App bekommt das in einer sp\u00e4teren Version der App."
            },
            "fork.1488.acoustid": {
                "title": "Dein eigener AcoustID-Schl\u00fcssel",
                "summary": "AcoustID verlangt ab dem 1. Januar 2027 deinen eigenen Schl\u00fcssel. Du kannst ihn schon jetzt eintragen.",
                "body": "Kima erkennt Titel mit AcoustID an ihrem Klang. Ab dem 1. Januar 2027 antwortet AcoustID nur noch, wenn dein eigener Benutzerschl\u00fcssel mitgesendet wird. Der Schl\u00fcssel ist kostenlos: Melde dich bei acoustid.org an und kopiere ihn von deiner Kontoseite.\n\nEin Administrator tr\u00e4gt ihn unter Einstellungen, Artwork, im Feld AcoustID-Benutzerschl\u00fcssel ein. Ohne Schl\u00fcssel endet das Erkennen von Titeln am Klang an diesem Datum; alles andere funktioniert weiter."
            }
        }
    },
    // release-candidate:1.48.7
    "1.48.7": {
        "titles": {
            "Kima Hub 1.48.7 \u2014 Previous works on a speaker": "Kima Hub 1.48.7 \u2014 Zur\u00fcck funktioniert auf einem Lautsprecher"
        },
        "summaries": {
            "While you cast, Previous goes to the song before the one you started with, and picking two lists quickly no longer restarts the speaker with the wrong one.": "Beim Casten springt Zur\u00fcck zum Titel vor dem, mit dem du begonnen hast, und zwei schnell nacheinander gew\u00e4hlte Listen starten den Lautsprecher nicht mehr mit der falschen neu."
        },
        "items": {
            "fork.1487.cast": {
                "title": "Zur\u00fcck funktioniert auf einem Lautsprecher",
                "summary": "Zur\u00fcck erreicht den Titel vor dem, mit dem das Casten begann.",
                "body": "Wenn du mitten in einer Liste mit dem Casten begonnen hast, startete Zur\u00fcck nur denselben Titel neu. Zur\u00fcck springt jetzt zum Titel davor, und die Liste l\u00e4uft von dort weiter.\n\nWenn du beim Casten schnell nacheinander zwei Listen gew\u00e4hlt hast, stoppte der Lautsprecher und begann neu mit der ersten der beiden. Er spielt jetzt weiter und \u00fcbernimmt die Liste, die du zuletzt gew\u00e4hlt hast."
            }
        }
    },
    // release-candidate:1.48.6
    "1.48.6": {
        "titles": {
            "Kima Hub 1.48.6 \u2014 An imported playlist is there at once": "Kima Hub 1.48.6 \u2014 Eine importierte Playlist ist sofort da"
        },
        "summaries": {
            "A playlist you import by link appears as soon as the import starts, with the songs you already have, and fills up while the missing songs download.": "Eine per Link importierte Playlist erscheint, sobald der Import startet, mit den Titeln, die du schon hast, und f\u00fcllt sich, w\u00e4hrend die fehlenden Titel heruntergeladen werden."
        },
        "items": {
            "fork.1486.import": {
                "title": "Eine importierte Playlist ist sofort da",
                "summary": "Die Playlist erscheint beim Start des Imports und f\u00fcllt sich, w\u00e4hrend die Downloads laufen.",
                "body": "Eine importierte Playlist erschien erst, nachdem der letzte fehlende Titel heruntergeladen war. Bei einer langen Liste konnte das lange dauern.\n\nDie Playlist erscheint jetzt, sobald der Import startet. Die Titel, die du schon hast, sind sofort darin. Titel, die noch kommen m\u00fcssen, stehen als wartend an ihrem eigenen Platz in der Liste und nehmen diesen Platz ein, sobald ihr Download da ist.\n\nDu bekommst eine Benachrichtigung, wenn der Import fertig ist. Wenn du einen Import abbrichst, bleibt die Playlist bestehen, sofern sie schon Titel enth\u00e4lt."
            }
        }
    },
    // release-candidate:1.48.5
    "1.48.5": {
        "titles": {
            "Kima Hub 1.48.5 \u2014 Casting: the right volume, and another playlist plays on": "Kima Hub 1.48.5 \u2014 Streamen: die richtige Lautst\u00e4rke, und eine andere Playlist spielt weiter"
        },
        "summaries": {
            "While casting, the volume slider shows the speaker's real volume instead of full, and picking another playlist plays on the same speaker instead of ending the cast.": "Beim Streamen zeigt der Lautst\u00e4rkeregler die tats\u00e4chliche Lautst\u00e4rke des Lautsprechers statt voll aufgedreht, und eine andere Playlist spielt auf demselben Lautsprecher weiter, statt das Streamen zu beenden."
        },
        "items": {
            "fork.1485.fixes": {
                "title": "Streamen: die richtige Lautst\u00e4rke, und eine andere Playlist spielt weiter",
                "summary": "Der Lautst\u00e4rkeregler zeigt, was der Lautsprecher wirklich tut, und eine andere Playlist beendet das Streamen nicht mehr.",
                "body": "Beim Streamen stand der Lautst\u00e4rkeregler immer auf voll, egal wie laut der Lautsprecher war. Der Regler zeigt jetzt die tats\u00e4chliche Lautst\u00e4rke des Lautsprechers, in der Web-App und in der Android-App.\n\nWer beim Streamen eine andere Playlist oder ein anderes Album w\u00e4hlte, musste danach den Lautsprecher neu ausw\u00e4hlen: Das Streamen wurde beendet. Der Lautsprecher bekommt die neuen Titel jetzt, w\u00e4hrend er weiterspielt.\n\nDazu geh\u00f6rt die Android-App 0.7.2-beta.1: Beim Streamen regeln die Lautst\u00e4rketasten des Telefons die Lautst\u00e4rke des Lautsprechers, und die Benachrichtigung und der Sperrbildschirm zeigen, was der Lautsprecher spielt."
            }
        }
    },
    // release-candidate:1.48.4
    "1.48.4": {
        "titles": {
            "Kima Hub 1.48.4 \u2014 Large files, podcast feeds and safer defaults": "Kima Hub 1.48.4 \u2014 Gro\u00dfe Dateien, Podcast-Feeds und sicherere Voreinstellungen"
        },
        "summaries": {
            "Songs over 2 GiB now appear in your library, a podcast feed with a wrong figure no longer loses new episodes, and a server fault no longer counts as a wrong password.": "Titel \u00fcber 2 GiB erscheinen jetzt in deiner Bibliothek, ein Podcast-Feed mit einer falschen Angabe verliert keine neuen Folgen mehr, und ein Serverfehler z\u00e4hlt nicht mehr als falsches Passwort."
        },
        "items": {
            "fork.1484.fixes": {
                "title": "Gro\u00dfe Dateien, Podcast-Feeds und sicherere Voreinstellungen",
                "summary": "Sehr gro\u00dfe Titel werden aufgenommen, Podcast-Feeds mit einer falschen Angabe liefern weiterhin neue Folgen, und Anmeldung und Voreinstellungen sind sicherer.",
                "body": "Eine Musikdatei \u00fcber 2 GiB, etwa eine lange Hi-Res-WAV oder DSF, wurde als Scanfehler gelistet und erschien nie; sie wird jetzt beim n\u00e4chsten Bibliotheksscan aufgenommen. Der erste Start nach diesem Update \u00e4ndert, wie Dateigr\u00f6\u00dfen gespeichert werden, was bei einer gro\u00dfen Bibliothek einen Moment dauern kann.\n\nEin Podcast-Feed mit einer falschen Gr\u00f6\u00dfe, L\u00e4nge, Folgennummer oder einem falschen Datum verhindert nicht mehr, dass die neuen Folgen dieser Sendung gespeichert werden; die falsche Angabe gilt als unbekannt.\n\nEin Serverfehler w\u00e4hrend der Pr\u00fcfung deines Passworts, im Web oder in einer Subsonic-App, z\u00e4hlt nicht mehr als einer der 20 Fehlversuche, die ein Konto f\u00fcr 15 Minuten sperren.\n\nF\u00fcr Administratoren: Eine leere ALLOWED_ORIGINS-Einstellung gilt jetzt als nicht gesetzt, statt jede Seite abzulehnen, und die Beispieldatei docker-compose.yml \u00f6ffnet Postgres und Redis nicht mehr f\u00fcr das ganze Netzwerk."
            }
        }
    },
    // release-candidate:1.48.3
    "1.48.3": {
        "titles": {
            "Kima Hub 1.48.3 \u2014 Clearer enrichment failures": "Kima Hub 1.48.3 \u2014 Verst\u00e4ndlichere Anreicherungsfehler"
        },
        "summaries": {
            "The failures under Library enrichment say what went wrong in words, in your language, and a song AcoustID refuses is no longer asked again and again.": "Die Fehler unter Bibliotheksanreicherung sagen in Worten und in deiner Sprache, was schiefging, und ein Titel, den AcoustID ablehnt, wird nicht immer wieder angefragt."
        },
        "items": {
            "fork.1483.failures": {
                "title": "Verst\u00e4ndlichere Anreicherungsfehler",
                "summary": "Die Fehlerliste in den Einstellungen sagt in Worten, warum etwas fehlschlug, und eine Anfrage, die AcoustID ablehnt, wird abgeschlossen statt endlos wiederholt.",
                "body": "Unter Einstellungen \u2192 Bibliotheksanreicherung zeigte die Fehlerliste Codes wie INCONCLUSIVE und bei Titeln, die AcoustID nicht nachschlagen wollte, nur die Zahl 400. Der Code steht jetzt in Worten in deiner Sprache da (zum Beispiel \"Wird erneut versucht\" oder \"Besch\u00e4digte Datei\"), und bei einem Titel, den AcoustID ablehnt, steht jetzt der Grund von AcoustID selbst, etwa ein ung\u00fcltiger Fingerabdruck. So ein Titel wurde bei jedem neuen Versuch erneut angefragt, mit derselben Antwort; er wird jetzt sofort abgeschlossen, und \"Fehlgeschlagenes erneut versuchen\" fragt noch einmal. Die Schaltfl\u00e4che, die die Liste \u00f6ffnet, liest sich jetzt in jeder Sprache nat\u00fcrlich. Titel, deren Datei nicht gefunden wird, verschwinden aus der Liste, sobald ein Bibliotheksscan gesehen hat, dass die Datei fehlt."
            }
        }
    },
    // release-candidate:1.48.2
    "1.48.2": {
        "titles": {
            "Kima Hub 1.48.2 \u2014 The vibe map no longer waits for ever": "Kima Hub 1.48.2 \u2014 Die Vibe-Karte wartet nicht mehr endlos"
        },
        "summaries": {
            "The vibe map could keep saying it was charting your library for days, a few dozen tracks short of the total. It now waits only for analysis the server is still going to do.": "Die Vibe-Karte konnte tagelang melden, dass sie deine Bibliothek kartiert, ein paar Dutzend Titel unter der Gesamtzahl. Sie wartet jetzt nur noch auf Analysen, die der Server wirklich noch macht."
        },
        "items": {
            "fork.1482.vibemap": {
                "title": "Die Vibe-Karte wartet nicht mehr auf Titel, die nicht analysiert werden",
                "summary": "Titel, deren Datei fehlt, und Klangvektoren, deren Analyse fehlschlug, hielten die Karte mit einem Z\u00e4hler auf, der die Gesamtzahl nie erreichte. Das tun sie nicht mehr.",
                "body": "Die Vibe-Karte wird gezeichnet, sobald jeder Titel, der analysiert werden kann, analysiert ist. Sie z\u00e4hlte auch zwei Arten von Titeln mit, zu denen der Server von sich aus nie zur\u00fcckkehrt: einen Titel, dessen Datei nicht mehr in der Bibliothek ist, und den Klangvektor eines Titels, dessen Analyse fehlschlug. War einer davon in der Bibliothek, zeigte die Seite \"8.213 von 8.250 Titeln analysiert\" und kam nicht weiter. Die Karte wartet jetzt nur auf Arbeit, die der Server noch erledigen wird. Ein ausgelassener Titel erscheint auf der Karte, sobald seine Datei zur\u00fcck ist oder seine Analyse doch gelingt. Du musst nichts tun: Die Karte wird wenige Minuten nach dem Update gezeichnet."
            }
        }
    },
    // release-candidate:1.48.1
    "1.48.1": {
        "titles": {
            "Kima Hub 1.48.1 \u2014 A library scan and the daily cleanup no longer collide": "Kima Hub 1.48.1 \u2014 Bibliotheksscan und t\u00e4gliche Bereinigung kollidieren nicht mehr"
        },
        "summaries": {
            "A song could be left out of a library scan, or an album dropped from the library until the next scan, when the scan ran at the same moment as the cleanup of artists without albums. That can no longer happen.": "Ein Titel konnte bei einem Bibliotheksscan ausgelassen werden, oder ein Album konnte bis zum n\u00e4chsten Scan aus der Bibliothek verschwinden, wenn der Scan im selben Moment lief wie die Bereinigung von K\u00fcnstlern ohne Alben. Das kann nicht mehr passieren."
        },
        "items": {
            "fork.1481.scanrace": {
                "title": "Scan und Bereinigung kommen sich nicht mehr in die Quere",
                "summary": "Das erste Album eines neuen K\u00fcnstlers konnte verloren gehen, wenn die Bereinigung von K\u00fcnstlern ohne Alben genau in dem Moment lief, in dem ein Scan es hinzuf\u00fcgte. Die Bereinigung wartet jetzt auf den Scan, und der Scan versucht eine Datei erneut.",
                "body": "Kurz nach dem Start des Servers, einmal am Tag und am Ende jedes Scans entfernt Kima Hub K\u00fcnstler, die kein Album haben. Ein Scan legt zuerst den neuen K\u00fcnstler an und einen Augenblick sp\u00e4ter das Album. Lief die Bereinigung genau dazwischen, meldete der Scan f\u00fcr diesen Titel einen Datenbankfehler und lie\u00df ihn bis zum n\u00e4chsten Scan aus; einen Bruchteil sp\u00e4ter konnte die Bereinigung das gerade hinzugef\u00fcgte Album entfernen, ebenfalls bis zum n\u00e4chsten Scan. Deine Musikdateien wurden nie angefasst. Die Bereinigung pr\u00fcft und entfernt jetzt in einem Schritt, der auf einen schreibenden Scan wartet, und ein Scan, der seinen K\u00fcnstler nicht mehr findet, verarbeitet die Datei noch einmal. Du musst nichts tun; ein ausgelassener Titel kommt mit dem n\u00e4chsten Scan zur\u00fcck."
            }
        }
    },
    // release-candidate:1.48.0
    "1.48.0": {
        "titles": {
            "Kima Hub 1.48.0 \u2014 Administrator rights for a linked computer": "Kima Hub 1.48.0 \u2014 Administratorrechte f\u00fcr einen verkn\u00fcpften Computer"
        },
        "summaries": {
            "An administrator who links the Kima Hub desktop app can now give that computer administrator rights. Phones stay without them, and nothing changes unless you choose it.": "Ein Administrator, der die Kima-Hub-Desktop-App verkn\u00fcpft, kann diesem Computer jetzt Administratorrechte geben. Telefone bleiben ohne, und nichts \u00e4ndert sich, solange du es nicht w\u00e4hlst."
        },
        "items": {
            "fork.1480.admin": {
                "title": "Einem verkn\u00fcpften Computer Administratorrechte geben",
                "summary": "Wenn du als Administrator die Verkn\u00fcpfung der Desktop-App best\u00e4tigst, l\u00e4sst ein Schalter diesen Computer den Server verwalten. Er ist standardm\u00e4\u00dfig aus.",
                "body": "Bisher konnte eine installierte App den Server nie verwalten, auch wenn dein Konto Administrator ist. F\u00fcr die Kima-Hub-Desktop-App kannst du jetzt anders entscheiden: Wenn du ihre Verkn\u00fcpfung unter Einstellungen \u2192 Native Apps best\u00e4tigst, gibt ein Schalter diesem Computer Administratorrechte. Jeder, der die App auf diesem Computer benutzen kann, kann dann den Server verwalten; deshalb ist der Schalter standardm\u00e4\u00dfig aus. Er wird nie f\u00fcr ein Telefon oder einem normalen Benutzer angeboten, und eine App kann nicht selbst darum bitten. Ein Computer mit den Rechten ist in der Liste der verkn\u00fcpften Ger\u00e4te markiert; entferne ihn dort, um die Rechte zu entziehen. Ein bereits verkn\u00fcpfter Computer muss sich abmelden und neu verkn\u00fcpfen. Daf\u00fcr ist die Desktop-App 0.3.0-beta.1 n\u00f6tig."
            },
            "fork.1480.pairing": {
                "title": "Eine Best\u00e4tigung gilt f\u00fcr das Ger\u00e4t, das du gesehen hast",
                "summary": "Beim Best\u00e4tigen einer Verkn\u00fcpfung wird das Ger\u00e4t jetzt mit seiner Kopplungsnummer benannt. Hat ein anderes Ger\u00e4t seinen Platz eingenommen, wird nichts best\u00e4tigt.",
                "body": "Die Seite, auf der du ein neues Ger\u00e4t best\u00e4tigst, zeigt seinen Namen und eine kurze Nummer, die auch das Ger\u00e4t anzeigt. Die Best\u00e4tigung enth\u00e4lt jetzt diese Nummer. Ist das Ger\u00e4t, das du gesehen hast, weg und wartet ein anderes an seiner Stelle, best\u00e4tigt der Server nichts, und die Seite meldet, dass ein anderes Ger\u00e4t wartet."
            }
        }
    },
    // release-candidate:1.47.0
    "1.47.0": {
        "titles": {
            "Kima Hub 1.47.0 \u2014 Play on a speaker from the Android app": "Kima Hub 1.47.0 \u2014 Wiedergabe auf einem Lautsprecher aus der Android-App"
        },
        "summaries": {
            "The server now gives the Android app what it needs to play on a Cast speaker and to control it. Casting from the web app works as before.": "Der Server gibt der Android-App jetzt, was sie braucht, um auf einem Cast-Lautsprecher abzuspielen und ihn zu steuern. Das Casten aus der Web-App funktioniert wie bisher."
        },
        "items": {
            "fork.1470.apps": {
                "title": "Android Auto, ein Widget und Lautsprecher in der Android-App",
                "summary": "Die n\u00e4chste Testversion der Android-App funktioniert im Auto, hat ein Widget f\u00fcr den Startbildschirm und kann auf einem Cast-Lautsprecher abspielen. F\u00fcr die Wiedergabe auf einem Lautsprecher ist diese Serverversion n\u00f6tig.",
                "body": "Die neue Testversion der Kima-Hub-App f\u00fcr Android (android-v0.5.0-beta.1, auf der Release-Seite des Projekts) zeigt deine Bibliothek in Android Auto, mit Sprachsuche. Dazu kommen ein Widget f\u00fcr den Startbildschirm, eine Kachel in den Schnelleinstellungen und Verkn\u00fcpfungen am App-Symbol. Die App kann die Musik au\u00dferdem an einen Cast-Lautsprecher in deinem Netzwerk \u00fcbergeben, ihn steuern und die Musik aufs Telefon zur\u00fcckholen. Wie in der Web-App spielt der Server auf dem Lautsprecher ab, die Musik l\u00e4uft also weiter, wenn das Telefon schl\u00e4ft. Das Auto und das Widget funktionieren mit jedem Server; die Lautsprecher-Taste erscheint nur, wenn der Server diese Version oder eine neuere ausf\u00fchrt."
            },
            "fork.1470.cast": {
                "title": "Klarere Antworten, wenn das Casten fehlschl\u00e4gt",
                "summary": "Wenn ein Lautsprecher nicht erreichbar ist oder nicht abspielen kann, sagt der Server jetzt, welcher Grund es war, damit eine App es in deiner Sprache erkl\u00e4ren kann.",
                "body": "Jede Ablehnung, einen Cast zu starten oder zu steuern, tr\u00e4gt jetzt neben ihrem Satz einen kurzen Code: Der Lautsprecher ist weg, der Lautsprecher ist nicht erreichbar, nichts in der Warteschlange kann auf einem Lautsprecher abgespielt werden, und so weiter. Ein Sprung oder eine Lautst\u00e4rke\u00e4nderung ohne Wert wird abgelehnt statt geraten. Das Casten aus der Web-App funktioniert wie bisher."
            }
        }
    },
    // release-candidate:1.46.0
    "1.46.0": {
        "titles": {
            "Kima Hub 1.46.0 \u2014 Podcasts, audiobooks and more, in the Android app": "Kima Hub 1.46.0 \u2014 Podcasts, H\u00f6rb\u00fccher und mehr, in der Android-App"
        },
        "summaries": {
            "The server now gives the Android app what it needs for podcasts, audiobooks, notifications, search by sound, Discover Weekly and Release Radar. Nothing changes in the web app.": "Der Server gibt der Android-App jetzt, was sie f\u00fcr Podcasts, H\u00f6rb\u00fccher, Benachrichtigungen, die Suche nach Klang, Discover Weekly und Release Radar braucht. In der Web-App \u00e4ndert sich nichts."
        },
        "items": {
            "fork.1460.apps": {
                "title": "Podcasts, H\u00f6rb\u00fccher und mehr in der Android-App",
                "summary": "Die n\u00e4chste Testversion der Android-App spielt Podcasts und H\u00f6rb\u00fccher ab und zeigt deine Benachrichtigungen, Discover Weekly und Release Radar. Daf\u00fcr ist diese Serverversion n\u00f6tig.",
                "body": "Die neue Testversion der Kima-Hub-App f\u00fcr Android (android-v0.4.0-beta.1, auf der Release-Seite des Projekts) bringt den Rest von Kima aufs Telefon: Podcasts mit Folgen, die du offline behalten kannst, H\u00f6rb\u00fccher mit Kapiteln, eine Wiedergabegeschwindigkeit und Sprungtasten f\u00fcr Gesprochenes, deine Benachrichtigungen, die Suche nach Klang, Discover Weekly und Release Radar. Wo du in einer Folge oder einem Buch aufgeh\u00f6rt hast, wird mit der Web-App geteilt. Diese Teile erscheinen in der App nur, wenn der Server diese Version oder eine neuere ausf\u00fchrt; mit einem \u00e4lteren Server funktioniert die App wie bisher."
            },
            "fork.1460.podcasts": {
                "title": "Der Podcast-Fortschritt wird vor dem Speichern gepr\u00fcft",
                "summary": "Der Server speichert keine H\u00f6rposition mehr f\u00fcr eine Folge, die es nicht gibt, oder eine Sendung, der du nicht folgst.",
                "body": "Wenn ein Player speichert, wo du in einer Podcast-Folge bist, pr\u00fcft der Server jetzt, ob die Position eine echte Zahl ist und ob die Folge zu einer Sendung geh\u00f6rt, der du folgst. Das H\u00f6ren in der Web-App funktioniert wie bisher. Nur eines \u00e4ndert sich: Eine Position, die eintrifft, nachdem du der Sendung nicht mehr folgst, wird nicht mehr gespeichert."
            }
        }
    },
    // release-candidate:1.45.0
    "1.45.0": {
        "titles": {
            "Kima Hub 1.45.0 \u2014 Music for offline, in the Android app": "Kima Hub 1.45.0 \u2014 Musik f\u00fcr offline, in der Android-App"
        },
        "summaries": {
            "The Android app can keep albums, playlists and tracks on the phone and play them without a connection; an administrator decides who may. Installed apps never get administrator rights, and the vibe map appears sooner.": "Die Android-App kann Alben, Playlists und Titel auf dem Telefon behalten und ohne Verbindung abspielen; ein Administrator entscheidet, wer das darf. Installierte Apps erhalten nie Administratorrechte, und die Vibe-Karte erscheint fr\u00fcher."
        },
        "items": {
            "fork.1450.offline": {
                "title": "Musik offline behalten in der Android-App",
                "summary": "Die Android-App l\u00e4dt Musik herunter und spielt sie ohne Verbindung ab. Ein neuer Schalter legt fest, wer das darf.",
                "body": "Die neue Testversion der Kima-Hub-App f\u00fcr Android (android-v0.3.0-beta.1, auf der Release-Seite des Projekts) kann Alben, Playlists und einzelne Titel auf dem Telefon behalten und ohne Verbindung abspielen. Likes und Wiedergaben ohne Verbindung werden sp\u00e4ter gesendet, und eine Wiedergabe wird zu dem Zeitpunkt festgehalten, an dem du geh\u00f6rt hast. Einstellungen \u2192 Benutzerverwaltung hat pro Person einen dritten Schalter, \"Musik offline speichern\", der standardm\u00e4\u00dfig eingeschaltet ist. Schaltest du ihn aus, entfernt die App dieser Person ihre Downloads, sobald sie den Server wieder erreicht. Der Server kann ein Telefon nicht kontrollieren: Betrachte den Schalter als Abmachung, an die sich die App h\u00e4lt, nicht als Schloss."
            },
            "fork.1450.appkeys": {
                "title": "Installierte Apps sind nie Administrator",
                "summary": "Eine Telefon- oder Desktop-App, die mit dem Konto eines Administrators verkn\u00fcpft ist, kann h\u00f6ren, aber den Server nicht verwalten.",
                "body": "Wenn sich eine App per Code mit deinem Konto verkn\u00fcpft, bekommt sie einen eigenen Schl\u00fcssel. Ein solcher Schl\u00fcssel hat ab jetzt nie Administratorrechte, auch wenn das Konto Administrator ist: Mit einem verlorenen Telefon kann niemand Benutzer verwalten oder Servereinstellungen \u00e4ndern. Alles, was du in der App f\u00fcr dich selbst tust, funktioniert weiter. Schl\u00fcssel, die du selbst in den Einstellungen anlegst, bleiben unver\u00e4ndert, ebenso die Web-App. In der Ger\u00e4teliste steht bei einem solchen Schl\u00fcssel \"Keine Administratorrechte\"."
            },
            "fork.1450.vibe": {
                "title": "Die Vibe-Karte erscheint fr\u00fcher",
                "summary": "Die Karte wartet nicht mehr auf ein paar hartn\u00e4ckige Dateien und zeigt, wie weit die Analyse ist.",
                "body": "Die Vibe-Karte wartete, bis jeder Titel analysiert war, sodass ein paar Dateien, die immer wieder scheiterten, sie stundenlang aufhalten konnten. Jetzt wartet sie nur auf Titel, die noch nicht versucht wurden, und die Seite sagt, wie viele Titel analysiert sind, w\u00e4hrend du wartest. Titel, die du verschoben oder umbenannt hast, behalten ihre Analyse und ihren Platz auf der Karte. In der Seitenleiste \u00f6ffnet die \u00dcberschrift Playlists jetzt selbst alle Playlists."
            }
        }
    },
    // release-candidate:1.44.0
    "1.44.0": {
        "titles": {
            "Kima Hub 1.44.0 \u2014 Continue at the same second": "Kima Hub 1.44.0 \u2014 Weiter an derselben Sekunde"
        },
        "summaries": {
            "Pause a song on one device and continue it on another at the same second: the web app now saves and reads where you are inside a track. A first test version of the Kima Hub Android app is available.": "Pausiere einen Titel auf einem Ger\u00e4t und h\u00f6re auf einem anderen an derselben Sekunde weiter: Die Web-App speichert und liest jetzt, wo du in einem Titel bist. Eine erste Testversion der Kima-Hub-App f\u00fcr Android ist verf\u00fcgbar."
        },
        "items": {
            "fork.1440.second": {
                "title": "Weiter an derselben Sekunde",
                "summary": "Die Web-App merkt sich ger\u00e4te\u00fcbergreifend, wo du in einem Titel bist.",
                "body": "Die Web-App speichert jetzt, wie weit du in einem Titel bist: wenn du pausierst, jede halbe Minute w\u00e4hrend der Wiedergabe und wenn du den Tab verl\u00e4sst. \u00d6ffne Kima auf einem anderen Ger\u00e4t oder lade die Seite neu, und der Titel l\u00e4uft an dieser Sekunde weiter statt von vorn. Eine ge\u00f6ffnete, aber stille Seite folgt innerhalb einer halben Minute; ein Ger\u00e4t, das gerade abspielt, beh\u00e4lt seine eigene Stelle. Die Kima-Hub-App f\u00fcr Android konnte das bereits, sodass Computer und Telefon nun aneinander anschlie\u00dfen."
            },
            "fork.1440.android": {
                "title": "Die Android-App: eine erste Testversion",
                "summary": "Eine signierte Vorabversion der Kima-Hub-App f\u00fcr Android steht auf der Release-Seite des Projekts.",
                "body": "Die Kima-Hub-App f\u00fcr Android verbindet sich per QR-Code mit deinem eigenen Server, spielt deine Bibliothek im Hintergrund ab und teilt ihre Warteschlange mit deinen anderen Ger\u00e4ten. Eine erste signierte Testversion ist als Vorabversion auf der GitHub-Release-Seite des Projekts ver\u00f6ffentlicht. Sie wird noch getestet: Rechne mit Ecken und Kanten und sag uns, was dir auff\u00e4llt. F\u00fcr die Web-App und f\u00fcr Subsonic-Apps \u00e4ndert sich nichts."
            }
        }
    },
    // release-candidate:1.43.0
    "1.43.0": {
        "titles": {
            "Kima Hub 1.43.0 \u2014 Hearts and linked apps": "Kima Hub 1.43.0 \u2014 Herzen und verkn\u00fcpfte Apps"
        },
        "summaries": {
            "Like songs with a heart in the web app, link an app to your account with a QR code instead of your password, and see and unlink your devices more easily. The server is also ready for the Kima Hub Android app, which is still being tested.": "Markiere Titel in der Web-App mit einem Herz, verkn\u00fcpfe eine App per QR-Code statt mit deinem Passwort mit deinem Konto, und sieh und trenne deine Ger\u00e4te leichter. Der Server ist au\u00dferdem bereit f\u00fcr die Kima-Hub-App f\u00fcr Android, die noch getestet wird."
        },
        "items": {
            "fork.1430.hearts": {
                "title": "Ein Herz f\u00fcr deine Titel",
                "summary": "Markiere Titel in Albumlisten und im Player mit \u201eGef\u00e4llt mir\u201c.",
                "body": "Titel haben ein Herz in den Albumlisten (auf Tablets und gr\u00f6\u00dferen Bildschirmen), in der Playerleiste und im Vollbild-Player. Tippe darauf, um einen Titel zu markieren, und noch einmal, um das r\u00fcckg\u00e4ngig zu machen. Es sind dieselben Markierungen, die eine Subsonic-App wie Symfonium als Sterne zeigt: Ein Stern dort ist ein Herz hier, und umgekehrt."
            },
            "fork.1430.link": {
                "title": "Eine App ohne Passwort verkn\u00fcpfen",
                "summary": "Einstellungen, Native Apps, Ger\u00e4t verkn\u00fcpfen: ein QR-Code oder ein Einmalcode.",
                "body": "Die Seite, mit der du eine App mit deinem Konto verkn\u00fcpfst, hat jetzt ihren Platz in den Einstellungen unter Native Apps. Sie zeigt einen QR-Code und einen Einmalcode. Die App, die verkn\u00fcpft werden m\u00f6chte, zeigt eine Zahl, und Kima zeigt dieselbe Zahl, bevor du zustimmst. So wei\u00dft du, dass du dein eigenes Ger\u00e4t freigibst. Die App bekommt einen eigenen Schl\u00fcssel; dein Passwort wird nie auf ihr gespeichert."
            },
            "fork.1430.devices": {
                "title": "Ger\u00e4te erkennen und trennen",
                "summary": "Die Ger\u00e4teliste nennt die App hinter jedem Schl\u00fcssel, und bei einer Passwort\u00e4nderung l\u00e4sst sich alles trennen.",
                "body": "Die Liste der verkn\u00fcpften Ger\u00e4te zeigt, welche App einen Schl\u00fcssel benutzt, sobald diese App sich verbunden hat. Wenn du dein Passwort \u00e4nderst, kannst du \u201eAuch alle Apps und Ger\u00e4te trennen\u201c ankreuzen: Jede App und jeder Subsonic-Client muss dann neu verkn\u00fcpft werden. Ohne das H\u00e4kchen \u00e4ndert sich f\u00fcr sie nichts. Nutze es, wenn ein Telefon verloren gegangen ist."
            },
            "fork.1430.android": {
                "title": "Bereit f\u00fcr die Android-App",
                "summary": "Der Server hat jetzt, was die Kima-Hub-App f\u00fcr Android braucht. Die App selbst ist noch nicht ver\u00f6ffentlicht.",
                "body": "Eine Kima-Hub-App f\u00fcr Android wird gebaut und getestet: Sie verkn\u00fcpft sich mit deinem eigenen Server, spielt deine Bibliothek im Hintergrund ab und teilt ihre Warteschlange mit deinen anderen Ger\u00e4ten. Diese Version des Servers enth\u00e4lt alles, was die App braucht. Die App steht noch nicht zum Download bereit; f\u00fcr die Web-App und f\u00fcr Subsonic-Apps \u00e4ndert sich nichts."
            }
        }
    },
    // release-candidate:1.42.0
    "1.42.0": {
        "titles": {
            "Kima Hub 1.42.0 \u2014 Cleaner and more reliable": "Kima Hub 1.42.0 \u2014 Aufger\u00e4umt und zuverl\u00e4ssiger"
        },
        "summaries": {
            "Kima Connect makes way for casting to speakers and TVs, songs that moved on disk play again, and over a hundred bugs across the player, pages, Subsonic and the server are fixed.": "Kima Connect weicht dem Streamen auf Lautsprecher und Fernseher, verschobene Titel spielen wieder, und \u00fcber hundert Fehler in Player, Seiten, Subsonic und Server sind behoben."
        },
        "items": {
            "fork.1420.casting": {
                "title": "Auf Lautsprechern und Fernsehern abspielen",
                "summary": "Die Connect-Taste ist jetzt eine Cast-Taste f\u00fcr Lautsprecher und Fernseher.",
                "body": "Kima Connect, mit dem du die Wiedergabe zwischen deinen eigenen Browsern und Handys verschoben hast, wurde entfernt. Die Taste im Player \u00f6ffnet jetzt direkt die Lautsprecherliste: W\u00e4hle einen Chromecast-Lautsprecher, eine Soundbar oder einen Fernseher, und Kima spielt dort. Um auf einem anderen Ger\u00e4t weiterzuh\u00f6ren, \u00f6ffne Kima dort und dr\u00fccke auf Wiedergabe."
            },
            "fork.1420.moved": {
                "title": "Verschobene Titel spielen wieder",
                "summary": "Titel, deren Datei verschoben oder umbenannt wurde, spielen wieder, mit Likes und Playlists.",
                "body": "Wurde eine Datei verschoben oder umbenannt, hat Kima sie als neuen Titel indexiert und den alten Eintrag als fehlend behalten. Playlists, Likes und Wiedergabeverlauf zeigten weiter auf den alten Eintrag, sodass diese Titel nicht spielten und der Bibliotheksdoktor sie als fehlend z\u00e4hlte. Kima verbindet solche Eintr\u00e4ge jetzt mit der Datei am neuen Ort, automatisch beim Start und nach jedem Scan. Wirklich fehlende Titel bleiben als fehlend aufgef\u00fchrt."
            },
            "fork.1420.player": {
                "title": "Ein stabilerer Player",
                "summary": "Zufallswiedergabe, Sleep-Timer, Spulen und H\u00f6rbuchfortschritt verhalten sich wie erwartet.",
                "body": "Die Zufallswiedergabe beh\u00e4lt ihre Reihenfolge nach dem Neuladen, der Sleep-Timer funktioniert auch bei geschlossenem Vollbild-Player, Weiter funktioniert mit Wiederholung eines Titels, ein Klick auf die Zeitleiste springt einmal, und der Fortschritt von H\u00f6rb\u00fcchern und Podcasts wird beim Wechsel gespeichert. Ein Sprung auf einem anderen Ger\u00e4t l\u00e4sst dieses Ger\u00e4t nicht mehr den alten Titel spielen."
            },
            "fork.1420.apps": {
                "title": "Besser mit Subsonic-Apps",
                "summary": "Apps wie Symfonium bekommen die Formate, Bitraten, Podcasts und Suchergebnisse, die sie anfragen.",
                "body": "Podcastfolgen spielen in Subsonic-Apps, die angefragte Bitrate wird eingehalten, Suchergebnisse scrollen ohne Spr\u00fcnge oder Doppelte, und Playlist-\u00c4nderungen bleiben im Einklang mit der Anzeige der App."
            },
            "fork.1420.fixes": {
                "title": "Viele Korrekturen \u00fcberall",
                "summary": "Sitzungen \u00fcberstehen einen Serverneustart, Seiten sind vollst\u00e4ndig \u00fcbersetzt und einige Berechtigungsl\u00fccken sind geschlossen.",
                "body": "Du bleibst angemeldet, wenn der Server kurz neu startet, Ziehen in Playlists landet dort, wo du losl\u00e4sst, Ver\u00f6ffentlichungsdaten verrutschen nicht mehr um einen Tag, und mehr Texte sind \u00fcbersetzt. Auf dem Server werden Berechtigungen strenger gepr\u00fcft, zwei Personen, die Kima gleichzeitig einrichten, k\u00f6nnen nicht mehr beide Admin werden, und Discover-Downloads werden sorgf\u00e4ltiger behandelt."
            }
        }
    },
    // release-candidate:1.41.2
    "1.41.2": {
        "titles": {
            "Kima Hub 1.41.2 \u2014 Casting that just works": "Kima Hub 1.41.2 \u2014 Streamen, das einfach funktioniert"
        },
        "summaries": {
            "While Kima plays on a speaker, the song you tap plays there; speakers are also found when you open Kima on your own domain; and player menus open over the side panel.": "W\u00e4hrend Kima auf einem Lautsprecher spielt, l\u00e4uft der angetippte Titel dort; Lautsprecher werden auch gefunden, wenn du Kima \u00fcber deine eigene Domain \u00f6ffnest; und Player-Men\u00fcs \u00f6ffnen sich \u00fcber der Seitenleiste."
        },
        "items": {
            "fork.1412.speaker-play": {
                "title": "Der gew\u00e4hlte Titel l\u00e4uft auf dem Lautsprecher",
                "summary": "Ein beim Streamen angetippter Titel l\u00e4uft auf dem Lautsprecher.",
                "body": "W\u00e4hrend Kima auf einem Lautsprecher spielte, startete ein angetippter Titel auf deinem Handy oder Computer, und der Lautsprecher spielte die alte Warteschlange weiter. Jetzt laufen der angetippte Titel und die folgenden auf dem Lautsprecher, auf den du streamst. Wiedergabe, Pause, Weiter und Zur\u00fcck im normalen Player steuern ebenfalls den Lautsprecher. Beendest du das Streamen, laufen Titel wieder auf deinem eigenen Ger\u00e4t. Tipp: Wenn eine App wie Symfonium ebenfalls auf denselben Lautsprecher gestreamt hat, beende es dort zuerst."
            },
            "fork.1412.find-anywhere": {
                "title": "Lautsprecher \u00fcberall gefunden",
                "summary": "Deine Lautsprecher erscheinen auch, wenn du Kima \u00fcber deine eigene Webadresse \u00f6ffnest.",
                "body": "Wenn du Kima \u00fcber deine eigene Webadresse ge\u00f6ffnet hast, etwa \u00fcber einen Tunnel oder Proxy, wusste Kima nicht, welches Heimnetz es durchsuchen sollte, und das Cast-Men\u00fc blieb leer. Kima probiert jetzt auch die Netze, die Heimrouter standardm\u00e4\u00dfig verwenden, und merkt sich, wo es deine Lautsprecher gefunden hat, sodass sie ohne Eingabe einer IP-Adresse erscheinen."
            },
            "fork.1412.menus": {
                "title": "Player-Men\u00fcs \u00fcber der Seitenleiste",
                "summary": "Sound Lab und das Cast-Men\u00fc \u00f6ffnen sich \u00fcber der Seitenleiste.",
                "body": "Bei ge\u00f6ffneter rechter Seitenleiste \u00f6ffneten sich die Men\u00fcs Sound Lab und Cast des Players dahinter. Jetzt \u00f6ffnen sie sich dar\u00fcber."
            }
        }
    },
    // release-candidate:1.41.1
    "1.41.1": {
        "titles": {
            "Kima Hub 1.41.1 \u2014 Speakers without setup": "Kima Hub 1.41.1 \u2014 Lautsprecher ohne Einrichtung"
        },
        "summaries": {
            "Kima now finds Chromecast speakers and TVs on your home network by itself: open the cast menu and tap your speaker.": "Kima findet Chromecast-Lautsprecher und -Fernseher in deinem Heimnetz jetzt selbst: Cast-Men\u00fc \u00f6ffnen und auf den Lautsprecher tippen."
        },
        "items": {
            "fork.1411.speakers": {
                "title": "Lautsprecher ohne Einrichtung",
                "summary": "Deine Lautsprecher erscheinen von selbst im Cast-Men\u00fc.",
                "body": "\u00d6ffne das Cast-Men\u00fc neben dem Player: Kima durchsucht das Heimnetz deines Handys oder Computers und zeigt deine Chromecast-Lautsprecher und -Fernseher, auch Soundbars mit integriertem Chromecast. Tippe darauf und die Musik spielt dort. Du musst keinen Lautsprecher mehr per IP-Adresse hinzuf\u00fcgen oder das Docker-Netzwerk \u00e4ndern; diese Option bleibt unter Lautsprecher nicht dabei? f\u00fcr den seltenen Lautsprecher, der nicht gefunden wird."
            }
        }
    },
    // release-candidate:1.41.0
    "1.41.0": {
        "titles": {
            "Kima Hub 1.41.0 \u2014 Play on your speakers": "Kima Hub 1.41.0 \u2014 Auf deinen Lautsprechern abspielen"
        },
        "summaries": {
            "Kima now plays on Chromecast speakers and TVs from the server, the way Spotify Connect works, and Subsonic apps such as Symfonium see every song in your playlists again.": "Kima spielt jetzt vom Server aus auf Chromecast-Lautsprechern und -Fernsehern, wie Spotify Connect, und Subsonic-Apps wie Symfonium sehen wieder alle Titel deiner Playlists."
        },
        "items": {
            "fork.1410.speakers": {
                "title": "Auf deinen Lautsprechern abspielen",
                "summary": "W\u00e4hle im Cast-Men\u00fc einen Lautsprecher oder Fernseher; der Kima-Server spielt darauf, dein Handy ist die Fernbedienung.",
                "body": "\u00d6ffne das Cast-Men\u00fc neben dem Player und w\u00e4hle unter Lautsprecher und Fernseher ein Ger\u00e4t. Deine Warteschlange l\u00e4uft dort ab dem aktuellen Titel weiter. Der Kima-Server spielt selbst auf dem Lautsprecher, daher l\u00e4uft die Musik weiter, wenn dein Handy schl\u00e4ft oder weg ist, und es funktioniert in jedem Browser, auch auf dem iPhone. Zur\u00fcck, Wiedergabe/Pause, Weiter, Spulen und Lautst\u00e4rke gehen direkt an den Lautsprecher, und auf jeder Seite zeigt eine Leiste L\u00e4uft auf. Findet Kima deinen Lautsprecher nicht, f\u00fcgt ein Admin ihn im selben Men\u00fc per IP-Adresse hinzu; die Google Home App zeigt sie in den Einstellungen des Lautsprechers. Das ersetzt das Streamen aus Chrome."
            },
            "fork.1410.symfonium": {
                "title": "Alle Titel in Symfonium-Playlists",
                "summary": "Apps wie Symfonium sehen die Playlists wieder vollst\u00e4ndig.",
                "body": "Ein vollst\u00e4ndiger Abgleich von Apps wie Symfonium konnte an Kimas Limit pro Minute sto\u00dfen, und die abgelehnten Anfragen lie\u00dfen Titel aus der Bibliothek der App und damit aus ihren Playlists fehlen. Das Limit ist jetzt so gro\u00dfz\u00fcgig wie das der Web-App, und Cover z\u00e4hlen nicht mehr mit. F\u00fchre nach dem Update einmal einen vollst\u00e4ndigen Abgleich in der App aus."
            }
        }
    },
    // release-candidate:1.40.0
    "1.40.0": {
        "titles": {
            "Kima Hub 1.40.0 \u2014 Cast to a Chromecast": "Kima Hub 1.40.0 \u2014 Auf einen Chromecast streamen"
        },
        "summaries": {
            "Cast your queue to a Chromecast, use the cast menu comfortably on phones, and keep Subsonic apps such as Symfonium playing from song to song.": "Streame deine Warteschlange auf einen Chromecast, nutze das Cast-Men\u00fc bequem auf dem Handy und lass Subsonic-Apps wie Symfonium von Titel zu Titel weiterspielen."
        },
        "items": {
            "fork.1400.chromecast": {
                "title": "Auf einen Chromecast streamen",
                "summary": "Spiele deine Warteschlange \u00fcber das Cast-Men\u00fc auf einem Chromecast ab, in Chrome.",
                "body": "\u00d6ffne das Cast-Men\u00fc und w\u00e4hle Auf einen Chromecast streamen. Deine Warteschlange l\u00e4uft ab dem aktuellen Titel und der aktuellen Stelle auf dem Chromecast, und die Musik auf Handy oder Computer pausiert. W\u00e4hrend des Streamens bietet das Men\u00fc Zur\u00fcck, Wiedergabe/Pause, Weiter und Streamen beenden. Streamen funktioniert in Chrome auf Android und auf Computern; Browser auf dem iPhone und Firefox k\u00f6nnen nicht streamen. Podcasts und H\u00f6rb\u00fccher k\u00f6nnen noch nicht gestreamt werden."
            },
            "fork.1400.connectmobile": {
                "title": "Cast-Men\u00fc passt aufs Handy",
                "summary": "Das Cast-Men\u00fc ragt auf Handys nicht mehr aus dem Bildschirm.",
                "body": "Auf Handys ragte das Cast-Men\u00fc \u00fcber den linken Bildschirmrand. Jetzt \u00f6ffnet es sich \u00fcber die Bildschirmbreite und scrollt, wenn es h\u00f6her als der Bildschirm ist. Auf Computern \u00f6ffnet es sich wie bisher neben der Taste."
            },
            "fork.1400.subsonic": {
                "title": "Subsonic-Apps spielen weiter",
                "summary": "Apps wie Symfonium bleiben am Ende eines Titels nicht mehr stehen.",
                "body": "Apps wie Symfonium stellen viele Anfragen, w\u00e4hrend sie deine Bibliothek abgleichen und Cover laden. Erreichte eine App Kimas Limit pro Minute, wurde die Anfrage f\u00fcr den n\u00e4chsten Titel abgelehnt und die Wiedergabe stoppte, bis du selbst auf Weiter getippt hast. Abspielen und Herunterladen z\u00e4hlen nicht mehr zu diesem Limit. Ein Titel, dessen Datei mittendrin nicht lesbar ist, l\u00e4sst die App nicht mehr endlos warten, und m4a- und Ogg-Dateien melden ihr echtes Format."
            }
        }
    },
    // release-candidate:1.39.1
    "1.39.1": {
        "titles": {
            "Kima Hub 1.39.1 \u2014 The right song in the player": "Kima Hub 1.39.1 \u2014 Der richtige Titel im Player"
        },
        "summaries": {
            "While a song preview plays, the player now shows that song instead of the paused one.": "W\u00e4hrend eine Vorschau l\u00e4uft, zeigt der Player jetzt diesen Titel statt des pausierten."
        },
        "items": {
            "fork.1391.preview": {
                "title": "Vorschauen im Player sichtbar",
                "summary": "Der Player zeigt den Titel der Vorschau, nicht den pausierten.",
                "body": "Titel mit der Markierung Vorschau sind nicht in deiner Bibliothek, daher spielt Kima einen kurzen Ausschnitt und pausiert deine Musik. Der Player zeigte weiter den pausierten Titel, sodass es aussah, als liefe der falsche. Jetzt zeigt der Player den Vorschautitel mit Vorschau l\u00e4uft, die Wiedergabetaste wird zu Vorschau stoppen und die Zeile der Vorschau ist hervorgehoben. Stoppst du die Vorschau, l\u00e4uft deine Musik wie bisher weiter."
            }
        }
    },
    // release-candidate:1.39.0
    "1.39.0": {
        "titles": {
            "Kima Hub 1.39.0 \u2014 A leaner image": "Kima Hub 1.39.0 \u2014 Ein schlankeres Image"
        },
        "summaries": {
            "The all-in-one image drops a second Python, removing 21 HIGH scanner findings.": "Das All-in-one-Image verzichtet auf ein zweites Python und hat 21 HIGH-Scanbefunde weniger."
        },
        "items": {
            "fork.1390.image": {
                "title": "Ein Python statt zwei",
                "summary": "Das Image enth\u00e4lt Debians zus\u00e4tzliches Python 3.13 nicht mehr.",
                "body": "Supervisor, der Prozessmanager, der Kimas Dienste am Laufen h\u00e4lt, l\u00e4uft jetzt auf dem eigenen Python 3.11 des Images, statt ein zweites Python mitzubringen. Der Image-Scan sinkt von 516 auf 495 HIGH-Befunde. An Kimas Funktionen \u00e4ndert sich nichts, und es gibt keine Datenbankmigration."
            }
        }
    },
    // release-candidate:1.38.0
    "1.38.0": {
        "titles": {
            "Kima Hub 1.38.0 \u2014 Your language, everywhere": "Kima Hub 1.38.0 \u2014 Deine Sprache, \u00fcberall"
        },
        "summaries": {
            "Your language now follows your account to every device, pages load lighter, and What's New speaks German, French and Spanish.": "Deine Sprache folgt jetzt deinem Konto auf jedes Ger\u00e4t, Seiten laden leichter und die Neuigkeiten sprechen Deutsch, Franz\u00f6sisch und Spanisch."
        },
        "items": {
            "fork.1380.account": {
                "title": "Deine Sprache auf jedem Ger\u00e4t",
                "summary": "Kima merkt sich deine Sprache in deinem Konto.",
                "body": "Wenn du angemeldet bist, wird die Sprache, die du w\u00e4hlst, in deinem Konto gespeichert. Melde dich auf einem anderen Handy, Computer oder Fernseher an, und Kima \u00f6ffnet sich sofort in dieser Sprache. Eine Sprache, die Kima nur aus deinem Browser erraten hat, wird nie gespeichert."
            },
            "fork.1380.lighter": {
                "title": "Leichtere Seiten",
                "summary": "Seiten in deiner Sprache sind kleiner und laden schneller.",
                "body": "Kima packt nicht mehr die ganze \u00dcbersetzung in jede Seite. Dein Browser l\u00e4dt sie einmal herunter und beh\u00e4lt sie, und Seiten erscheinen trotzdem sofort in deiner Sprache, ohne vorher Englisch."
            },
            "fork.1380.copy": {
                "title": "Besseres Deutsch, Franz\u00f6sisch und Spanisch",
                "summary": "Neuigkeiten in deiner Sprache und fl\u00fcssigere \u00dcbersetzungen.",
                "body": "Die Neuigkeiten erscheinen jetzt auch auf Deutsch, Franz\u00f6sisch und Spanisch. Die \u00dcbersetzungen wurden \u00fcberarbeitet: durchgehend ein Begriff pro Sache, k\u00fcrzere Schaltfl\u00e4chen und einige korrigierte S\u00e4tze, darunter die Entdecken-Zeile in der Statistik."
            }
        }
    },
    // release-candidate:1.37.0
    "1.37.0": {
        "titles": {
            "Kima Hub 1.37.0 \u2014 Your language from the first page": "Kima Hub 1.37.0 \u2014 Deine Sprache ab der ersten Seite"
        },
        "summaries": {
            "Kima opens in your browser's language and shows it straight away, without English first.": "Kima \u00f6ffnet sich in der Sprache deines Browsers und zeigt sie sofort an, ohne vorher Englisch."
        },
        "items": {
            "fork.1370.detect": {
                "title": "Deine Sprache von Anfang an",
                "summary": "Neue Besucher sehen Kima in der Sprache ihres Browsers.",
                "body": "Beim ersten Besuch verwendet Kima die Sprache deines Browsers, wenn sie verf\u00fcgbar ist: Deutsch, Franz\u00f6sisch, Spanisch oder Niederl\u00e4ndisch, sonst Englisch. Eine Sprache, die du selbst w\u00e4hlst, hat immer Vorrang und wird in diesem Browser gespeichert.",
                "links": {
                    "/settings": "Sprache w\u00e4hlen"
                }
            },
            "fork.1370.noflash": {
                "title": "Kein englisches Aufblitzen",
                "summary": "Seiten erscheinen sofort in deiner Sprache.",
                "body": "Kima baut jede Seite jetzt in deiner Sprache auf, bevor sie den Browser erreicht. Du siehst also nicht mehr kurz englischen Text, w\u00e4hrend die \u00dcbersetzung l\u00e4dt. Fr\u00fcher getroffene Entscheidungen werden automatisch \u00fcbernommen.",
                "links": {
                    "/settings": "Einstellungen \u00f6ffnen"
                }
            }
        }
    },
    // release-candidate:1.36.0
    "1.36.0": {
        "titles": {
            "Kima Hub 1.36.0 \u2014 Speaks your language": "Kima Hub 1.36.0 \u2014 Spricht deine Sprache"
        },
        "summaries": {
            "Kima now speaks German, French and Spanish too, and loads only the language you use.": "Kima spricht jetzt auch Deutsch, Franz\u00f6sisch und Spanisch und l\u00e4dt nur die Sprache, die du verwendest."
        },
        "items": {
            "fork.1360.languages": {
                "title": "Deutsch, Fran\u00e7ais, Espa\u00f1ol",
                "summary": "W\u00e4hle Deutsch, Franz\u00f6sisch oder Spanisch neben Englisch und Niederl\u00e4ndisch.",
                "body": "Jeder Bildschirm von Kima ist jetzt auf Deutsch, Franz\u00f6sisch und Spanisch verf\u00fcgbar. W\u00e4hle deine Sprache in der oberen Leiste, im mobilen Men\u00fc oder in den Einstellungen; sie wird in diesem Browser gespeichert. Datumsangaben, Zahlen, relative Zeiten und die Beschriftungen in der Statistik folgen deiner Wahl.",
                "links": {
                    "/settings": "Sprache w\u00e4hlen"
                }
            },
            "fork.1360.lighter": {
                "title": "Leichter f\u00fcr alle",
                "summary": "Kima l\u00e4dt nur die Sprache herunter, die du verwendest.",
                "body": "Jede Sprache l\u00e4dt jetzt erst, wenn jemand sie w\u00e4hlt, auch Niederl\u00e4ndisch. Englische Seiten laden keine \u00dcbersetzungen mehr herunter, und eine gespeicherte Sprache beginnt schon zu laden, bevor die Seite erscheint. S\u00e4tze mit einem Namen oder einer Zahl werden jetzt als Ganzes \u00fcbersetzt, damit jede Sprache ihre eigene Wortstellung verwenden kann.",
                "links": {
                    "/stats": "Statistik \u00f6ffnen"
                }
            }
        }
    },
};

const french: Record<string, VersionCopy> = {
    // release-candidate:1.48.14
    "1.48.14": {
        "titles": {
            "Kima Hub 1.48.14 \u2014 security fixes, downloads that finish and a faster scan": "Kima Hub 1.48.14 \u2014 correctifs de s\u00e9curit\u00e9, t\u00e9l\u00e9chargements qui aboutissent et analyse plus rapide"
        },
        "summaries": {
            "Two ways to take over an administrator's session are closed, Soulseek downloads are no longer failed while they run, and a library scan is faster.": "Deux moyens de prendre la session d'un administrateur sont ferm\u00e9s, les t\u00e9l\u00e9chargements Soulseek ne sont plus marqu\u00e9s en \u00e9chec pendant qu'ils tournent, et l'analyse de la biblioth\u00e8que est plus rapide."
        },
        "items": {
            "fork.14814.audit": {
                "title": "Correctifs de s\u00e9curit\u00e9, t\u00e9l\u00e9chargements plus stables et analyse plus rapide",
                "summary": "Deux moyens de prendre la session d'un administrateur sont ferm\u00e9s, les t\u00e9l\u00e9chargements Soulseek ne sont plus marqu\u00e9s en \u00e9chec pendant qu'ils tournent, et l'analyse de la biblioth\u00e8que est plus rapide.",
                "body": "Un flux de podcast ou une adresse de pochette pouvait \u00eatre con\u00e7u pour ex\u00e9cuter son propre code dans le navigateur de la personne qui ouvrait un lien vers lui, avec les droits de cette personne. Les deux sont ferm\u00e9s : Kima d\u00e9cide d\u00e9sormais lui-m\u00eame du type de fichier qu'il envoie, et les textes de podcasts et d'artistes ne peuvent plus afficher de formulaires ni modifier l'apparence de la page. Les adresses fournies par un flux ne peuvent plus servir \u00e0 atteindre des services de votre propre r\u00e9seau, et un afflux de noms d'utilisateur invent\u00e9s \u00e0 la connexion ne peut plus bloquer le serveur.\n\nUn album Soulseek, ou un album qui attendait son tour, \u00e9tait signal\u00e9 en \u00e9chec apr\u00e8s dix minutes alors qu'il \u00e9tait encore en file ou en cours. Cela n'arrive plus. Un gros fichier venant d'un utilisateur lent peut maintenant se terminer, un album t\u00e9l\u00e9charg\u00e9 depuis Sorties appara\u00eet de lui-m\u00eame dans la biblioth\u00e8que, et un t\u00e9l\u00e9chargement interrompu par un red\u00e9marrage ne reste plus ind\u00e9finiment actif dans la liste.\n\nL'import d'une playlist ne se termine plus trop t\u00f4t quand son premier album \u00e9choue, et un import annul\u00e9 ne revient pas comme \u00e9chou\u00e9.\n\nDans l'application web, vider la file d'attente la vide vraiment, Lecture sur une playlist en pause reprend l\u00e0 o\u00f9 elle en \u00e9tait, et l'\u00e9cran de diffusion ne se fige plus apr\u00e8s une requ\u00eate perdue.\n\nL'analyse d'une grande biblioth\u00e8que sur un partage r\u00e9seau est plus rapide, et l'arr\u00eat du conteneur laisse \u00e0 la base de donn\u00e9es le temps de se fermer proprement."
            }
        }
    },
    // release-candidate:1.48.13
    "1.48.13": {
        "titles": {
            "Kima Hub 1.48.13 \u2014 a steadier player, whole-artist downloads and a clean analyzer stop": "Kima Hub 1.48.13 \u2014 un lecteur plus stable, des t\u00e9l\u00e9chargements d'artiste complets et un analyseur qui s'arr\u00eate proprement"
        },
        "summaries": {
            "A failed stream keeps your place, progress bars move while you listen, and downloading a whole artist misses nothing.": "Un flux en \u00e9chec conserve votre position, les barres de progression avancent pendant l'\u00e9coute, et le t\u00e9l\u00e9chargement d'un artiste entier n'oublie rien."
        },
        "items": {
            "fork.14813.upstream1132": {
                "title": "Un flux en \u00e9chec conserve votre position, et autres corrections",
                "summary": "Un livre audio ou un podcast reprend l\u00e0 o\u00f9 il en \u00e9tait, les barres de progression avancent pendant l'\u00e9coute, et le t\u00e9l\u00e9chargement d'un artiste est complet.",
                "body": "Un livre audio ou un podcast touch\u00e9 par une erreur de flux pouvait repartir du d\u00e9but. Il r\u00e9essaie d\u00e9sormais \u00e0 l'endroit o\u00f9 vous \u00e9tiez, et un flux en \u00e9chec n'enregistre plus la position z\u00e9ro par-dessus la v\u00f4tre. Un rechargement lent ne d\u00e9clenche plus non plus de tentative de r\u00e9cup\u00e9ration inutile juste avant le d\u00e9but de la lecture.\n\nLes barres de progression de la page des livres audio, de la rang\u00e9e reprendre l'\u00e9coute de l'accueil et d'une page de s\u00e9rie avancent maintenant pendant l'\u00e9coute.\n\nLe t\u00e9l\u00e9chargement d'un artiste entier met en file chaque album et chaque EP, m\u00eame au-del\u00e0 des 100 premiers, et laisse de c\u00f4t\u00e9 les sorties live, compilation, bande originale et remix. Les t\u00e9l\u00e9chargements d\u00e9marrent par quatre.\n\nLes \u00e9pisodes de podcast sans identifiant, lien ni titre ne sont plus fusionn\u00e9s en un seul \u00e9pisode.\n\nArr\u00eater ou red\u00e9marrer Kima ne coupe plus brutalement l'analyse audio : les titres en cours ont quelques secondes pour se terminer et les autres retournent directement dans la file.\n\nLe backend re\u00e7oit la mise \u00e0 jour de s\u00e9curit\u00e9 axios 1.23.0."
            }
        }
    },
    // release-candidate:1.48.12
    "1.48.12": {
        "titles": {
            "Kima Hub 1.48.12 \u2014 the server keeps watch over a speaker that is casting": "Kima Hub 1.48.12 \u2014 le serveur surveille une enceinte en cours de diffusion"
        },
        "summaries": {
            "A cast goes on with the next song when the speaker gives up on a song or falls silent without saying so.": "La diffusion passe au titre suivant quand l'enceinte abandonne un titre ou se tait sans le signaler."
        },
        "items": {
            "fork.14812.castwatch": {
                "title": "La diffusion continue quand l'enceinte s'arr\u00eate d'elle-m\u00eame",
                "summary": "Kima v\u00e9rifie l'enceinte toutes les dix secondes et intervient quand elle reste \u00e0 l'arr\u00eat.",
                "body": "Pendant la diffusion, une enceinte pouvait s'arr\u00eater sur un titre sans passer au suivant, jusqu'\u00e0 ce que vous repreniez votre t\u00e9l\u00e9phone. Le serveur de Kima ne r\u00e9agissait qu'\u00e0 ce que l'enceinte signalait d'elle-m\u00eame, et une enceinte ne signale pas toujours qu'elle s'est arr\u00eat\u00e9e.\n\n\u00c0 partir de cette version, le serveur demande \u00e0 l'enceinte toutes les dix secondes ce qu'elle fait. Si l'enceinte reste \u00e0 l'arr\u00eat alors qu'il reste des titres, elle re\u00e7oit le titre suivant. Si l'enceinte abandonne un titre, la playlist continue avec le suivant ; un titre interrompu en cours de lecture reprend \u00e0 partir de cette seconde. Apr\u00e8s trois titres de suite impossibles \u00e0 lire, la diffusion s'arr\u00eate.\n\nLe journal du serveur indique d\u00e9sormais pourquoi une enceinte s'est arr\u00eat\u00e9e."
            }
        }
    },
    // release-candidate:1.48.11
    "1.48.11": {
        "titles": {
            "Kima Hub 1.48.11 \u2014 casting plays on when the connection to the speaker drops": "Kima Hub 1.48.11 \u2014 la diffusion continue quand la connexion \u00e0 l'enceinte est interrompue"
        },
        "summaries": {
            "A playlist that is cast to a speaker no longer stops after a while when the connection between Kima and the speaker drops for a moment.": "Une playlist diffus\u00e9e sur une enceinte ne s'arr\u00eate plus au bout d'un moment quand la connexion entre Kima et l'enceinte est bri\u00e8vement interrompue."
        },
        "items": {
            "fork.14811.castreconnect": {
                "title": "La diffusion ne s'arr\u00eate plus au bout d'un moment",
                "summary": "Kima se reconnecte \u00e0 l'enceinte quand la connexion est interrompue, et la playlist continue.",
                "body": "Le serveur de Kima lit lui-m\u00eame sur l'enceinte et lui donne la playlist quelques titres \u00e0 la fois. Quand la connexion entre le serveur et l'enceinte \u00e9tait bri\u00e8vement interrompue, le serveur abandonnait. L'enceinte lisait les titres qu'elle avait encore, puis se taisait, jusqu'\u00e0 ce que vous repreniez votre t\u00e9l\u00e9phone pour relancer.\n\n\u00c0 partir de cette version, le serveur se reconnecte \u00e0 l'enceinte et poursuit ce qui est en cours de lecture. Si l'enceinte a d\u00e9j\u00e0 lu tous ses titres, elle re\u00e7oit la playlist \u00e0 partir du titre suivant.\n\nUne enceinte que vous \u00e9teignez pendant la diffusion reste affich\u00e9e comme en diffusion pendant deux minutes au plus."
            }
        }
    },
    // release-candidate:1.48.10
    "1.48.10": {
        "titles": {
            "Kima Hub 1.48.10 \u2014 an older image no longer runs on a newer database": "Kima Hub 1.48.10 \u2014 une image plus ancienne ne tourne plus sur une base de donn\u00e9es plus r\u00e9cente"
        },
        "summaries": {
            "An image now refuses to start on a database that a newer version has already updated, and the image tag latest follows the newest stable version.": "Une image refuse d\u00e9sormais de d\u00e9marrer sur une base de donn\u00e9es qu'une version plus r\u00e9cente a d\u00e9j\u00e0 mise \u00e0 jour, et le tag d'image latest suit la derni\u00e8re version stable."
        },
        "items": {
            "fork.14810.newerdb": {
                "title": "Protection contre le retour \u00e0 une version plus ancienne",
                "summary": "Une image plus ancienne s'arr\u00eate au d\u00e9marrage au lieu de tourner sur une base de donn\u00e9es plus r\u00e9cente.",
                "body": "Quand une version plus r\u00e9cente de Kima a mis \u00e0 jour la base de donn\u00e9es, une version plus ancienne ne peut pas fonctionner avec elle. Jusqu'ici, une telle image d\u00e9marrait quand m\u00eame. L'installation semblait alors vide, et les applications associ\u00e9es abandonnaient leur association.\n\n\u00c0 partir de cette version, l'image le v\u00e9rifie d'abord. Si la base de donn\u00e9es est plus r\u00e9cente que l'image, elle s'arr\u00eate, le signale dans le journal du conteneur et ne modifie rien. Remettez le tag d'image sur la version que vous utilisiez, ou sur une plus r\u00e9cente, et Kima d\u00e9marre comme avant."
            },
            "fork.14810.latest": {
                "title": "Le tag latest suit la derni\u00e8re version",
                "summary": "ghcr.io/oxygengs/kima-hub:latest pointe d\u00e9sormais vers la derni\u00e8re version stable.",
                "body": "Le tag d'image latest \u00e9tait rest\u00e9 sur la version 1.10.0. \u00c0 partir de cette version, il suit chaque version stable, de sorte qu'un pull suffit pour mettre \u00e0 jour.\n\nUn tag num\u00e9rot\u00e9 comme v1.48.10 maintient toujours une installation sur la version choisie. Faites une sauvegarde du volume de donn\u00e9es avant de mettre \u00e0 jour."
            }
        }
    },
    // release-candidate:1.48.9
    "1.48.9": {
        "titles": {
            "Kima Hub 1.48.9 \u2014 Debian security update in the image": "Kima Hub 1.48.9 \u2014 Mise \u00e0 jour de s\u00e9curit\u00e9 Debian dans l'image"
        },
        "summaries": {
            "The image now carries a Debian security update for the packages that manage system accounts. Nothing changes in how Kima works.": "L'image contient maintenant une mise \u00e0 jour de s\u00e9curit\u00e9 Debian pour les paquets qui g\u00e8rent les comptes du syst\u00e8me. Le fonctionnement de Kima ne change pas."
        },
        "items": {
            "fork.1489.debian": {
                "title": "Mise \u00e0 jour de s\u00e9curit\u00e9 Debian",
                "summary": "L'image contient le dernier correctif Debian pour les outils de comptes du syst\u00e8me.",
                "body": "Debian a publi\u00e9 un correctif pour un d\u00e9faut dans les paquets qui g\u00e8rent les comptes du syst\u00e8me lui-m\u00eame (passwd et login.defs, CVE-2026-150246). L'image de la version 1.48.8 a \u00e9t\u00e9 construite avant ce correctif. Cette version le contient.\n\nKima lui-m\u00eame est identique \u00e0 la version 1.48.8. Mettez \u00e0 jour comme d'habitude ; votre biblioth\u00e8que et vos param\u00e8tres restent tels quels."
            }
        }
    },
    // release-candidate:1.48.8
    "1.48.8": {
        "titles": {
            "Kima Hub 1.48.8 \u2014 Shuffle and repeat on a speaker, and your AcoustID key": "Kima Hub 1.48.8 \u2014 Lecture al\u00e9atoire et r\u00e9p\u00e9tition sur une enceinte, et votre cl\u00e9 AcoustID"
        },
        "summaries": {
            "While you cast, shuffle, repeat and changes to the queue now reach the speaker. Settings has a new field for your own AcoustID key, which AcoustID asks for from 1 January 2027.": "Pendant la diffusion, la lecture al\u00e9atoire, la r\u00e9p\u00e9tition et les changements de la file d'attente arrivent maintenant \u00e0 l'enceinte. Les param\u00e8tres ont un nouveau champ pour votre propre cl\u00e9 AcoustID, qu'AcoustID demande \u00e0 partir du 1er janvier 2027."
        },
        "items": {
            "fork.1488.cast": {
                "title": "Lecture al\u00e9atoire, r\u00e9p\u00e9tition et file d'attente sur une enceinte",
                "summary": "Ce que vous changez dans le lecteur pendant la diffusion arrive maintenant \u00e0 l'enceinte.",
                "body": "Pendant la diffusion, l'enceinte ne jouait que la liste re\u00e7ue au d\u00e9part. Elle suit d\u00e9sormais le lecteur de votre navigateur : activez ou d\u00e9sactivez la lecture al\u00e9atoire, choisissez la r\u00e9p\u00e9tition ou ajoutez un titre \u00e0 la file d'attente, et l'enceinte fait de m\u00eame. Le titre en cours continue.\n\nL'application Android recevra cela dans une version ult\u00e9rieure de l'application."
            },
            "fork.1488.acoustid": {
                "title": "Votre propre cl\u00e9 AcoustID",
                "summary": "AcoustID demande votre propre cl\u00e9 \u00e0 partir du 1er janvier 2027. Vous pouvez d\u00e9j\u00e0 la saisir.",
                "body": "Kima reconna\u00eet les titres \u00e0 leur son gr\u00e2ce \u00e0 AcoustID. \u00c0 partir du 1er janvier 2027, AcoustID ne r\u00e9pond que si votre propre cl\u00e9 utilisateur est envoy\u00e9e. La cl\u00e9 est gratuite : connectez-vous sur acoustid.org et copiez-la depuis la page de votre compte.\n\nUn administrateur la saisit dans Param\u00e8tres, Artwork, dans le champ Cl\u00e9 utilisateur AcoustID. Sans cl\u00e9, la reconnaissance des titres \u00e0 leur son s'arr\u00eate \u00e0 cette date ; tout le reste continue de fonctionner."
            }
        }
    },
    // release-candidate:1.48.7
    "1.48.7": {
        "titles": {
            "Kima Hub 1.48.7 \u2014 Previous works on a speaker": "Kima Hub 1.48.7 \u2014 Pr\u00e9c\u00e9dent fonctionne sur une enceinte"
        },
        "summaries": {
            "While you cast, Previous goes to the song before the one you started with, and picking two lists quickly no longer restarts the speaker with the wrong one.": "Pendant la diffusion, Pr\u00e9c\u00e9dent revient au titre situ\u00e9 avant celui par lequel vous avez commenc\u00e9, et choisir deux listes coup sur coup ne relance plus l'enceinte avec la mauvaise."
        },
        "items": {
            "fork.1487.cast": {
                "title": "Pr\u00e9c\u00e9dent fonctionne sur une enceinte",
                "summary": "Pr\u00e9c\u00e9dent atteint le titre situ\u00e9 avant celui par lequel la diffusion a commenc\u00e9.",
                "body": "Quand vous lanciez la diffusion au milieu d'une liste, Pr\u00e9c\u00e9dent ne faisait que relancer le m\u00eame titre. Pr\u00e9c\u00e9dent revient d\u00e9sormais au titre d'avant, et la liste continue \u00e0 partir de l\u00e0.\n\nQuand vous choisissiez deux listes coup sur coup pendant la diffusion, l'enceinte s'arr\u00eatait puis red\u00e9marrait avec la premi\u00e8re des deux. Elle continue d\u00e9sormais de jouer et prend la liste choisie en dernier."
            }
        }
    },
    // release-candidate:1.48.6
    "1.48.6": {
        "titles": {
            "Kima Hub 1.48.6 \u2014 An imported playlist is there at once": "Kima Hub 1.48.6 \u2014 Une playlist import\u00e9e est l\u00e0 tout de suite"
        },
        "summaries": {
            "A playlist you import by link appears as soon as the import starts, with the songs you already have, and fills up while the missing songs download.": "Une playlist import\u00e9e par lien appara\u00eet d\u00e8s le d\u00e9but de l'import, avec les titres que vous avez d\u00e9j\u00e0, et se compl\u00e8te pendant le t\u00e9l\u00e9chargement des titres manquants."
        },
        "items": {
            "fork.1486.import": {
                "title": "Une playlist import\u00e9e est l\u00e0 tout de suite",
                "summary": "La playlist appara\u00eet au d\u00e9but de l'import et se compl\u00e8te pendant les t\u00e9l\u00e9chargements.",
                "body": "Une playlist import\u00e9e n'apparaissait qu'apr\u00e8s le t\u00e9l\u00e9chargement du dernier titre manquant. Pour une longue liste, cela pouvait prendre longtemps.\n\nLa playlist appara\u00eet d\u00e9sormais d\u00e8s le d\u00e9but de l'import. Les titres que vous avez d\u00e9j\u00e0 y figurent tout de suite. Les titres encore \u00e0 venir sont affich\u00e9s en attente, \u00e0 leur place dans la liste, et prennent cette place d\u00e8s que leur t\u00e9l\u00e9chargement est termin\u00e9.\n\nVous recevez une seule notification quand l'import est termin\u00e9. Si vous annulez un import, la playlist est conserv\u00e9e lorsqu'elle contient d\u00e9j\u00e0 des titres."
            }
        }
    },
    // release-candidate:1.48.5
    "1.48.5": {
        "titles": {
            "Kima Hub 1.48.5 \u2014 Casting: the right volume, and another playlist plays on": "Kima Hub 1.48.5 \u2014 Diffusion : le bon volume, et une autre playlist continue"
        },
        "summaries": {
            "While casting, the volume slider shows the speaker's real volume instead of full, and picking another playlist plays on the same speaker instead of ending the cast.": "Pendant la diffusion, le curseur de volume affiche le volume r\u00e9el de l'enceinte au lieu du maximum, et choisir une autre playlist continue sur la m\u00eame enceinte au lieu d'arr\u00eater la diffusion."
        },
        "items": {
            "fork.1485.fixes": {
                "title": "Diffusion : le bon volume, et une autre playlist continue",
                "summary": "Le curseur de volume montre ce que fait r\u00e9ellement l'enceinte, et une autre playlist n'arr\u00eate plus la diffusion.",
                "body": "Pendant la diffusion, le curseur de volume \u00e9tait toujours au maximum, quel que soit le volume de l'enceinte. Il affiche d\u00e9sormais le volume r\u00e9el de l'enceinte, dans l'application web et dans l'application Android.\n\nChoisir une autre playlist ou un autre album pendant la diffusion obligeait \u00e0 res\u00e9lectionner l'enceinte : la diffusion s'arr\u00eatait. L'enceinte re\u00e7oit d\u00e9sormais les nouveaux titres tout en continuant \u00e0 jouer.\n\nL'application Android 0.7.2-beta.1 va de pair : pendant la diffusion, les touches de volume du t\u00e9l\u00e9phone r\u00e8glent le volume de l'enceinte, et la notification et l'\u00e9cran de verrouillage affichent ce que joue l'enceinte."
            }
        }
    },
    // release-candidate:1.48.4
    "1.48.4": {
        "titles": {
            "Kima Hub 1.48.4 \u2014 Large files, podcast feeds and safer defaults": "Kima Hub 1.48.4 \u2014 Gros fichiers, flux de podcasts et r\u00e9glages par d\u00e9faut plus s\u00fbrs"
        },
        "summaries": {
            "Songs over 2 GiB now appear in your library, a podcast feed with a wrong figure no longer loses new episodes, and a server fault no longer counts as a wrong password.": "Les titres de plus de 2 Gio apparaissent d\u00e9sormais dans votre biblioth\u00e8que, un flux de podcast contenant une valeur erron\u00e9e ne perd plus de nouveaux \u00e9pisodes, et une erreur du serveur ne compte plus comme un mauvais mot de passe."
        },
        "items": {
            "fork.1484.fixes": {
                "title": "Gros fichiers, flux de podcasts et r\u00e9glages par d\u00e9faut plus s\u00fbrs",
                "summary": "Les tr\u00e8s gros titres sont ajout\u00e9s, les flux de podcasts contenant une valeur erron\u00e9e livrent toujours leurs nouveaux \u00e9pisodes, et la connexion et les r\u00e9glages par d\u00e9faut sont plus s\u00fbrs.",
                "body": "Un fichier musical de plus de 2 Gio, comme un long WAV ou DSF haute r\u00e9solution, \u00e9tait signal\u00e9 comme erreur d'analyse et n'apparaissait jamais ; il est d\u00e9sormais ajout\u00e9 lors de la prochaine analyse de la biblioth\u00e8que. Le premier d\u00e9marrage apr\u00e8s cette mise \u00e0 jour modifie la fa\u00e7on dont les tailles de fichiers sont enregistr\u00e9es, ce qui peut prendre un moment sur une grande biblioth\u00e8que.\n\nUn flux de podcast qui indique une taille, une dur\u00e9e, un num\u00e9ro d'\u00e9pisode ou une date erron\u00e9s n'emp\u00eache plus l'enregistrement des nouveaux \u00e9pisodes de cette \u00e9mission ; la valeur erron\u00e9e est consid\u00e9r\u00e9e comme inconnue.\n\nUne erreur du serveur pendant la v\u00e9rification de votre mot de passe, sur le web ou dans une application Subsonic, ne compte plus parmi les 20 tentatives erron\u00e9es qui bloquent un compte pendant 15 minutes.\n\nPour les administrateurs : un r\u00e9glage ALLOWED_ORIGINS vide est d\u00e9sormais consid\u00e9r\u00e9 comme non d\u00e9fini au lieu de refuser toutes les pages, et l'exemple docker-compose.yml n'expose plus Postgres et Redis \u00e0 tout le r\u00e9seau."
            }
        }
    },
    // release-candidate:1.48.3
    "1.48.3": {
        "titles": {
            "Kima Hub 1.48.3 \u2014 Clearer enrichment failures": "Kima Hub 1.48.3 \u2014 Des \u00e9checs d'enrichissement plus clairs"
        },
        "summaries": {
            "The failures under Library enrichment say what went wrong in words, in your language, and a song AcoustID refuses is no longer asked again and again.": "Les \u00e9checs sous Enrichissement de la biblioth\u00e8que disent en mots et dans votre langue ce qui s'est mal pass\u00e9, et un titre refus\u00e9 par AcoustID n'est plus redemand\u00e9 sans cesse."
        },
        "items": {
            "fork.1483.failures": {
                "title": "Des \u00e9checs d'enrichissement plus clairs",
                "summary": "La liste des \u00e9checs dans les Param\u00e8tres dit en mots pourquoi quelque chose a \u00e9chou\u00e9, et une requ\u00eate refus\u00e9e par AcoustID est close au lieu d'\u00eatre r\u00e9essay\u00e9e ind\u00e9finiment.",
                "body": "Sous Param\u00e8tres \u2192 Enrichissement de la biblioth\u00e8que, la liste des \u00e9checs affichait des codes comme INCONCLUSIVE et, pour les titres qu'AcoustID refusait de rechercher, seulement le nombre 400. Le code s'affiche d\u00e9sormais en mots dans votre langue (par exemple \u00ab Sera r\u00e9essay\u00e9 \u00bb ou \u00ab Fichier endommag\u00e9 \u00bb), et pour un titre refus\u00e9 par AcoustID figure maintenant la raison donn\u00e9e par AcoustID, comme une empreinte invalide. Un tel titre \u00e9tait redemand\u00e9 \u00e0 chaque nouvel essai, avec la m\u00eame r\u00e9ponse ; il est d\u00e9sormais clos tout de suite, et \u00ab Relancer ce qui a \u00e9chou\u00e9 \u00bb le redemande une fois. Le bouton qui ouvre la liste se lit maintenant naturellement dans chaque langue. Les titres dont le fichier est introuvable disparaissent de la liste d\u00e8s qu'une analyse de la biblioth\u00e8que a constat\u00e9 que le fichier n'existe plus."
            }
        }
    },
    // release-candidate:1.48.2
    "1.48.2": {
        "titles": {
            "Kima Hub 1.48.2 \u2014 The vibe map no longer waits for ever": "Kima Hub 1.48.2 \u2014 La carte des vibes n'attend plus ind\u00e9finiment"
        },
        "summaries": {
            "The vibe map could keep saying it was charting your library for days, a few dozen tracks short of the total. It now waits only for analysis the server is still going to do.": "La carte des vibes pouvait indiquer pendant des jours qu'elle cartographiait votre biblioth\u00e8que, \u00e0 quelques dizaines de titres du total. Elle n'attend d\u00e9sormais que les analyses que le serveur va r\u00e9ellement faire."
        },
        "items": {
            "fork.1482.vibemap": {
                "title": "La carte des vibes n'attend plus des titres qui ne seront pas analys\u00e9s",
                "summary": "Les titres dont le fichier a disparu, et les vecteurs sonores dont l'analyse a \u00e9chou\u00e9, bloquaient la carte avec un compteur qui n'atteignait jamais le total. Ce n'est plus le cas.",
                "body": "La carte des vibes est dessin\u00e9e d\u00e8s que chaque titre analysable a \u00e9t\u00e9 analys\u00e9. Elle comptait aussi deux sortes de titres auxquels le serveur ne revient jamais de lui-m\u00eame : un titre dont le fichier n'est plus dans la biblioth\u00e8que, et le vecteur sonore d'un titre dont l'analyse a \u00e9chou\u00e9. S'il y en avait un dans la biblioth\u00e8que, la page affichait \u00ab 8 213 titres sur 8 250 analys\u00e9s \u00bb et n'avan\u00e7ait plus. La carte n'attend plus que le travail que le serveur va encore faire. Un titre laiss\u00e9 de c\u00f4t\u00e9 appara\u00eet sur la carte d\u00e8s que son fichier revient ou que son analyse r\u00e9ussit. Vous n'avez rien \u00e0 faire : la carte est dessin\u00e9e quelques minutes apr\u00e8s la mise \u00e0 jour."
            }
        }
    },
    // release-candidate:1.48.1
    "1.48.1": {
        "titles": {
            "Kima Hub 1.48.1 \u2014 A library scan and the daily cleanup no longer collide": "Kima Hub 1.48.1 \u2014 L'analyse de la biblioth\u00e8que et le nettoyage quotidien ne se g\u00eanent plus"
        },
        "summaries": {
            "A song could be left out of a library scan, or an album dropped from the library until the next scan, when the scan ran at the same moment as the cleanup of artists without albums. That can no longer happen.": "Un titre pouvait \u00eatre laiss\u00e9 de c\u00f4t\u00e9 lors d'une analyse de la biblioth\u00e8que, ou un album pouvait dispara\u00eetre de la biblioth\u00e8que jusqu'\u00e0 l'analyse suivante, quand l'analyse tournait au m\u00eame moment que le nettoyage des artistes sans album. Cela ne peut plus arriver."
        },
        "items": {
            "fork.1481.scanrace": {
                "title": "L'analyse et le nettoyage ne se g\u00eanent plus",
                "summary": "Le premier album d'un nouvel artiste pouvait \u00eatre perdu quand le nettoyage des artistes sans album tournait \u00e0 l'instant pr\u00e9cis o\u00f9 une analyse l'ajoutait. Le nettoyage attend d\u00e9sormais l'analyse, et l'analyse r\u00e9essaie un fichier.",
                "body": "Peu apr\u00e8s le d\u00e9marrage du serveur, une fois par jour et \u00e0 la fin de chaque analyse, Kima Hub supprime les artistes qui n'ont aucun album. Une analyse ajoute d'abord le nouvel artiste, puis son album un instant plus tard. Quand le nettoyage tombait exactement entre les deux, l'analyse signalait une erreur de base de donn\u00e9es pour ce titre et le laissait de c\u00f4t\u00e9 jusqu'\u00e0 l'analyse suivante ; une fraction de seconde plus tard, le nettoyage pouvait retirer l'album tout juste ajout\u00e9, l\u00e0 aussi jusqu'\u00e0 l'analyse suivante. Vos fichiers musicaux n'ont jamais \u00e9t\u00e9 touch\u00e9s. Le nettoyage v\u00e9rifie et supprime d\u00e9sormais en une seule \u00e9tape qui attend une analyse en cours d'\u00e9criture, et une analyse qui ne trouve plus son artiste traite le fichier une seconde fois. Vous n'avez rien \u00e0 faire ; un titre laiss\u00e9 de c\u00f4t\u00e9 revient \u00e0 l'analyse suivante."
            }
        }
    },
    // release-candidate:1.48.0
    "1.48.0": {
        "titles": {
            "Kima Hub 1.48.0 \u2014 Administrator rights for a linked computer": "Kima Hub 1.48.0 \u2014 Droits d\u2019administrateur pour un ordinateur associ\u00e9"
        },
        "summaries": {
            "An administrator who links the Kima Hub desktop app can now give that computer administrator rights. Phones stay without them, and nothing changes unless you choose it.": "Un administrateur qui associe l\u2019application de bureau Kima Hub peut d\u00e9sormais donner \u00e0 cet ordinateur les droits d\u2019administrateur. Les t\u00e9l\u00e9phones restent sans, et rien ne change tant que vous ne le choisissez pas."
        },
        "items": {
            "fork.1480.admin": {
                "title": "Donner les droits d\u2019administrateur \u00e0 un ordinateur associ\u00e9",
                "summary": "Quand vous approuvez l\u2019association de l\u2019application de bureau en tant qu\u2019administrateur, un interrupteur permet \u00e0 cet ordinateur de g\u00e9rer le serveur. Il est d\u00e9sactiv\u00e9 par d\u00e9faut.",
                "body": "Jusqu\u2019ici, une application install\u00e9e ne pouvait jamais g\u00e9rer le serveur, m\u00eame si votre compte est administrateur. Pour l\u2019application de bureau Kima Hub, vous pouvez maintenant en d\u00e9cider autrement : quand vous approuvez son association dans Param\u00e8tres \u2192 Applications externes, un interrupteur donne \u00e0 cet ordinateur les droits d\u2019administrateur. Toute personne pouvant utiliser l\u2019application sur cet ordinateur pourra alors g\u00e9rer le serveur ; l\u2019interrupteur est donc d\u00e9sactiv\u00e9 par d\u00e9faut. Il n\u2019est jamais propos\u00e9 pour un t\u00e9l\u00e9phone ni \u00e0 un utilisateur standard, et une application ne peut pas le demander elle-m\u00eame. Un ordinateur qui a ces droits est signal\u00e9 dans la liste des appareils associ\u00e9s ; retirez-le de cette liste pour lui retirer les droits. Un ordinateur d\u00e9j\u00e0 associ\u00e9 doit se d\u00e9connecter et \u00eatre associ\u00e9 de nouveau. Il faut l\u2019application de bureau 0.3.0-beta.1."
            },
            "fork.1480.pairing": {
                "title": "Une approbation vaut pour l\u2019appareil que vous avez vu",
                "summary": "L\u2019approbation d\u2019une association d\u00e9signe maintenant l\u2019appareil par son num\u00e9ro d\u2019association. Si un autre appareil a pris sa place, rien n\u2019est approuv\u00e9.",
                "body": "La page o\u00f9 vous approuvez un nouvel appareil affiche son nom et un court num\u00e9ro que l\u2019appareil affiche aussi. L\u2019approbation contient maintenant ce num\u00e9ro. Si l\u2019appareil que vous regardiez est parti et qu\u2019un autre attend \u00e0 sa place, le serveur n\u2019approuve rien et la page indique qu\u2019un autre appareil est en attente."
            }
        }
    },
    // release-candidate:1.47.0
    "1.47.0": {
        "titles": {
            "Kima Hub 1.47.0 \u2014 Play on a speaker from the Android app": "Kima Hub 1.47.0 \u2014 Lire sur une enceinte depuis l\u2019application Android"
        },
        "summaries": {
            "The server now gives the Android app what it needs to play on a Cast speaker and to control it. Casting from the web app works as before.": "Le serveur fournit d\u00e9sormais \u00e0 l\u2019application Android ce qu\u2019il lui faut pour lire sur une enceinte Cast et la commander. La diffusion depuis l\u2019application web fonctionne comme avant."
        },
        "items": {
            "fork.1470.apps": {
                "title": "Android Auto, un widget et des enceintes dans l\u2019application Android",
                "summary": "La prochaine version de test de l\u2019application Android fonctionne en voiture, propose un widget pour l\u2019\u00e9cran d\u2019accueil et peut lire sur une enceinte Cast. La lecture sur une enceinte a besoin de cette version du serveur.",
                "body": "La nouvelle version de test de l\u2019application Kima Hub pour Android (android-v0.5.0-beta.1, sur la page des versions du projet) affiche votre biblioth\u00e8que dans Android Auto, avec la recherche vocale. Elle ajoute un widget pour l\u2019\u00e9cran d\u2019accueil, une tuile dans les r\u00e9glages rapides et des raccourcis sur l\u2019ic\u00f4ne de l\u2019application. Elle peut aussi confier la musique \u00e0 une enceinte Cast de votre r\u00e9seau, la commander et reprendre la musique sur le t\u00e9l\u00e9phone. Comme dans l\u2019application web, c\u2019est le serveur qui lit sur l\u2019enceinte : la musique continue quand le t\u00e9l\u00e9phone se met en veille. La voiture et le widget fonctionnent avec n\u2019importe quel serveur ; le bouton d\u2019enceinte n\u2019appara\u00eet que si le serveur ex\u00e9cute cette version ou une version ult\u00e9rieure."
            },
            "fork.1470.cast": {
                "title": "Des r\u00e9ponses plus claires quand la diffusion \u00e9choue",
                "summary": "Quand une enceinte est injoignable ou ne peut pas lire, le serveur indique maintenant de quelle raison il s\u2019agit, pour qu\u2019une application puisse l\u2019expliquer dans votre langue.",
                "body": "Chaque refus de d\u00e9marrer ou de commander une diffusion porte maintenant un code court \u00e0 c\u00f4t\u00e9 de sa phrase : l\u2019enceinte a disparu, l\u2019enceinte est injoignable, rien dans la file d\u2019attente ne peut \u00eatre lu sur une enceinte, etc. Un d\u00e9placement ou un changement de volume sans valeur est refus\u00e9 au lieu d\u2019\u00eatre devin\u00e9. La diffusion depuis l\u2019application web fonctionne comme avant."
            }
        }
    },
    // release-candidate:1.46.0
    "1.46.0": {
        "titles": {
            "Kima Hub 1.46.0 \u2014 Podcasts, audiobooks and more, in the Android app": "Kima Hub 1.46.0 \u2014 Podcasts, livres audio et plus encore, dans l\u2019application Android"
        },
        "summaries": {
            "The server now gives the Android app what it needs for podcasts, audiobooks, notifications, search by sound, Discover Weekly and Release Radar. Nothing changes in the web app.": "Le serveur fournit d\u00e9sormais \u00e0 l\u2019application Android ce qu\u2019il lui faut pour les podcasts, les livres audio, les notifications, la recherche par le son, Discover Weekly et Release Radar. Rien ne change dans l\u2019application web."
        },
        "items": {
            "fork.1460.apps": {
                "title": "Podcasts, livres audio et plus encore dans l\u2019application Android",
                "summary": "La prochaine version de test de l\u2019application Android lit les podcasts et les livres audio et affiche vos notifications, Discover Weekly et Release Radar. Elle a besoin de cette version du serveur.",
                "body": "La nouvelle version de test de l\u2019application Kima Hub pour Android (android-v0.4.0-beta.1, sur la page des versions du projet) apporte le reste de Kima sur le t\u00e9l\u00e9phone : des podcasts avec des \u00e9pisodes \u00e0 garder hors ligne, des livres audio avec leurs chapitres, une vitesse de lecture et des boutons de saut pour les contenus parl\u00e9s, vos notifications, la recherche par le son, Discover Weekly et Release Radar. L\u2019endroit o\u00f9 vous vous \u00eates arr\u00eat\u00e9 dans un \u00e9pisode ou un livre est partag\u00e9 avec l\u2019application web. Ces parties n\u2019apparaissent dans l\u2019application que si le serveur ex\u00e9cute cette version ou une version ult\u00e9rieure ; avec un serveur plus ancien, l\u2019application fonctionne comme avant."
            },
            "fork.1460.podcasts": {
                "title": "La progression des podcasts est v\u00e9rifi\u00e9e avant d\u2019\u00eatre enregistr\u00e9e",
                "summary": "Le serveur n\u2019enregistre plus de position d\u2019\u00e9coute pour un \u00e9pisode qui n\u2019existe pas ou une \u00e9mission que vous ne suivez pas.",
                "body": "Quand un lecteur enregistre o\u00f9 vous en \u00eates dans un \u00e9pisode de podcast, le serveur v\u00e9rifie maintenant que la position est un vrai nombre et que l\u2019\u00e9pisode appartient \u00e0 une \u00e9mission que vous suivez. L\u2019\u00e9coute dans l\u2019application web fonctionne comme avant. Une seule chose change : une position qui arrive apr\u00e8s que vous avez cess\u00e9 de suivre l\u2019\u00e9mission n\u2019est plus conserv\u00e9e."
            }
        }
    },
    // release-candidate:1.45.0
    "1.45.0": {
        "titles": {
            "Kima Hub 1.45.0 \u2014 Music for offline, in the Android app": "Kima Hub 1.45.0 \u2014 De la musique hors ligne, dans l\u2019application Android"
        },
        "summaries": {
            "The Android app can keep albums, playlists and tracks on the phone and play them without a connection; an administrator decides who may. Installed apps never get administrator rights, and the vibe map appears sooner.": "L\u2019application Android peut garder des albums, des playlists et des titres sur le t\u00e9l\u00e9phone et les lire sans connexion ; un administrateur d\u00e9cide qui en a le droit. Les applications install\u00e9es n\u2019obtiennent jamais les droits d\u2019administrateur, et la carte des ambiances appara\u00eet plus t\u00f4t."
        },
        "items": {
            "fork.1450.offline": {
                "title": "Garder de la musique hors ligne dans l\u2019application Android",
                "summary": "L\u2019application Android t\u00e9l\u00e9charge de la musique et la lit sans connexion. Un nouvel interrupteur d\u00e9cide qui en a le droit.",
                "body": "La nouvelle version de test de l\u2019application Kima Hub pour Android (android-v0.3.0-beta.1, sur la page des versions du projet) peut garder des albums, des playlists et des titres sur le t\u00e9l\u00e9phone et les lire sans connexion. Les favoris et les \u00e9coutes faits hors ligne sont envoy\u00e9s plus tard, et une \u00e9coute est enregistr\u00e9e au moment o\u00f9 vous avez \u00e9cout\u00e9. Param\u00e8tres \u2192 Gestion des utilisateurs propose un troisi\u00e8me interrupteur par personne, \u00ab Garder la musique hors ligne \u00bb, activ\u00e9 par d\u00e9faut. D\u00e9sactivez-le et l\u2019application de cette personne supprime ses t\u00e9l\u00e9chargements d\u00e8s qu\u2019elle joint de nouveau le serveur. Le serveur ne peut pas contr\u00f4ler un t\u00e9l\u00e9phone : voyez cet interrupteur comme un accord que l\u2019application respecte, pas comme un verrou."
            },
            "fork.1450.appkeys": {
                "title": "Les applications install\u00e9es ne sont jamais administratrices",
                "summary": "Une application de t\u00e9l\u00e9phone ou de bureau associ\u00e9e au compte d\u2019un administrateur peut \u00e9couter, mais pas g\u00e9rer le serveur.",
                "body": "Quand une application s\u2019associe \u00e0 votre compte avec un code, elle re\u00e7oit sa propre cl\u00e9. Une telle cl\u00e9 n\u2019a d\u00e9sormais jamais les droits d\u2019administrateur, m\u00eame si le compte est administrateur : un t\u00e9l\u00e9phone perdu ne permet pas de g\u00e9rer les utilisateurs ni de modifier les r\u00e9glages du serveur. Tout ce que vous faites pour vous-m\u00eame dans l\u2019application continue de fonctionner. Les cl\u00e9s que vous cr\u00e9ez vous-m\u00eame dans les Param\u00e8tres ne changent pas, l\u2019application web non plus. La liste des appareils indique \u00ab Sans droits d\u2019administrateur \u00bb \u00e0 c\u00f4t\u00e9 d\u2019une telle cl\u00e9."
            },
            "fork.1450.vibe": {
                "title": "La carte des ambiances appara\u00eet plus t\u00f4t",
                "summary": "La carte n\u2019attend plus quelques fichiers r\u00e9calcitrants et montre o\u00f9 en est l\u2019analyse.",
                "body": "La carte des ambiances attendait que chaque titre soit analys\u00e9 ; quelques fichiers en \u00e9chec r\u00e9p\u00e9t\u00e9 pouvaient donc la retenir pendant des heures. Elle n\u2019attend plus que les titres qui n\u2019ont pas encore \u00e9t\u00e9 essay\u00e9s, et la page indique combien de titres sont analys\u00e9s pendant l\u2019attente. Les titres que vous avez d\u00e9plac\u00e9s ou renomm\u00e9s gardent leur analyse et leur place sur la carte. Dans la barre lat\u00e9rale, l\u2019intitul\u00e9 Playlists ouvre d\u00e9sormais lui-m\u00eame toutes les playlists."
            }
        }
    },
    // release-candidate:1.44.0
    "1.44.0": {
        "titles": {
            "Kima Hub 1.44.0 \u2014 Continue at the same second": "Kima Hub 1.44.0 \u2014 Reprendre \u00e0 la m\u00eame seconde"
        },
        "summaries": {
            "Pause a song on one device and continue it on another at the same second: the web app now saves and reads where you are inside a track. A first test version of the Kima Hub Android app is available.": "Mettez un titre en pause sur un appareil et reprenez-le sur un autre \u00e0 la m\u00eame seconde : l\u2019application web enregistre et lit d\u00e9sormais o\u00f9 vous en \u00eates dans un titre. Une premi\u00e8re version de test de l\u2019application Kima Hub pour Android est disponible."
        },
        "items": {
            "fork.1440.second": {
                "title": "Reprendre \u00e0 la m\u00eame seconde",
                "summary": "L\u2019application web retient o\u00f9 vous en \u00eates dans un titre, d\u2019un appareil \u00e0 l\u2019autre.",
                "body": "L\u2019application web enregistre d\u00e9sormais o\u00f9 vous en \u00eates dans un titre : quand vous mettez en pause, toutes les trente secondes pendant la lecture, et quand vous quittez l\u2019onglet. Ouvrez Kima sur un autre appareil ou rechargez la page, et le titre reprend \u00e0 cette seconde au lieu de recommencer. Une page ouverte mais silencieuse suit en moins de trente secondes ; un appareil en cours de lecture garde sa propre position. L\u2019application Kima Hub pour Android le faisait d\u00e9j\u00e0 : un ordinateur et un t\u00e9l\u00e9phone prennent maintenant le relais l\u2019un de l\u2019autre."
            },
            "fork.1440.android": {
                "title": "L\u2019application Android : une premi\u00e8re version de test",
                "summary": "Une pr\u00e9version sign\u00e9e de l\u2019application Kima Hub pour Android se trouve sur la page des versions du projet.",
                "body": "L\u2019application Kima Hub pour Android s\u2019associe \u00e0 votre propre serveur avec un code QR, lit votre biblioth\u00e8que en arri\u00e8re-plan et partage sa file d\u2019attente avec vos autres appareils. Une premi\u00e8re version de test sign\u00e9e est publi\u00e9e comme pr\u00e9version sur la page des versions GitHub du projet. Elle est encore en test : attendez-vous \u00e0 des imperfections et dites-nous ce que vous constatez. Rien ne change pour l\u2019application web ni pour les applications Subsonic."
            }
        }
    },
    // release-candidate:1.43.0
    "1.43.0": {
        "titles": {
            "Kima Hub 1.43.0 \u2014 Hearts and linked apps": "Kima Hub 1.43.0 \u2014 Des c\u0153urs et des applications associ\u00e9es"
        },
        "summaries": {
            "Like songs with a heart in the web app, link an app to your account with a QR code instead of your password, and see and unlink your devices more easily. The server is also ready for the Kima Hub Android app, which is still being tested.": "Aimez des titres avec un c\u0153ur dans l\u2019application web, associez une application \u00e0 votre compte avec un code QR plut\u00f4t qu\u2019avec votre mot de passe, et voyez et dissociez vos appareils plus facilement. Le serveur est aussi pr\u00eat pour l\u2019application Kima Hub pour Android, encore en test."
        },
        "items": {
            "fork.1430.hearts": {
                "title": "Un c\u0153ur pour vos titres",
                "summary": "Aimez des titres dans les listes d\u2019albums et dans le lecteur.",
                "body": "Les titres ont un c\u0153ur dans les listes d\u2019albums (sur tablette et grand \u00e9cran), dans la barre du lecteur et dans le lecteur plein \u00e9cran. Touchez-le pour aimer un titre, touchez-le encore pour annuler. Ce sont les m\u00eames favoris qu\u2019une application Subsonic comme Symfonium affiche sous forme d\u2019\u00e9toiles : une \u00e9toile l\u00e0-bas est un c\u0153ur ici, et inversement."
            },
            "fork.1430.link": {
                "title": "Associer une application sans mot de passe",
                "summary": "Param\u00e8tres, Applications externes, Associer un appareil : un code QR ou un code \u00e0 usage unique.",
                "body": "La page qui associe une application \u00e0 votre compte a maintenant sa place dans les Param\u00e8tres, sous Applications externes. Elle affiche un code QR et un code \u00e0 usage unique. L\u2019application qui demande \u00e0 \u00eatre associ\u00e9e affiche un nombre, et Kima affiche le m\u00eame nombre avant votre accord : vous savez ainsi que vous approuvez votre propre appareil. L\u2019application re\u00e7oit sa propre cl\u00e9 ; votre mot de passe n\u2019y est jamais enregistr\u00e9."
            },
            "fork.1430.devices": {
                "title": "Reconna\u00eetre et dissocier vos appareils",
                "summary": "La liste des appareils nomme l\u2019application derri\u00e8re chaque cl\u00e9, et un changement de mot de passe peut tout dissocier.",
                "body": "La liste des appareils associ\u00e9s indique quelle application utilise une cl\u00e9, d\u00e8s que cette application s\u2019est connect\u00e9e. Quand vous changez votre mot de passe, vous pouvez cocher \u00ab Dissocier aussi toutes les applications et tous les appareils \u00bb : chaque application et chaque client Subsonic doit alors \u00eatre associ\u00e9 de nouveau. Sans cette case, rien ne change pour eux. Utilisez-la apr\u00e8s la perte d\u2019un t\u00e9l\u00e9phone."
            },
            "fork.1430.android": {
                "title": "Pr\u00eat pour l\u2019application Android",
                "summary": "Le serveur a d\u00e9sormais ce dont l\u2019application Kima Hub pour Android a besoin. L\u2019application elle-m\u00eame n\u2019est pas encore publi\u00e9e.",
                "body": "Une application Kima Hub pour Android est en cours de d\u00e9veloppement et de test : elle s\u2019associe \u00e0 votre propre serveur, lit votre biblioth\u00e8que en arri\u00e8re-plan et partage sa file d\u2019attente avec vos autres appareils. Cette version du serveur contient tout ce qu\u2019il lui faut. L\u2019application n\u2019est pas encore disponible au t\u00e9l\u00e9chargement ; rien ne change pour l\u2019application web ni pour les applications Subsonic."
            }
        }
    },
    // release-candidate:1.42.0
    "1.42.0": {
        "titles": {
            "Kima Hub 1.42.0 \u2014 Cleaner and more reliable": "Kima Hub 1.42.0 \u2014 Plus simple et plus fiable"
        },
        "summaries": {
            "Kima Connect makes way for casting to speakers and TVs, songs that moved on disk play again, and over a hundred bugs across the player, pages, Subsonic and the server are fixed.": "Kima Connect laisse place \u00e0 la diffusion vers les enceintes et t\u00e9l\u00e9viseurs, les morceaux d\u00e9plac\u00e9s se lisent \u00e0 nouveau, et plus d'une centaine de bugs du lecteur, des pages, de Subsonic et du serveur sont corrig\u00e9s."
        },
        "items": {
            "fork.1420.casting": {
                "title": "Lire sur les enceintes et t\u00e9l\u00e9viseurs",
                "summary": "Le bouton Connect est d\u00e9sormais un bouton Cast pour les enceintes et t\u00e9l\u00e9viseurs.",
                "body": "Kima Connect, qui d\u00e9pla\u00e7ait la lecture entre vos propres navigateurs et t\u00e9l\u00e9phones, a \u00e9t\u00e9 retir\u00e9. Le bouton du lecteur ouvre maintenant directement la liste des enceintes : choisissez une enceinte Chromecast, une barre de son ou un t\u00e9l\u00e9viseur et Kima y joue. Pour continuer sur un autre appareil, ouvrez Kima dessus et appuyez sur lecture."
            },
            "fork.1420.moved": {
                "title": "Les morceaux d\u00e9plac\u00e9s se lisent \u00e0 nouveau",
                "summary": "Les morceaux dont le fichier a \u00e9t\u00e9 d\u00e9plac\u00e9 ou renomm\u00e9 se lisent \u00e0 nouveau, avec leurs favoris et playlists.",
                "body": "Quand un fichier \u00e9tait d\u00e9plac\u00e9 ou renomm\u00e9, Kima l'indexait comme un nouveau morceau et gardait l'ancienne entr\u00e9e comme manquante. Les playlists, favoris et l'historique pointaient encore vers l'ancienne entr\u00e9e : ces morceaux ne se lisaient pas et le Docteur de biblioth\u00e8que les comptait comme manquants. Kima relie d\u00e9sormais ces entr\u00e9es au fichier \u00e0 son nouvel emplacement, automatiquement au d\u00e9marrage et apr\u00e8s chaque analyse. Les morceaux vraiment disparus restent indiqu\u00e9s comme manquants."
            },
            "fork.1420.player": {
                "title": "Un lecteur plus stable",
                "summary": "La lecture al\u00e9atoire, la minuterie, la navigation dans un morceau et la progression des livres audio se comportent comme pr\u00e9vu.",
                "body": "La lecture al\u00e9atoire garde son ordre apr\u00e8s un rechargement, la minuterie fonctionne aussi lecteur plein \u00e9cran ferm\u00e9, Suivant fonctionne avec la r\u00e9p\u00e9tition d'un morceau, un clic sur la barre de progression saute une seule fois, et la progression des livres audio et podcasts est enregistr\u00e9e quand vous passez \u00e0 autre chose. Un saut sur un autre appareil ne fait plus rejouer l'ancien morceau ici."
            },
            "fork.1420.apps": {
                "title": "Mieux avec les applis Subsonic",
                "summary": "Les applis comme Symfonium re\u00e7oivent les formats, d\u00e9bits, podcasts et r\u00e9sultats de recherche demand\u00e9s.",
                "body": "Les \u00e9pisodes de podcast se lisent dans les applis Subsonic, le d\u00e9bit demand\u00e9 est respect\u00e9, les r\u00e9sultats de recherche d\u00e9filent sans sauts ni doublons, et les modifications de playlist restent en phase avec l'appli."
            },
            "fork.1420.fixes": {
                "title": "De nombreuses corrections",
                "summary": "Les sessions survivent \u00e0 un red\u00e9marrage du serveur, les pages sont enti\u00e8rement traduites et plusieurs failles de permissions sont ferm\u00e9es.",
                "body": "Vous restez connect\u00e9 quand le serveur red\u00e9marre bri\u00e8vement, le glisser-d\u00e9poser dans les playlists arrive l\u00e0 o\u00f9 vous l\u00e2chez, les dates de sortie ne reculent plus d'un jour, et davantage de textes sont traduits. C\u00f4t\u00e9 serveur, les permissions sont v\u00e9rifi\u00e9es plus strictement, deux personnes configurant Kima en m\u00eame temps ne peuvent plus devenir toutes deux administratrices, et les t\u00e9l\u00e9chargements Discover sont g\u00e9r\u00e9s avec plus de soin."
            }
        }
    },
    // release-candidate:1.41.2
    "1.41.2": {
        "titles": {
            "Kima Hub 1.41.2 \u2014 Casting that just works": "Kima Hub 1.41.2 \u2014 Une diffusion qui marche, tout simplement"
        },
        "summaries": {
            "While Kima plays on a speaker, the song you tap plays there; speakers are also found when you open Kima on your own domain; and player menus open over the side panel.": "Pendant que Kima joue sur une enceinte, le titre touch\u00e9 y joue ; les enceintes sont aussi trouv\u00e9es quand tu ouvres Kima sur ton propre domaine ; et les menus du lecteur s'ouvrent au-dessus du panneau lat\u00e9ral."
        },
        "items": {
            "fork.1412.speaker-play": {
                "title": "Le titre choisi joue sur l'enceinte",
                "summary": "Un titre touch\u00e9 pendant la diffusion joue sur l'enceinte.",
                "body": "Pendant que Kima jouait sur une enceinte, un titre touch\u00e9 d\u00e9marrait sur ton t\u00e9l\u00e9phone ou ordinateur, et l'enceinte continuait l'ancienne file d'attente. D\u00e9sormais, le titre touch\u00e9 et les suivants jouent sur l'enceinte vers laquelle tu diffuses. Lecture, pause, suivant et pr\u00e9c\u00e9dent dans le lecteur habituel contr\u00f4lent aussi l'enceinte. Quand tu arr\u00eates la diffusion, les titres jouent \u00e0 nouveau sur ton appareil. Astuce : si une appli comme Symfonium diffusait aussi vers la m\u00eame enceinte, arr\u00eate d'abord la diffusion l\u00e0-bas."
            },
            "fork.1412.find-anywhere": {
                "title": "Enceintes trouv\u00e9es partout",
                "summary": "Tes enceintes apparaissent aussi quand tu ouvres Kima sur ta propre adresse web.",
                "body": "Quand tu ouvrais Kima sur ta propre adresse web, par exemple via un tunnel ou un proxy, Kima ne savait pas quel r\u00e9seau domestique parcourir et le menu de diffusion restait vide. Kima essaie maintenant aussi les r\u00e9seaux que les box utilisent par d\u00e9faut et retient o\u00f9 il a trouv\u00e9 tes enceintes, pour qu'elles apparaissent sans saisir d'adresse IP."
            },
            "fork.1412.menus": {
                "title": "Menus du lecteur au-dessus du panneau lat\u00e9ral",
                "summary": "Sound Lab et le menu de diffusion s'ouvrent au-dessus du panneau lat\u00e9ral.",
                "body": "Avec le panneau lat\u00e9ral droit ouvert, les menus Sound Lab et diffusion du lecteur s'ouvraient derri\u00e8re. Ils s'ouvrent maintenant au-dessus."
            }
        }
    },
    // release-candidate:1.41.1
    "1.41.1": {
        "titles": {
            "Kima Hub 1.41.1 \u2014 Speakers without setup": "Kima Hub 1.41.1 \u2014 Enceintes sans configuration"
        },
        "summaries": {
            "Kima now finds Chromecast speakers and TVs on your home network by itself: open the cast menu and tap your speaker.": "Kima trouve d\u00e9sormais tout seul les enceintes et t\u00e9l\u00e9viseurs Chromecast de ton r\u00e9seau domestique : ouvre le menu de diffusion et touche ton enceinte."
        },
        "items": {
            "fork.1411.speakers": {
                "title": "Enceintes sans configuration",
                "summary": "Tes enceintes apparaissent toutes seules dans le menu de diffusion.",
                "body": "Ouvre le menu de diffusion \u00e0 c\u00f4t\u00e9 du lecteur : Kima cherche sur le r\u00e9seau domestique de ton t\u00e9l\u00e9phone ou ordinateur et affiche tes enceintes et t\u00e9l\u00e9viseurs Chromecast, barres de son avec Chromecast int\u00e9gr\u00e9 comprises. Touche-en une et la musique y joue. Tu n'as plus besoin d'ajouter une enceinte par son adresse IP ni de modifier le r\u00e9seau Docker ; cette option reste sous Ton enceinte n'appara\u00eet pas ? pour la rare enceinte introuvable."
            }
        }
    },
    // release-candidate:1.41.0
    "1.41.0": {
        "titles": {
            "Kima Hub 1.41.0 \u2014 Play on your speakers": "Kima Hub 1.41.0 \u2014 Lecture sur tes enceintes"
        },
        "summaries": {
            "Kima now plays on Chromecast speakers and TVs from the server, the way Spotify Connect works, and Subsonic apps such as Symfonium see every song in your playlists again.": "Kima joue d\u00e9sormais depuis le serveur sur les enceintes et t\u00e9l\u00e9viseurs Chromecast, comme Spotify Connect, et les applis Subsonic comme Symfonium voient \u00e0 nouveau tous les titres de tes playlists."
        },
        "items": {
            "fork.1410.speakers": {
                "title": "Lecture sur tes enceintes",
                "summary": "Choisis une enceinte ou un t\u00e9l\u00e9viseur dans le menu de diffusion ; le serveur Kima y joue et ton t\u00e9l\u00e9phone sert de t\u00e9l\u00e9commande.",
                "body": "Ouvre le menu de diffusion \u00e0 c\u00f4t\u00e9 du lecteur et choisis un appareil sous Enceintes et t\u00e9l\u00e9viseurs. Ta file d'attente continue l\u00e0-bas \u00e0 partir du titre actuel. Le serveur Kima joue lui-m\u00eame sur l'enceinte : la musique continue quand ton t\u00e9l\u00e9phone se met en veille ou s'\u00e9loigne, et cela fonctionne dans tous les navigateurs, iPhone compris. Pr\u00e9c\u00e9dent, lecture/pause, suivant, d\u00e9placement et volume vont directement \u00e0 l'enceinte, et une barre En lecture sur s'affiche sur chaque page. Si Kima ne trouve pas ton enceinte, un administrateur l'ajoute dans ce m\u00eame menu par son adresse IP ; l'application Google Home l'indique dans les param\u00e8tres de l'enceinte. Cela remplace la diffusion depuis Chrome."
            },
            "fork.1410.symfonium": {
                "title": "Tous les titres dans les playlists Symfonium",
                "summary": "Les applis comme Symfonium voient \u00e0 nouveau les playlists compl\u00e8tes.",
                "body": "Une synchronisation compl\u00e8te d'applis comme Symfonium pouvait atteindre la limite de requ\u00eates par minute de Kima, et les requ\u00eates refus\u00e9es faisaient manquer des titres dans la biblioth\u00e8que de l'appli, donc dans ses playlists. La limite est maintenant aussi large que celle de l'appli web et les pochettes ne comptent plus. Lance une synchronisation compl\u00e8te dans l'appli une fois apr\u00e8s la mise \u00e0 jour."
            }
        }
    },
    // release-candidate:1.40.0
    "1.40.0": {
        "titles": {
            "Kima Hub 1.40.0 \u2014 Cast to a Chromecast": "Kima Hub 1.40.0 \u2014 Diffuser sur un Chromecast"
        },
        "summaries": {
            "Cast your queue to a Chromecast, use the cast menu comfortably on phones, and keep Subsonic apps such as Symfonium playing from song to song.": "Diffuse ta file d'attente sur un Chromecast, utilise le menu de diffusion confortablement sur t\u00e9l\u00e9phone et laisse les applis Subsonic comme Symfonium encha\u00eener les titres."
        },
        "items": {
            "fork.1400.chromecast": {
                "title": "Diffuser sur un Chromecast",
                "summary": "Lis ta file d'attente sur un Chromecast depuis le menu de diffusion, dans Chrome.",
                "body": "Ouvre le menu de diffusion et choisis Diffuser sur un Chromecast. Ta file d'attente joue sur le Chromecast \u00e0 partir du titre et de la position actuels, et la musique de ton t\u00e9l\u00e9phone ou ordinateur se met en pause. Pendant la diffusion, le menu propose pr\u00e9c\u00e9dent, lecture/pause, suivant et Arr\u00eater la diffusion. La diffusion fonctionne dans Chrome sur Android et sur ordinateur ; les navigateurs sur iPhone et Firefox ne peuvent pas diffuser. Les podcasts et livres audio ne peuvent pas encore \u00eatre diffus\u00e9s."
            },
            "fork.1400.connectmobile": {
                "title": "Le menu de diffusion tient sur t\u00e9l\u00e9phone",
                "summary": "Le menu de diffusion ne sort plus de l'\u00e9cran sur t\u00e9l\u00e9phone.",
                "body": "Sur t\u00e9l\u00e9phone, le menu de diffusion d\u00e9bordait du bord gauche de l'\u00e9cran. Il s'ouvre maintenant sur toute la largeur et d\u00e9file s'il est plus haut que l'\u00e9cran. Sur ordinateur, il s'ouvre \u00e0 c\u00f4t\u00e9 du bouton comme avant."
            },
            "fork.1400.subsonic": {
                "title": "Les applis Subsonic continuent de jouer",
                "summary": "Les applis comme Symfonium ne s'arr\u00eatent plus \u00e0 la fin d'un titre.",
                "body": "Les applis comme Symfonium envoient beaucoup de requ\u00eates pendant qu'elles synchronisent ta biblioth\u00e8que et chargent les pochettes. Quand une appli atteignait la limite par minute de Kima, la requ\u00eate du titre suivant \u00e9tait refus\u00e9e et la lecture s'arr\u00eatait jusqu'\u00e0 ce que tu appuies sur suivant. Lire et t\u00e9l\u00e9charger des titres ne comptent plus dans cette limite. Un titre dont le fichier devient illisible en cours de route ne laisse plus l'appli attendre ind\u00e9finiment, et les fichiers m4a et Ogg indiquent leur vrai format."
            }
        }
    },
    // release-candidate:1.39.1
    "1.39.1": {
        "titles": {
            "Kima Hub 1.39.1 \u2014 The right song in the player": "Kima Hub 1.39.1 \u2014 Le bon titre dans le lecteur"
        },
        "summaries": {
            "While a song preview plays, the player now shows that song instead of the paused one.": "Pendant un extrait, le lecteur affiche d\u00e9sormais ce titre au lieu de celui en pause."
        },
        "items": {
            "fork.1391.preview": {
                "title": "Les extraits s'affichent dans le lecteur",
                "summary": "Le lecteur affiche le titre de l'extrait, pas celui en pause.",
                "body": "Les titres marqu\u00e9s Aper\u00e7u ne sont pas dans ta biblioth\u00e8que : Kima joue un court passage et met ta musique en pause. Le lecteur continuait d'afficher le titre en pause, comme si le mauvais titre jouait. D\u00e9sormais, le lecteur affiche le titre de l'extrait avec Extrait en cours, le bouton de lecture devient Arr\u00eater l'extrait et la ligne de l'extrait est mise en \u00e9vidence. Arr\u00eater l'extrait relance ta musique comme avant."
            }
        }
    },
    // release-candidate:1.39.0
    "1.39.0": {
        "titles": {
            "Kima Hub 1.39.0 \u2014 A leaner image": "Kima Hub 1.39.0 \u2014 Une image plus l\u00e9g\u00e8re"
        },
        "summaries": {
            "The all-in-one image drops a second Python, removing 21 HIGH scanner findings.": "L'image tout-en-un abandonne un second Python et compte 21 alertes HIGH de moins."
        },
        "items": {
            "fork.1390.image": {
                "title": "Un seul Python au lieu de deux",
                "summary": "L'image n'embarque plus le Python 3.13 suppl\u00e9mentaire de Debian.",
                "body": "Supervisor, le gestionnaire de processus qui maintient les services de Kima en marche, utilise d\u00e9sormais le Python 3.11 de l'image au lieu d'en ajouter un second. L'analyse de l'image passe de 516 \u00e0 495 alertes HIGH. Rien ne change dans le fonctionnement de Kima et il n'y a pas de migration de base de donn\u00e9es."
            }
        }
    },
    // release-candidate:1.38.0
    "1.38.0": {
        "titles": {
            "Kima Hub 1.38.0 \u2014 Your language, everywhere": "Kima Hub 1.38.0 \u2014 Votre langue, partout"
        },
        "summaries": {
            "Your language now follows your account to every device, pages load lighter, and What's New speaks German, French and Spanish.": "Votre langue suit d\u00e9sormais votre compte sur chaque appareil, les pages sont plus l\u00e9g\u00e8res et les nouveaut\u00e9s parlent allemand, fran\u00e7ais et espagnol."
        },
        "items": {
            "fork.1380.account": {
                "title": "Votre langue sur chaque appareil",
                "summary": "Kima m\u00e9morise votre langue dans votre compte.",
                "body": "Lorsque vous \u00eates connect\u00e9, la langue que vous choisissez est enregistr\u00e9e dans votre compte. Connectez-vous sur un autre t\u00e9l\u00e9phone, ordinateur ou t\u00e9l\u00e9viseur et Kima s'ouvre aussit\u00f4t dans cette langue. Une langue que Kima a seulement d\u00e9duite de votre navigateur n'est jamais enregistr\u00e9e."
            },
            "fork.1380.lighter": {
                "title": "Des pages plus l\u00e9g\u00e8res",
                "summary": "Les pages dans votre langue sont plus petites et se chargent plus vite.",
                "body": "Kima n'ins\u00e8re plus toute la traduction dans chaque page. Votre navigateur la t\u00e9l\u00e9charge une fois et la conserve, et les pages s'affichent toujours imm\u00e9diatement dans votre langue, sans passer par l'anglais."
            },
            "fork.1380.copy": {
                "title": "Un meilleur allemand, fran\u00e7ais et espagnol",
                "summary": "Les nouveaut\u00e9s dans votre langue et des traductions plus fluides.",
                "body": "Les nouveaut\u00e9s s'affichent d\u00e9sormais aussi en allemand, en fran\u00e7ais et en espagnol. Les traductions ont \u00e9t\u00e9 relues : un seul terme par notion, des libell\u00e9s de boutons plus courts et quelques phrases corrig\u00e9es, dont la ligne D\u00e9couvrir des statistiques."
            }
        }
    },
    // release-candidate:1.37.0
    "1.37.0": {
        "titles": {
            "Kima Hub 1.37.0 \u2014 Your language from the first page": "Kima Hub 1.37.0 \u2014 Votre langue d\u00e8s la premi\u00e8re page"
        },
        "summaries": {
            "Kima opens in your browser's language and shows it straight away, without English first.": "Kima s'ouvre dans la langue de votre navigateur et l'affiche imm\u00e9diatement, sans passer par l'anglais."
        },
        "items": {
            "fork.1370.detect": {
                "title": "Votre langue d\u00e8s le d\u00e9part",
                "summary": "Les nouveaux visiteurs voient Kima dans la langue de leur navigateur.",
                "body": "Lors d'une premi\u00e8re visite, Kima utilise la langue de votre navigateur si elle est disponible : allemand, fran\u00e7ais, espagnol ou n\u00e9erlandais, sinon l'anglais. Une langue que vous choisissez vous-m\u00eame l'emporte toujours et est m\u00e9moris\u00e9e dans ce navigateur.",
                "links": {
                    "/settings": "Choisir votre langue"
                }
            },
            "fork.1370.noflash": {
                "title": "Plus de flash en anglais",
                "summary": "Les pages s'affichent imm\u00e9diatement dans votre langue.",
                "body": "Kima construit d\u00e9sormais chaque page dans votre langue avant qu'elle n'atteigne le navigateur : vous ne voyez plus de texte anglais pendant le chargement de la traduction. Les choix faits auparavant sont repris automatiquement.",
                "links": {
                    "/settings": "Ouvrir les param\u00e8tres"
                }
            }
        }
    },
    // release-candidate:1.36.0
    "1.36.0": {
        "titles": {
            "Kima Hub 1.36.0 \u2014 Speaks your language": "Kima Hub 1.36.0 \u2014 Parle votre langue"
        },
        "summaries": {
            "Kima now speaks German, French and Spanish too, and loads only the language you use.": "Kima parle d\u00e9sormais aussi allemand, fran\u00e7ais et espagnol, et ne charge que la langue que vous utilisez."
        },
        "items": {
            "fork.1360.languages": {
                "title": "Deutsch, Fran\u00e7ais, Espa\u00f1ol",
                "summary": "Choisissez l'allemand, le fran\u00e7ais ou l'espagnol en plus de l'anglais et du n\u00e9erlandais.",
                "body": "Tous les \u00e9crans de Kima sont d\u00e9sormais disponibles en allemand, en fran\u00e7ais et en espagnol. Choisissez votre langue dans la barre sup\u00e9rieure, le menu mobile ou les param\u00e8tres ; elle est m\u00e9moris\u00e9e dans ce navigateur. Les dates, les nombres, les dur\u00e9es relatives et les libell\u00e9s des statistiques suivent votre choix.",
                "links": {
                    "/settings": "Choisir votre langue"
                }
            },
            "fork.1360.lighter": {
                "title": "Plus l\u00e9ger pour tous",
                "summary": "Kima ne t\u00e9l\u00e9charge que la langue que vous utilisez.",
                "body": "Chaque langue n'est d\u00e9sormais charg\u00e9e que lorsque quelqu'un la choisit, n\u00e9erlandais compris. Les pages en anglais ne t\u00e9l\u00e9chargent plus aucune traduction, et une langue enregistr\u00e9e commence \u00e0 se charger avant l'affichage de la page. Les phrases contenant un nom ou un nombre sont d\u00e9sormais traduites en entier, pour que chaque langue puisse suivre son propre ordre des mots.",
                "links": {
                    "/stats": "Ouvrir les statistiques"
                }
            }
        }
    },
};

const spanish: Record<string, VersionCopy> = {
    // release-candidate:1.48.14
    "1.48.14": {
        "titles": {
            "Kima Hub 1.48.14 \u2014 security fixes, downloads that finish and a faster scan": "Kima Hub 1.48.14 \u2014 correcciones de seguridad, descargas que terminan y un escaneo m\u00e1s r\u00e1pido"
        },
        "summaries": {
            "Two ways to take over an administrator's session are closed, Soulseek downloads are no longer failed while they run, and a library scan is faster.": "Se cierran dos formas de tomar la sesi\u00f3n de un administrador, las descargas de Soulseek ya no se marcan como fallidas mientras est\u00e1n en marcha, y el escaneo de la biblioteca es m\u00e1s r\u00e1pido."
        },
        "items": {
            "fork.14814.audit": {
                "title": "Correcciones de seguridad, descargas m\u00e1s estables y un escaneo m\u00e1s r\u00e1pido",
                "summary": "Se cierran dos formas de tomar la sesi\u00f3n de un administrador, las descargas de Soulseek ya no se marcan como fallidas mientras est\u00e1n en marcha, y el escaneo de la biblioteca es m\u00e1s r\u00e1pido.",
                "body": "Un feed de p\u00f3dcast o una direcci\u00f3n de car\u00e1tula pod\u00eda prepararse para ejecutar su propio c\u00f3digo en el navegador de quien abriera un enlace a \u00e9l, con los permisos de esa persona. Ambas cosas est\u00e1n cerradas: Kima decide ahora por s\u00ed mismo qu\u00e9 tipo de archivo env\u00eda, y los textos de p\u00f3dcasts y artistas ya no pueden mostrar formularios ni cambiar el aspecto de la p\u00e1gina. Las direcciones que da un feed ya no pueden usarse para llegar a servicios de tu propia red, y una avalancha de nombres de usuario inventados en el inicio de sesi\u00f3n ya no puede bloquear el servidor.\n\nUn \u00e1lbum de Soulseek, o un \u00e1lbum que esperaba su turno, se daba por fallido a los diez minutos aunque siguiera en cola o descarg\u00e1ndose. Eso ya no ocurre. Un archivo grande de un usuario lento ahora puede terminar, un \u00e1lbum descargado desde Lanzamientos aparece solo en la biblioteca, y una descarga cortada por un reinicio ya no se queda para siempre como activa en la lista.\n\nLa importaci\u00f3n de una lista ya no termina antes de tiempo cuando falla su primer \u00e1lbum, y una importaci\u00f3n cancelada no vuelve como fallida.\n\nEn la aplicaci\u00f3n web, vaciar la cola la vac\u00eda de verdad, Reproducir en una lista en pausa sigue donde estaba, y la pantalla de transmisi\u00f3n ya no se congela tras una petici\u00f3n perdida.\n\nEl escaneo de una biblioteca grande en un recurso de red es m\u00e1s r\u00e1pido, y al detener el contenedor la base de datos tiene tiempo para cerrarse limpiamente."
            }
        }
    },
    // release-candidate:1.48.13
    "1.48.13": {
        "titles": {
            "Kima Hub 1.48.13 \u2014 a steadier player, whole-artist downloads and a clean analyzer stop": "Kima Hub 1.48.13 \u2014 un reproductor m\u00e1s estable, descargas de artista completas y un analizador que se detiene limpiamente"
        },
        "summaries": {
            "A failed stream keeps your place, progress bars move while you listen, and downloading a whole artist misses nothing.": "Una transmisi\u00f3n fallida conserva tu posici\u00f3n, las barras de progreso avanzan mientras escuchas, y descargar un artista entero no se deja nada."
        },
        "items": {
            "fork.14813.upstream1132": {
                "title": "Una transmisi\u00f3n fallida conserva tu posici\u00f3n, y otras correcciones",
                "summary": "Un audiolibro o p\u00f3dcast contin\u00faa donde estaba, las barras de progreso avanzan mientras escuchas, y la descarga de un artista est\u00e1 completa.",
                "body": "Un audiolibro o p\u00f3dcast que sufr\u00eda un error de transmisi\u00f3n pod\u00eda volver a empezar desde el principio. Ahora lo reintenta en el punto donde estabas, y una transmisi\u00f3n fallida ya no guarda la posici\u00f3n cero sobre la tuya. Una recarga lenta tampoco provoca ya un intento de recuperaci\u00f3n innecesario justo antes de que empiece la reproducci\u00f3n.\n\nLas barras de progreso de la p\u00e1gina de audiolibros, de la fila seguir escuchando del inicio y de una p\u00e1gina de serie avanzan ahora mientras escuchas.\n\nDescargar un artista entero pone en cola cada \u00e1lbum y cada EP, tambi\u00e9n m\u00e1s all\u00e1 de los 100 primeros, y deja fuera los lanzamientos en directo, recopilatorios, bandas sonoras y remezclas. Las descargas empiezan de cuatro en cuatro.\n\nLos episodios de p\u00f3dcast sin id, enlace ni t\u00edtulo ya no se fusionan en un solo episodio.\n\nDetener o reiniciar Kima ya no corta en seco el an\u00e1lisis de audio: las canciones en curso tienen unos segundos para terminar y el resto vuelve directamente a la cola.\n\nEl backend recibe la actualizaci\u00f3n de seguridad axios 1.23.0."
            }
        }
    },
    // release-candidate:1.48.12
    "1.48.12": {
        "titles": {
            "Kima Hub 1.48.12 \u2014 the server keeps watch over a speaker that is casting": "Kima Hub 1.48.12 \u2014 el servidor vigila un altavoz que est\u00e1 transmitiendo"
        },
        "summaries": {
            "A cast goes on with the next song when the speaker gives up on a song or falls silent without saying so.": "La transmisi\u00f3n sigue con la siguiente canci\u00f3n cuando el altavoz abandona una canci\u00f3n o se queda en silencio sin avisar."
        },
        "items": {
            "fork.14812.castwatch": {
                "title": "La transmisi\u00f3n sigue cuando el altavoz se detiene solo",
                "summary": "Kima comprueba el altavoz cada diez segundos e interviene cuando se queda parado.",
                "body": "Al transmitir, un altavoz pod\u00eda detenerse en una canci\u00f3n y no pasar a la siguiente, hasta que cog\u00edas el tel\u00e9fono. El servidor de Kima solo reaccionaba a lo que el altavoz comunicaba por s\u00ed mismo, y un altavoz no siempre comunica que se ha detenido.\n\nA partir de esta versi\u00f3n, el servidor pregunta al altavoz cada diez segundos qu\u00e9 est\u00e1 haciendo. Si el altavoz est\u00e1 parado y quedan canciones, recibe la siguiente. Si el altavoz abandona una canci\u00f3n, la lista sigue con la siguiente; una canci\u00f3n que se cort\u00f3 a la mitad vuelve a empezar desde ese segundo. Tras tres canciones seguidas que no se pueden reproducir, la transmisi\u00f3n se detiene.\n\nEl registro del servidor indica ahora por qu\u00e9 se detuvo un altavoz."
            }
        }
    },
    // release-candidate:1.48.11
    "1.48.11": {
        "titles": {
            "Kima Hub 1.48.11 \u2014 casting plays on when the connection to the speaker drops": "Kima Hub 1.48.11 \u2014 la transmisi\u00f3n sigue cuando se corta la conexi\u00f3n con el altavoz"
        },
        "summaries": {
            "A playlist that is cast to a speaker no longer stops after a while when the connection between Kima and the speaker drops for a moment.": "Una lista que se transmite a un altavoz ya no se detiene al cabo de un rato cuando la conexi\u00f3n entre Kima y el altavoz se corta un momento."
        },
        "items": {
            "fork.14811.castreconnect": {
                "title": "La transmisi\u00f3n ya no se detiene al cabo de un rato",
                "summary": "Kima vuelve a conectarse al altavoz cuando se corta la conexi\u00f3n, y la lista sigue sonando.",
                "body": "El servidor de Kima reproduce \u00e9l mismo en el altavoz y le da la lista unas cuantas canciones cada vez. Cuando la conexi\u00f3n entre el servidor y el altavoz se cortaba un momento, el servidor se rend\u00eda. El altavoz reproduc\u00eda las canciones que a\u00fan ten\u00eda y luego se quedaba en silencio, hasta que cog\u00edas el tel\u00e9fono y empezabas de nuevo.\n\nA partir de esta versi\u00f3n, el servidor vuelve a conectarse al altavoz y contin\u00faa con lo que est\u00e1 sonando. Si el altavoz ya ha reproducido todas sus canciones, recibe la lista a partir de la siguiente.\n\nUn altavoz que apagas mientras transmites se muestra como transmitiendo durante dos minutos como m\u00e1ximo."
            }
        }
    },
    // release-candidate:1.48.10
    "1.48.10": {
        "titles": {
            "Kima Hub 1.48.10 \u2014 an older image no longer runs on a newer database": "Kima Hub 1.48.10 \u2014 una imagen anterior ya no funciona sobre una base de datos m\u00e1s nueva"
        },
        "summaries": {
            "An image now refuses to start on a database that a newer version has already updated, and the image tag latest follows the newest stable version.": "Una imagen ahora se niega a arrancar sobre una base de datos que una versi\u00f3n m\u00e1s nueva ya ha actualizado, y la etiqueta de imagen latest sigue a la versi\u00f3n estable m\u00e1s reciente."
        },
        "items": {
            "fork.14810.newerdb": {
                "title": "Protecci\u00f3n contra volver a una versi\u00f3n anterior",
                "summary": "Una imagen anterior se detiene al arrancar en lugar de funcionar sobre una base de datos m\u00e1s nueva.",
                "body": "Cuando una versi\u00f3n m\u00e1s nueva de Kima ha actualizado la base de datos, una versi\u00f3n anterior no puede trabajar con ella. Hasta ahora, una imagen as\u00ed arrancaba de todos modos. Parec\u00eda entonces una instalaci\u00f3n vac\u00eda, y las aplicaciones vinculadas descartaban su v\u00ednculo.\n\nA partir de esta versi\u00f3n, la imagen lo comprueba primero. Si la base de datos es m\u00e1s nueva que la imagen, se detiene, lo indica en el registro del contenedor y no cambia nada. Vuelve a poner la etiqueta de imagen en la versi\u00f3n que usabas, o en una m\u00e1s nueva, y Kima arranca como antes."
            },
            "fork.14810.latest": {
                "title": "La etiqueta latest sigue a la versi\u00f3n m\u00e1s reciente",
                "summary": "ghcr.io/oxygengs/kima-hub:latest apunta ahora a la versi\u00f3n estable m\u00e1s reciente.",
                "body": "La etiqueta de imagen latest se hab\u00eda quedado en la versi\u00f3n 1.10.0. A partir de esta versi\u00f3n se mueve con cada versi\u00f3n estable, de modo que basta un pull para actualizar.\n\nUna etiqueta numerada como v1.48.10 sigue manteniendo una instalaci\u00f3n en la versi\u00f3n elegida. Haz una copia de seguridad del volumen de datos antes de actualizar."
            }
        }
    },
    // release-candidate:1.48.9
    "1.48.9": {
        "titles": {
            "Kima Hub 1.48.9 \u2014 Debian security update in the image": "Kima Hub 1.48.9 \u2014 Actualizaci\u00f3n de seguridad de Debian en la imagen"
        },
        "summaries": {
            "The image now carries a Debian security update for the packages that manage system accounts. Nothing changes in how Kima works.": "La imagen incluye ahora una actualizaci\u00f3n de seguridad de Debian para los paquetes que gestionan las cuentas del sistema. El funcionamiento de Kima no cambia."
        },
        "items": {
            "fork.1489.debian": {
                "title": "Actualizaci\u00f3n de seguridad de Debian",
                "summary": "La imagen tiene la \u00faltima correcci\u00f3n de Debian para las herramientas de cuentas del sistema.",
                "body": "Debian ha publicado una correcci\u00f3n para un fallo en los paquetes que gestionan las cuentas del propio sistema (passwd y login.defs, CVE-2026-150246). La imagen de la versi\u00f3n 1.48.8 se construy\u00f3 antes de esa correcci\u00f3n. Esta versi\u00f3n la incluye.\n\nKima es igual que en 1.48.8. Actualiza como siempre; tu biblioteca y tus ajustes se quedan como est\u00e1n."
            }
        }
    },
    // release-candidate:1.48.8
    "1.48.8": {
        "titles": {
            "Kima Hub 1.48.8 \u2014 Shuffle and repeat on a speaker, and your AcoustID key": "Kima Hub 1.48.8 \u2014 Aleatorio y repetici\u00f3n en un altavoz, y tu clave de AcoustID"
        },
        "summaries": {
            "While you cast, shuffle, repeat and changes to the queue now reach the speaker. Settings has a new field for your own AcoustID key, which AcoustID asks for from 1 January 2027.": "Mientras transmites, el modo aleatorio, la repetici\u00f3n y los cambios en la cola ahora llegan al altavoz. Los ajustes tienen un campo nuevo para tu propia clave de AcoustID, que AcoustID pide desde el 1 de enero de 2027."
        },
        "items": {
            "fork.1488.cast": {
                "title": "Aleatorio, repetici\u00f3n y la cola en un altavoz",
                "summary": "Lo que cambias en el reproductor mientras transmites ahora llega al altavoz.",
                "body": "Mientras transmit\u00edas, el altavoz solo reproduc\u00eda la lista que recibi\u00f3 al empezar. Ahora sigue al reproductor de tu navegador: activa o desactiva el modo aleatorio, elige repetir o a\u00f1ade una canci\u00f3n a la cola, y el altavoz hace lo mismo. La canci\u00f3n que suena sigue sonando.\n\nLa aplicaci\u00f3n de Android lo recibir\u00e1 en una versi\u00f3n posterior de la aplicaci\u00f3n."
            },
            "fork.1488.acoustid": {
                "title": "Tu propia clave de AcoustID",
                "summary": "AcoustID pide tu propia clave desde el 1 de enero de 2027. Ya puedes a\u00f1adirla.",
                "body": "Kima reconoce canciones por su sonido con AcoustID. Desde el 1 de enero de 2027, AcoustID solo responde si se env\u00eda tu propia clave de usuario. La clave es gratuita: inicia sesi\u00f3n en acoustid.org y c\u00f3piala desde la p\u00e1gina de tu cuenta.\n\nUn administrador la a\u00f1ade en Ajustes, Artwork, en el campo Clave de usuario de AcoustID. Sin la clave, el reconocimiento de canciones por su sonido se detiene en esa fecha; todo lo dem\u00e1s sigue funcionando."
            }
        }
    },
    // release-candidate:1.48.7
    "1.48.7": {
        "titles": {
            "Kima Hub 1.48.7 \u2014 Previous works on a speaker": "Kima Hub 1.48.7 \u2014 Anterior funciona en un altavoz"
        },
        "summaries": {
            "While you cast, Previous goes to the song before the one you started with, and picking two lists quickly no longer restarts the speaker with the wrong one.": "Mientras transmites, Anterior va a la canci\u00f3n previa a aquella con la que empezaste, y elegir dos listas seguidas ya no reinicia el altavoz con la equivocada."
        },
        "items": {
            "fork.1487.cast": {
                "title": "Anterior funciona en un altavoz",
                "summary": "Anterior llega a la canci\u00f3n previa a aquella con la que empez\u00f3 la transmisi\u00f3n.",
                "body": "Cuando empezabas a transmitir en mitad de una lista, Anterior solo volv\u00eda a iniciar la misma canci\u00f3n. Ahora va a la canci\u00f3n previa, y la lista sigue desde ah\u00ed.\n\nCuando eleg\u00edas dos listas seguidas mientras transmit\u00edas, el altavoz se deten\u00eda y volv\u00eda a empezar con la primera de las dos. Ahora sigue sonando y toma la lista que elegiste en \u00faltimo lugar."
            }
        }
    },
    // release-candidate:1.48.6
    "1.48.6": {
        "titles": {
            "Kima Hub 1.48.6 \u2014 An imported playlist is there at once": "Kima Hub 1.48.6 \u2014 Una lista importada aparece al instante"
        },
        "summaries": {
            "A playlist you import by link appears as soon as the import starts, with the songs you already have, and fills up while the missing songs download.": "Una lista que importas con un enlace aparece en cuanto empieza la importaci\u00f3n, con las canciones que ya tienes, y se completa mientras se descargan las que faltan."
        },
        "items": {
            "fork.1486.import": {
                "title": "Una lista importada aparece al instante",
                "summary": "La lista aparece al empezar la importaci\u00f3n y se completa mientras avanzan las descargas.",
                "body": "Una lista importada solo aparec\u00eda despu\u00e9s de descargarse la \u00faltima canci\u00f3n que faltaba. Con una lista larga, eso pod\u00eda tardar mucho.\n\nAhora la lista aparece en cuanto empieza la importaci\u00f3n. Las canciones que ya tienes est\u00e1n en ella desde el principio. Las que a\u00fan tienen que llegar se muestran en espera, en su lugar de la lista, y ocupan ese lugar cuando termina su descarga.\n\nRecibes una sola notificaci\u00f3n cuando termina la importaci\u00f3n. Si cancelas una importaci\u00f3n, la lista se conserva cuando ya contiene canciones."
            }
        }
    },
    // release-candidate:1.48.5
    "1.48.5": {
        "titles": {
            "Kima Hub 1.48.5 \u2014 Casting: the right volume, and another playlist plays on": "Kima Hub 1.48.5 \u2014 Transmisi\u00f3n: el volumen correcto, y otra lista sigue sonando"
        },
        "summaries": {
            "While casting, the volume slider shows the speaker's real volume instead of full, and picking another playlist plays on the same speaker instead of ending the cast.": "Al transmitir, el control de volumen muestra el volumen real del altavoz en lugar del m\u00e1ximo, y elegir otra lista sigue sonando en el mismo altavoz en lugar de terminar la transmisi\u00f3n."
        },
        "items": {
            "fork.1485.fixes": {
                "title": "Transmisi\u00f3n: el volumen correcto, y otra lista sigue sonando",
                "summary": "El control de volumen muestra lo que hace realmente el altavoz, y otra lista ya no detiene la transmisi\u00f3n.",
                "body": "Al transmitir, el control de volumen estaba siempre al m\u00e1ximo, fuera cual fuera el volumen del altavoz. Ahora muestra el volumen real del altavoz, en la aplicaci\u00f3n web y en la aplicaci\u00f3n Android.\n\nQuien eleg\u00eda otra lista u otro \u00e1lbum mientras transmit\u00eda ten\u00eda que volver a seleccionar el altavoz: la transmisi\u00f3n se deten\u00eda. Ahora el altavoz recibe las canciones nuevas mientras sigue sonando.\n\nLa aplicaci\u00f3n Android 0.7.2-beta.1 lo acompa\u00f1a: al transmitir, las teclas de volumen del tel\u00e9fono regulan el volumen del altavoz, y la notificaci\u00f3n y la pantalla de bloqueo muestran lo que suena en el altavoz."
            }
        }
    },
    // release-candidate:1.48.4
    "1.48.4": {
        "titles": {
            "Kima Hub 1.48.4 \u2014 Large files, podcast feeds and safer defaults": "Kima Hub 1.48.4 \u2014 Archivos grandes, feeds de podcasts y ajustes predeterminados m\u00e1s seguros"
        },
        "summaries": {
            "Songs over 2 GiB now appear in your library, a podcast feed with a wrong figure no longer loses new episodes, and a server fault no longer counts as a wrong password.": "Las canciones de m\u00e1s de 2 GiB ya aparecen en tu biblioteca, un feed de podcast con un dato err\u00f3neo ya no pierde episodios nuevos, y un fallo del servidor ya no cuenta como contrase\u00f1a incorrecta."
        },
        "items": {
            "fork.1484.fixes": {
                "title": "Archivos grandes, feeds de podcasts y ajustes predeterminados m\u00e1s seguros",
                "summary": "Las canciones muy grandes se a\u00f1aden, los feeds de podcasts con un dato err\u00f3neo siguen entregando episodios nuevos, y el inicio de sesi\u00f3n y los ajustes predeterminados son m\u00e1s seguros.",
                "body": "Un archivo de m\u00fasica de m\u00e1s de 2 GiB, como un WAV o DSF largo de alta resoluci\u00f3n, figuraba como error de escaneo y nunca aparec\u00eda; ahora se a\u00f1ade en el pr\u00f3ximo escaneo de la biblioteca. El primer inicio tras esta actualizaci\u00f3n cambia c\u00f3mo se guardan los tama\u00f1os de archivo, lo que puede tardar un momento en una biblioteca grande.\n\nUn feed de podcast que indica un tama\u00f1o, una duraci\u00f3n, un n\u00famero de episodio o una fecha err\u00f3neos ya no impide guardar los episodios nuevos de ese programa; el dato err\u00f3neo cuenta como desconocido.\n\nUn fallo del servidor mientras se comprueba tu contrase\u00f1a, en la web o en una aplicaci\u00f3n Subsonic, ya no cuenta como uno de los 20 intentos fallidos que bloquean una cuenta durante 15 minutos.\n\nPara administradores: un ajuste ALLOWED_ORIGINS vac\u00edo ahora cuenta como no definido en lugar de rechazar todas las p\u00e1ginas, y el ejemplo docker-compose.yml ya no expone Postgres y Redis a toda la red."
            }
        }
    },
    // release-candidate:1.48.3
    "1.48.3": {
        "titles": {
            "Kima Hub 1.48.3 \u2014 Clearer enrichment failures": "Kima Hub 1.48.3 \u2014 Fallos de enriquecimiento m\u00e1s claros"
        },
        "summaries": {
            "The failures under Library enrichment say what went wrong in words, in your language, and a song AcoustID refuses is no longer asked again and again.": "Los fallos en Enriquecimiento de la biblioteca dicen con palabras y en tu idioma qu\u00e9 sali\u00f3 mal, y una canci\u00f3n que AcoustID rechaza ya no se pregunta una y otra vez."
        },
        "items": {
            "fork.1483.failures": {
                "title": "Fallos de enriquecimiento m\u00e1s claros",
                "summary": "La lista de fallos en Ajustes dice con palabras por qu\u00e9 algo fall\u00f3, y una petici\u00f3n que AcoustID rechaza se cierra en vez de reintentarse sin fin.",
                "body": "En Ajustes \u2192 Enriquecimiento de la biblioteca, la lista de fallos mostraba c\u00f3digos como INCONCLUSIVE y, para canciones que AcoustID no quer\u00eda buscar, solo el n\u00famero 400. Ahora el c\u00f3digo aparece con palabras en tu idioma (por ejemplo \u00abSe volver\u00e1 a intentar\u00bb o \u00abArchivo da\u00f1ado\u00bb), y una canci\u00f3n que AcoustID rechaza muestra el motivo que da AcoustID, como una huella no v\u00e1lida. Esa canci\u00f3n se volv\u00eda a preguntar en cada reintento, con la misma respuesta; ahora se cierra enseguida, y \u00abReintentar lo que fall\u00f3\u00bb la pregunta una vez m\u00e1s. El bot\u00f3n que abre la lista se lee ahora con naturalidad en cada idioma. Las canciones cuyo archivo no se encuentra desaparecen de la lista en cuanto un an\u00e1lisis de la biblioteca ha visto que el archivo ya no est\u00e1."
            }
        }
    },
    // release-candidate:1.48.2
    "1.48.2": {
        "titles": {
            "Kima Hub 1.48.2 \u2014 The vibe map no longer waits for ever": "Kima Hub 1.48.2 \u2014 El mapa de vibes ya no espera para siempre"
        },
        "summaries": {
            "The vibe map could keep saying it was charting your library for days, a few dozen tracks short of the total. It now waits only for analysis the server is still going to do.": "El mapa de vibes pod\u00eda decir durante d\u00edas que estaba trazando tu biblioteca, a unas pocas decenas de canciones del total. Ahora solo espera los an\u00e1lisis que el servidor de verdad va a hacer."
        },
        "items": {
            "fork.1482.vibemap": {
                "title": "El mapa de vibes ya no espera canciones que no se van a analizar",
                "summary": "Las canciones cuyo archivo ha desaparecido, y los vectores de sonido cuyo an\u00e1lisis fall\u00f3, frenaban el mapa con un contador que nunca llegaba al total. Ya no lo hacen.",
                "body": "El mapa de vibes se dibuja en cuanto se ha analizado cada canci\u00f3n que se puede analizar. Tambi\u00e9n contaba dos tipos de canciones a las que el servidor nunca vuelve por s\u00ed solo: una canci\u00f3n cuyo archivo ya no est\u00e1 en la biblioteca, y el vector de sonido de una canci\u00f3n cuyo an\u00e1lisis fall\u00f3. Si hab\u00eda alguna en la biblioteca, la p\u00e1gina dec\u00eda \u00ab8.213 de 8.250 canciones analizadas\u00bb y no avanzaba. Ahora el mapa solo espera el trabajo que el servidor todav\u00eda va a hacer. Una canci\u00f3n que qued\u00f3 fuera aparece en el mapa en cuanto vuelve su archivo o su an\u00e1lisis sale bien. No tienes que hacer nada: el mapa se dibuja pocos minutos despu\u00e9s de actualizar."
            }
        }
    },
    // release-candidate:1.48.1
    "1.48.1": {
        "titles": {
            "Kima Hub 1.48.1 \u2014 A library scan and the daily cleanup no longer collide": "Kima Hub 1.48.1 \u2014 El an\u00e1lisis de la biblioteca y la limpieza diaria ya no chocan"
        },
        "summaries": {
            "A song could be left out of a library scan, or an album dropped from the library until the next scan, when the scan ran at the same moment as the cleanup of artists without albums. That can no longer happen.": "Una canci\u00f3n pod\u00eda quedar fuera de un an\u00e1lisis de la biblioteca, o un \u00e1lbum pod\u00eda desaparecer de la biblioteca hasta el siguiente an\u00e1lisis, cuando el an\u00e1lisis coincid\u00eda con la limpieza de artistas sin \u00e1lbumes. Eso ya no puede ocurrir."
        },
        "items": {
            "fork.1481.scanrace": {
                "title": "El an\u00e1lisis y la limpieza ya no se estorban",
                "summary": "El primer \u00e1lbum de un artista nuevo pod\u00eda perderse cuando la limpieza de artistas sin \u00e1lbumes se ejecutaba justo en el momento en que un an\u00e1lisis lo a\u00f1ad\u00eda. Ahora la limpieza espera al an\u00e1lisis, y el an\u00e1lisis vuelve a intentar el archivo.",
                "body": "Poco despu\u00e9s de arrancar el servidor, una vez al d\u00eda y al final de cada an\u00e1lisis, Kima Hub elimina los artistas que no tienen ning\u00fan \u00e1lbum. Un an\u00e1lisis a\u00f1ade primero el artista nuevo y un instante despu\u00e9s su \u00e1lbum. Cuando la limpieza ca\u00eda exactamente en medio, el an\u00e1lisis informaba de un error de base de datos para esa canci\u00f3n y la dejaba fuera hasta el siguiente an\u00e1lisis; una fracci\u00f3n m\u00e1s tarde, la limpieza pod\u00eda quitar el \u00e1lbum reci\u00e9n a\u00f1adido, tambi\u00e9n hasta el siguiente an\u00e1lisis. Tus archivos de m\u00fasica nunca se tocaron. Ahora la limpieza comprueba y elimina en un solo paso que espera a un an\u00e1lisis que est\u00e1 escribiendo, y un an\u00e1lisis que ya no encuentra a su artista procesa el archivo una vez m\u00e1s. No tienes que hacer nada; una canci\u00f3n que qued\u00f3 fuera vuelve con el siguiente an\u00e1lisis."
            }
        }
    },
    // release-candidate:1.48.0
    "1.48.0": {
        "titles": {
            "Kima Hub 1.48.0 \u2014 Administrator rights for a linked computer": "Kima Hub 1.48.0 \u2014 Derechos de administrador para un ordenador vinculado"
        },
        "summaries": {
            "An administrator who links the Kima Hub desktop app can now give that computer administrator rights. Phones stay without them, and nothing changes unless you choose it.": "Un administrador que vincula la aplicaci\u00f3n de escritorio de Kima Hub puede dar ahora derechos de administrador a ese ordenador. Los tel\u00e9fonos siguen sin ellos, y nada cambia si no lo eliges."
        },
        "items": {
            "fork.1480.admin": {
                "title": "Dar derechos de administrador a un ordenador vinculado",
                "summary": "Cuando apruebas la vinculaci\u00f3n de la aplicaci\u00f3n de escritorio como administrador, un interruptor permite que ese ordenador administre el servidor. Est\u00e1 desactivado de forma predeterminada.",
                "body": "Hasta ahora una aplicaci\u00f3n instalada nunca pod\u00eda administrar el servidor, aunque tu cuenta fuera de administrador. Para la aplicaci\u00f3n de escritorio de Kima Hub ahora puedes decidir otra cosa: cuando apruebas su vinculaci\u00f3n en Ajustes \u2192 Apps nativas, un interruptor da derechos de administrador a ese ordenador. Cualquiera que pueda usar la aplicaci\u00f3n en ese ordenador podr\u00e1 entonces administrar el servidor; por eso el interruptor est\u00e1 desactivado de forma predeterminada. Nunca se ofrece para un tel\u00e9fono ni a un usuario est\u00e1ndar, y una aplicaci\u00f3n no puede pedirlo por s\u00ed misma. Un ordenador con los derechos aparece marcado en la lista de dispositivos vinculados; qu\u00edtalo de ah\u00ed para retirarle los derechos. Un ordenador que ya est\u00e1 vinculado tiene que cerrar sesi\u00f3n y vincularse de nuevo. Hace falta la aplicaci\u00f3n de escritorio 0.3.0-beta.1."
            },
            "fork.1480.pairing": {
                "title": "Una aprobaci\u00f3n vale para el dispositivo que viste",
                "summary": "Al aprobar una vinculaci\u00f3n, el dispositivo se indica ahora con su n\u00famero de emparejamiento. Si otro dispositivo ha ocupado su lugar, no se aprueba nada.",
                "body": "La p\u00e1gina donde apruebas un dispositivo nuevo muestra su nombre y un n\u00famero corto que el dispositivo tambi\u00e9n muestra. La aprobaci\u00f3n incluye ahora ese n\u00famero. Si el dispositivo que mirabas se ha ido y otro espera en su lugar, el servidor no aprueba nada y la p\u00e1gina avisa de que hay otro dispositivo esperando."
            }
        }
    },
    // release-candidate:1.47.0
    "1.47.0": {
        "titles": {
            "Kima Hub 1.47.0 \u2014 Play on a speaker from the Android app": "Kima Hub 1.47.0 \u2014 Reproducir en un altavoz desde la aplicaci\u00f3n para Android"
        },
        "summaries": {
            "The server now gives the Android app what it needs to play on a Cast speaker and to control it. Casting from the web app works as before.": "El servidor da ahora a la aplicaci\u00f3n para Android lo que necesita para reproducir en un altavoz Cast y controlarlo. Enviar desde la aplicaci\u00f3n web funciona como antes."
        },
        "items": {
            "fork.1470.apps": {
                "title": "Android Auto, un widget y altavoces en la aplicaci\u00f3n para Android",
                "summary": "La pr\u00f3xima versi\u00f3n de prueba de la aplicaci\u00f3n para Android funciona en el coche, tiene un widget para la pantalla de inicio y puede reproducir en un altavoz Cast. Reproducir en un altavoz necesita esta versi\u00f3n del servidor.",
                "body": "La nueva versi\u00f3n de prueba de la aplicaci\u00f3n Kima Hub para Android (android-v0.5.0-beta.1, en la p\u00e1gina de versiones del proyecto) muestra tu biblioteca en Android Auto, con b\u00fasqueda por voz. A\u00f1ade un widget para la pantalla de inicio, un mosaico en los ajustes r\u00e1pidos y accesos directos en el icono de la aplicaci\u00f3n. Tambi\u00e9n puede pasar la m\u00fasica a un altavoz Cast de tu red, controlarlo y devolver la m\u00fasica al tel\u00e9fono. Como en la aplicaci\u00f3n web, es el servidor el que reproduce en el altavoz, as\u00ed que la m\u00fasica sigue cuando el tel\u00e9fono se duerme. El coche y el widget funcionan con cualquier servidor; el bot\u00f3n del altavoz solo aparece si el servidor ejecuta esta versi\u00f3n o una posterior."
            },
            "fork.1470.cast": {
                "title": "Respuestas m\u00e1s claras cuando falla el env\u00edo",
                "summary": "Cuando no se puede llegar a un altavoz o este no puede reproducir, el servidor dice ahora cu\u00e1l fue el motivo, para que una aplicaci\u00f3n pueda explicarlo en tu idioma.",
                "body": "Cada negativa a iniciar o controlar un env\u00edo lleva ahora un c\u00f3digo corto junto a su frase: el altavoz ya no est\u00e1, no se puede llegar al altavoz, nada de la cola se puede reproducir en un altavoz, etc\u00e9tera. Un salto o un cambio de volumen sin valor se rechaza en lugar de adivinarse. Enviar desde la aplicaci\u00f3n web funciona como antes."
            }
        }
    },
    // release-candidate:1.46.0
    "1.46.0": {
        "titles": {
            "Kima Hub 1.46.0 \u2014 Podcasts, audiobooks and more, in the Android app": "Kima Hub 1.46.0 \u2014 P\u00f3dcasts, audiolibros y m\u00e1s, en la aplicaci\u00f3n para Android"
        },
        "summaries": {
            "The server now gives the Android app what it needs for podcasts, audiobooks, notifications, search by sound, Discover Weekly and Release Radar. Nothing changes in the web app.": "El servidor da ahora a la aplicaci\u00f3n para Android lo que necesita para p\u00f3dcasts, audiolibros, notificaciones, b\u00fasqueda por sonido, Discover Weekly y Release Radar. En la aplicaci\u00f3n web no cambia nada."
        },
        "items": {
            "fork.1460.apps": {
                "title": "P\u00f3dcasts, audiolibros y m\u00e1s en la aplicaci\u00f3n para Android",
                "summary": "La pr\u00f3xima versi\u00f3n de prueba de la aplicaci\u00f3n para Android reproduce p\u00f3dcasts y audiolibros y muestra tus notificaciones, Discover Weekly y Release Radar. Necesita esta versi\u00f3n del servidor.",
                "body": "La nueva versi\u00f3n de prueba de la aplicaci\u00f3n Kima Hub para Android (android-v0.4.0-beta.1, en la p\u00e1gina de versiones del proyecto) lleva el resto de Kima al tel\u00e9fono: p\u00f3dcasts con episodios que puedes guardar sin conexi\u00f3n, audiolibros con cap\u00edtulos, una velocidad de reproducci\u00f3n y botones de salto para el audio hablado, tus notificaciones, b\u00fasqueda por sonido, Discover Weekly y Release Radar. El punto donde lo dejaste en un episodio o un libro se comparte con la aplicaci\u00f3n web. Estas partes solo aparecen en la aplicaci\u00f3n si el servidor ejecuta esta versi\u00f3n o una posterior; con un servidor m\u00e1s antiguo la aplicaci\u00f3n funciona como antes."
            },
            "fork.1460.podcasts": {
                "title": "El progreso de los p\u00f3dcasts se comprueba antes de guardarse",
                "summary": "El servidor ya no guarda una posici\u00f3n de escucha de un episodio que no existe o de un programa que no sigues.",
                "body": "Cuando un reproductor guarda por d\u00f3nde vas en un episodio de p\u00f3dcast, el servidor comprueba ahora que la posici\u00f3n es un n\u00famero real y que el episodio pertenece a un programa que sigues. Escuchar en la aplicaci\u00f3n web funciona como antes. Solo cambia una cosa: una posici\u00f3n que llega despu\u00e9s de que dejaste de seguir el programa ya no se conserva."
            }
        }
    },
    // release-candidate:1.45.0
    "1.45.0": {
        "titles": {
            "Kima Hub 1.45.0 \u2014 Music for offline, in the Android app": "Kima Hub 1.45.0 \u2014 M\u00fasica sin conexi\u00f3n, en la aplicaci\u00f3n para Android"
        },
        "summaries": {
            "The Android app can keep albums, playlists and tracks on the phone and play them without a connection; an administrator decides who may. Installed apps never get administrator rights, and the vibe map appears sooner.": "La aplicaci\u00f3n para Android puede guardar \u00e1lbumes, listas y canciones en el tel\u00e9fono y reproducirlos sin conexi\u00f3n; un administrador decide qui\u00e9n puede. Las aplicaciones instaladas nunca obtienen derechos de administrador, y el mapa de ambientes aparece antes."
        },
        "items": {
            "fork.1450.offline": {
                "title": "Guardar m\u00fasica sin conexi\u00f3n en la aplicaci\u00f3n para Android",
                "summary": "La aplicaci\u00f3n para Android descarga m\u00fasica y la reproduce sin conexi\u00f3n. Un nuevo interruptor decide qui\u00e9n puede.",
                "body": "La nueva versi\u00f3n de prueba de la aplicaci\u00f3n Kima Hub para Android (android-v0.3.0-beta.1, en la p\u00e1gina de versiones del proyecto) puede guardar \u00e1lbumes, listas y canciones sueltas en el tel\u00e9fono y reproducirlos sin conexi\u00f3n. Los me gusta y las reproducciones hechos sin conexi\u00f3n se env\u00edan despu\u00e9s, y una reproducci\u00f3n se registra en el momento en que escuchaste. Ajustes \u2192 Gesti\u00f3n de usuarios tiene un tercer interruptor por persona, \"Guardar m\u00fasica sin conexi\u00f3n\", activado por defecto. Si lo desactivas, la aplicaci\u00f3n de esa persona elimina sus descargas la pr\u00f3xima vez que alcance el servidor. El servidor no puede comprobar un tel\u00e9fono: considera el interruptor un acuerdo que la aplicaci\u00f3n respeta, no un candado."
            },
            "fork.1450.appkeys": {
                "title": "Las aplicaciones instaladas nunca son administradoras",
                "summary": "Una aplicaci\u00f3n de tel\u00e9fono o de escritorio vinculada a la cuenta de un administrador puede escuchar, pero no gestionar el servidor.",
                "body": "Cuando una aplicaci\u00f3n se vincula a tu cuenta con un c\u00f3digo, recibe una clave propia. Desde ahora esa clave nunca tiene derechos de administrador, tampoco si la cuenta es administradora: con un tel\u00e9fono perdido nadie puede gestionar usuarios ni cambiar los ajustes del servidor. Todo lo que haces para ti en la aplicaci\u00f3n sigue funcionando. Las claves que creas a mano en Ajustes no cambian, y la aplicaci\u00f3n web tampoco. La lista de dispositivos muestra \"Sin derechos de administrador\" junto a una clave as\u00ed."
            },
            "fork.1450.vibe": {
                "title": "El mapa de ambientes aparece antes",
                "summary": "El mapa ya no espera a unos pocos archivos dif\u00edciles y muestra c\u00f3mo va el an\u00e1lisis.",
                "body": "El mapa de ambientes esperaba a que todas las canciones estuvieran analizadas, de modo que unos pocos archivos que fallaban una y otra vez pod\u00edan retenerlo durante horas. Ahora solo espera a las canciones que a\u00fan no se han intentado, y la p\u00e1gina dice cu\u00e1ntas canciones est\u00e1n analizadas mientras esperas. Las canciones que moviste o renombraste conservan su an\u00e1lisis y su lugar en el mapa. En la barra lateral, el t\u00edtulo Listas abre ahora \u00e9l mismo todas las listas."
            }
        }
    },
    // release-candidate:1.44.0
    "1.44.0": {
        "titles": {
            "Kima Hub 1.44.0 \u2014 Continue at the same second": "Kima Hub 1.44.0 \u2014 Contin\u00faa en el mismo segundo"
        },
        "summaries": {
            "Pause a song on one device and continue it on another at the same second: the web app now saves and reads where you are inside a track. A first test version of the Kima Hub Android app is available.": "Pausa una canci\u00f3n en un dispositivo y contin\u00faa en otro en el mismo segundo: la aplicaci\u00f3n web ahora guarda y lee por d\u00f3nde vas dentro de una canci\u00f3n. Ya hay una primera versi\u00f3n de prueba de la aplicaci\u00f3n Kima Hub para Android."
        },
        "items": {
            "fork.1440.second": {
                "title": "Contin\u00faa en el mismo segundo",
                "summary": "La aplicaci\u00f3n web recuerda por d\u00f3nde vas en una canci\u00f3n, en todos tus dispositivos.",
                "body": "La aplicaci\u00f3n web ahora guarda por d\u00f3nde vas en una canci\u00f3n: al pausar, cada medio minuto mientras suena y al salir de la pesta\u00f1a. Abre Kima en otro dispositivo o recarga la p\u00e1gina, y la canci\u00f3n contin\u00faa en ese segundo en lugar de empezar de nuevo. Una p\u00e1gina abierta pero en silencio la sigue en menos de medio minuto; un dispositivo que est\u00e1 reproduciendo conserva su propio punto. La aplicaci\u00f3n Kima Hub para Android ya lo hac\u00eda, as\u00ed que un ordenador y un tel\u00e9fono ahora se relevan entre s\u00ed."
            },
            "fork.1440.android": {
                "title": "La aplicaci\u00f3n para Android: una primera versi\u00f3n de prueba",
                "summary": "Una versi\u00f3n preliminar firmada de la aplicaci\u00f3n Kima Hub para Android est\u00e1 en la p\u00e1gina de versiones del proyecto.",
                "body": "La aplicaci\u00f3n Kima Hub para Android se vincula a tu propio servidor con un c\u00f3digo QR, reproduce tu biblioteca en segundo plano y comparte su cola con tus otros dispositivos. Una primera versi\u00f3n de prueba firmada est\u00e1 publicada como versi\u00f3n preliminar en la p\u00e1gina de versiones de GitHub del proyecto. Todav\u00eda est\u00e1 en pruebas: espera detalles por pulir y cu\u00e9ntanos lo que encuentres. Nada cambia para la aplicaci\u00f3n web ni para las aplicaciones Subsonic."
            }
        }
    },
    // release-candidate:1.43.0
    "1.43.0": {
        "titles": {
            "Kima Hub 1.43.0 \u2014 Hearts and linked apps": "Kima Hub 1.43.0 \u2014 Corazones y aplicaciones vinculadas"
        },
        "summaries": {
            "Like songs with a heart in the web app, link an app to your account with a QR code instead of your password, and see and unlink your devices more easily. The server is also ready for the Kima Hub Android app, which is still being tested.": "Marca canciones con un coraz\u00f3n en la aplicaci\u00f3n web, vincula una aplicaci\u00f3n a tu cuenta con un c\u00f3digo QR en lugar de tu contrase\u00f1a, y consulta y desvincula tus dispositivos con m\u00e1s facilidad. El servidor tambi\u00e9n est\u00e1 listo para la aplicaci\u00f3n Kima Hub para Android, que a\u00fan est\u00e1 en pruebas."
        },
        "items": {
            "fork.1430.hearts": {
                "title": "Un coraz\u00f3n para tus canciones",
                "summary": "Marca canciones como favoritas en las listas de \u00e1lbumes y en el reproductor.",
                "body": "Las canciones tienen un coraz\u00f3n en las listas de \u00e1lbumes (en tabletas y pantallas grandes), en la barra del reproductor y en el reproductor a pantalla completa. T\u00f3calo para marcar una canci\u00f3n y vuelve a tocarlo para deshacerlo. Son los mismos favoritos que una aplicaci\u00f3n Subsonic como Symfonium muestra como estrellas: una estrella all\u00ed es un coraz\u00f3n aqu\u00ed, y al rev\u00e9s."
            },
            "fork.1430.link": {
                "title": "Vincular una aplicaci\u00f3n sin tu contrase\u00f1a",
                "summary": "Ajustes, Apps nativas, Vincular un dispositivo: un c\u00f3digo QR o un c\u00f3digo de un solo uso.",
                "body": "La p\u00e1gina que vincula una aplicaci\u00f3n a tu cuenta tiene ahora su sitio en Ajustes, en Apps nativas. Muestra un c\u00f3digo QR y un c\u00f3digo de un solo uso. La aplicaci\u00f3n que pide ser vinculada muestra un n\u00famero, y Kima muestra el mismo n\u00famero antes de que lo apruebes; as\u00ed sabes que apruebas tu propio dispositivo. La aplicaci\u00f3n recibe una clave propia; tu contrase\u00f1a nunca se guarda en ella."
            },
            "fork.1430.devices": {
                "title": "Reconocer y desvincular tus dispositivos",
                "summary": "La lista de dispositivos nombra la aplicaci\u00f3n detr\u00e1s de cada clave, y un cambio de contrase\u00f1a puede desvincularlo todo.",
                "body": "La lista de dispositivos vinculados indica qu\u00e9 aplicaci\u00f3n usa una clave, en cuanto esa aplicaci\u00f3n se ha conectado. Al cambiar tu contrase\u00f1a puedes marcar \u00abDesvincular tambi\u00e9n todas las aplicaciones y dispositivos\u00bb: cada aplicaci\u00f3n y cada cliente Subsonic tendr\u00e1 que vincularse de nuevo. Si no la marcas, nada cambia para ellos. \u00dasalo tras perder un tel\u00e9fono."
            },
            "fork.1430.android": {
                "title": "Listo para la aplicaci\u00f3n de Android",
                "summary": "El servidor ya tiene lo que necesita la aplicaci\u00f3n Kima Hub para Android. La aplicaci\u00f3n en s\u00ed a\u00fan no est\u00e1 publicada.",
                "body": "Se est\u00e1 creando y probando una aplicaci\u00f3n Kima Hub para Android: se vincula con tu propio servidor, reproduce tu biblioteca en segundo plano y comparte su cola con tus otros dispositivos. Esta versi\u00f3n del servidor contiene todo lo que esa aplicaci\u00f3n necesita. La aplicaci\u00f3n a\u00fan no se puede descargar; nada cambia para la aplicaci\u00f3n web ni para las aplicaciones Subsonic."
            }
        }
    },
    // release-candidate:1.42.0
    "1.42.0": {
        "titles": {
            "Kima Hub 1.42.0 \u2014 Cleaner and more reliable": "Kima Hub 1.42.0 \u2014 M\u00e1s ordenado y m\u00e1s fiable"
        },
        "summaries": {
            "Kima Connect makes way for casting to speakers and TVs, songs that moved on disk play again, and over a hundred bugs across the player, pages, Subsonic and the server are fixed.": "Kima Connect deja paso a la transmisi\u00f3n a altavoces y televisores, las canciones movidas vuelven a sonar y se corrigen m\u00e1s de cien errores del reproductor, las p\u00e1ginas, Subsonic y el servidor."
        },
        "items": {
            "fork.1420.casting": {
                "title": "Reproducir en altavoces y televisores",
                "summary": "El bot\u00f3n Connect es ahora un bot\u00f3n Cast para altavoces y televisores.",
                "body": "Kima Connect, que mov\u00eda la reproducci\u00f3n entre tus propios navegadores y tel\u00e9fonos, se ha eliminado. El bot\u00f3n del reproductor abre ahora directamente la lista de altavoces: elige un altavoz Chromecast, una barra de sonido o un televisor y Kima suena all\u00ed. Para seguir en otro dispositivo, abre Kima en \u00e9l y pulsa reproducir."
            },
            "fork.1420.moved": {
                "title": "Las canciones movidas vuelven a sonar",
                "summary": "Las canciones cuyo archivo se movi\u00f3 o renombr\u00f3 vuelven a sonar, con sus me gusta y listas.",
                "body": "Cuando un archivo se mov\u00eda o renombraba, Kima lo indexaba como una canci\u00f3n nueva y dejaba la entrada antigua como ausente. Las listas, los me gusta y el historial segu\u00edan apuntando a la entrada antigua, as\u00ed que esas canciones no sonaban y el Doctor de la biblioteca las contaba como ausentes. Kima ahora une esas entradas con el archivo en su nuevo lugar, autom\u00e1ticamente al arrancar y tras cada escaneo. Las canciones que de verdad faltan siguen apareciendo como ausentes."
            },
            "fork.1420.player": {
                "title": "Un reproductor m\u00e1s estable",
                "summary": "El modo aleatorio, el temporizador, avanzar dentro de una canci\u00f3n y el progreso de audiolibros funcionan como esperas.",
                "body": "El modo aleatorio conserva su orden tras recargar, el temporizador funciona tambi\u00e9n con el reproductor a pantalla completa cerrado, Siguiente funciona con repetir una, un clic en la barra de progreso salta una sola vez, y el progreso de audiolibros y podcasts se guarda al cambiar a otra cosa. Un salto en otro dispositivo ya no hace que este vuelva a sonar la canci\u00f3n anterior."
            },
            "fork.1420.apps": {
                "title": "Mejor con apps Subsonic",
                "summary": "Apps como Symfonium reciben los formatos, tasas de bits, podcasts y resultados de b\u00fasqueda que piden.",
                "body": "Los episodios de podcast suenan en apps Subsonic, se respeta la tasa de bits que pide la app, los resultados de b\u00fasqueda se desplazan sin saltos ni duplicados, y los cambios en las listas coinciden con lo que muestra la app."
            },
            "fork.1420.fixes": {
                "title": "Muchas correcciones",
                "summary": "Las sesiones sobreviven a un reinicio del servidor, las p\u00e1ginas se traducen por completo y se cierran varios huecos de permisos.",
                "body": "Sigues conectado cuando el servidor se reinicia un momento, arrastrar en las listas deja la canci\u00f3n donde la sueltas, las fechas de lanzamiento ya no retroceden un d\u00eda y hay m\u00e1s textos traducidos. En el servidor, los permisos se comprueban con m\u00e1s rigor, dos personas configurando Kima a la vez ya no pueden ser ambas administradoras, y las descargas de Discover se gestionan con m\u00e1s cuidado."
            }
        }
    },
    // release-candidate:1.41.2
    "1.41.2": {
        "titles": {
            "Kima Hub 1.41.2 \u2014 Casting that just works": "Kima Hub 1.41.2 \u2014 Transmitir sin complicaciones"
        },
        "summaries": {
            "While Kima plays on a speaker, the song you tap plays there; speakers are also found when you open Kima on your own domain; and player menus open over the side panel.": "Mientras Kima reproduce en un altavoz, la canci\u00f3n que tocas suena all\u00ed; los altavoces tambi\u00e9n se encuentran al abrir Kima en tu propio dominio; y los men\u00fas del reproductor se abren sobre el panel lateral."
        },
        "items": {
            "fork.1412.speaker-play": {
                "title": "La canci\u00f3n que eliges suena en el altavoz",
                "summary": "Una canci\u00f3n tocada durante la transmisi\u00f3n suena en el altavoz.",
                "body": "Mientras Kima reproduc\u00eda en un altavoz, una canci\u00f3n tocada empezaba en tu m\u00f3vil u ordenador y el altavoz segu\u00eda con la cola anterior. Ahora la canci\u00f3n que tocas y las siguientes suenan en el altavoz al que transmites. Reproducir, pausar, siguiente y anterior en el reproductor normal tambi\u00e9n controlan el altavoz. Al dejar de transmitir, las canciones vuelven a sonar en tu dispositivo. Consejo: si una app como Symfonium tambi\u00e9n transmit\u00eda al mismo altavoz, det\u00e9n primero la transmisi\u00f3n all\u00ed."
            },
            "fork.1412.find-anywhere": {
                "title": "Altavoces encontrados desde cualquier lugar",
                "summary": "Tus altavoces aparecen tambi\u00e9n al abrir Kima en tu propia direcci\u00f3n web.",
                "body": "Al abrir Kima en tu propia direcci\u00f3n web, por ejemplo a trav\u00e9s de un t\u00fanel o un proxy, Kima no sab\u00eda en qu\u00e9 red dom\u00e9stica buscar y el men\u00fa de transmisi\u00f3n quedaba vac\u00edo. Ahora Kima tambi\u00e9n prueba las redes que los routers dom\u00e9sticos usan por defecto y recuerda d\u00f3nde encontr\u00f3 tus altavoces, para que aparezcan sin escribir una direcci\u00f3n IP."
            },
            "fork.1412.menus": {
                "title": "Men\u00fas del reproductor sobre el panel lateral",
                "summary": "Sound Lab y el men\u00fa de transmisi\u00f3n se abren sobre el panel lateral.",
                "body": "Con el panel lateral derecho abierto, los men\u00fas Sound Lab y transmisi\u00f3n del reproductor se abr\u00edan detr\u00e1s. Ahora se abren encima."
            }
        }
    },
    // release-candidate:1.41.1
    "1.41.1": {
        "titles": {
            "Kima Hub 1.41.1 \u2014 Speakers without setup": "Kima Hub 1.41.1 \u2014 Altavoces sin configuraci\u00f3n"
        },
        "summaries": {
            "Kima now finds Chromecast speakers and TVs on your home network by itself: open the cast menu and tap your speaker.": "Kima ahora encuentra solo los altavoces y televisores Chromecast de tu red dom\u00e9stica: abre el men\u00fa de transmisi\u00f3n y toca tu altavoz."
        },
        "items": {
            "fork.1411.speakers": {
                "title": "Altavoces sin configuraci\u00f3n",
                "summary": "Tus altavoces aparecen solos en el men\u00fa de transmisi\u00f3n.",
                "body": "Abre el men\u00fa de transmisi\u00f3n junto al reproductor: Kima busca en la red dom\u00e9stica de tu m\u00f3vil u ordenador y muestra tus altavoces y televisores Chromecast, tambi\u00e9n barras de sonido con Chromecast integrado. Toca uno y la m\u00fasica suena all\u00ed. Ya no hace falta a\u00f1adir un altavoz por su direcci\u00f3n IP ni cambiar la red de Docker; esa opci\u00f3n sigue en \u00bfNo aparece tu altavoz? para el raro altavoz que no se encuentre."
            }
        }
    },
    // release-candidate:1.41.0
    "1.41.0": {
        "titles": {
            "Kima Hub 1.41.0 \u2014 Play on your speakers": "Kima Hub 1.41.0 \u2014 Reproduce en tus altavoces"
        },
        "summaries": {
            "Kima now plays on Chromecast speakers and TVs from the server, the way Spotify Connect works, and Subsonic apps such as Symfonium see every song in your playlists again.": "Kima ahora reproduce desde el servidor en altavoces y televisores Chromecast, como Spotify Connect, y las apps de Subsonic como Symfonium vuelven a ver todas las canciones de tus listas."
        },
        "items": {
            "fork.1410.speakers": {
                "title": "Reproduce en tus altavoces",
                "summary": "Elige un altavoz o televisor en el men\u00fa de transmisi\u00f3n; el servidor de Kima reproduce en \u00e9l y tu m\u00f3vil es el mando.",
                "body": "Abre el men\u00fa de transmisi\u00f3n junto al reproductor y elige un dispositivo en Altavoces y televisores. Tu cola sigue all\u00ed desde la canci\u00f3n actual. El servidor de Kima reproduce directamente en el altavoz, as\u00ed que la m\u00fasica contin\u00faa cuando el m\u00f3vil se bloquea o se aleja, y funciona en cualquier navegador, tambi\u00e9n en iPhone. Anterior, reproducir/pausar, siguiente, avanzar y volumen van directamente al altavoz, y en cada p\u00e1gina aparece una barra Sonando en. Si Kima no encuentra tu altavoz, un administrador lo a\u00f1ade en ese mismo men\u00fa con su direcci\u00f3n IP; la app Google Home la muestra en los ajustes del altavoz. Esto sustituye la transmisi\u00f3n desde Chrome."
            },
            "fork.1410.symfonium": {
                "title": "Todas las canciones en las listas de Symfonium",
                "summary": "Apps como Symfonium vuelven a ver las listas completas.",
                "body": "Una sincronizaci\u00f3n completa de apps como Symfonium pod\u00eda alcanzar el l\u00edmite de peticiones por minuto de Kima, y las peticiones rechazadas dejaban canciones fuera de la biblioteca de la app y, con ello, de sus listas. El l\u00edmite ahora es tan amplio como el de la app web y las portadas ya no cuentan. Haz una sincronizaci\u00f3n completa en la app una vez despu\u00e9s de actualizar."
            }
        }
    },
    // release-candidate:1.40.0
    "1.40.0": {
        "titles": {
            "Kima Hub 1.40.0 \u2014 Cast to a Chromecast": "Kima Hub 1.40.0 \u2014 Transmitir a un Chromecast"
        },
        "summaries": {
            "Cast your queue to a Chromecast, use the cast menu comfortably on phones, and keep Subsonic apps such as Symfonium playing from song to song.": "Transmite tu cola a un Chromecast, usa el men\u00fa de transmisi\u00f3n c\u00f3modamente en el m\u00f3vil y deja que apps de Subsonic como Symfonium pasen de una canci\u00f3n a otra."
        },
        "items": {
            "fork.1400.chromecast": {
                "title": "Transmitir a un Chromecast",
                "summary": "Reproduce tu cola en un Chromecast desde el men\u00fa de transmisi\u00f3n, en Chrome.",
                "body": "Abre el men\u00fa de transmisi\u00f3n y elige Transmitir a un Chromecast. Tu cola suena en el Chromecast desde la canci\u00f3n y la posici\u00f3n actuales, y la m\u00fasica del m\u00f3vil u ordenador se pausa. Durante la transmisi\u00f3n, el men\u00fa ofrece anterior, reproducir/pausar, siguiente y Detener transmisi\u00f3n. Funciona en Chrome en Android y en ordenadores; los navegadores de iPhone y Firefox no pueden transmitir. Los podcasts y audiolibros a\u00fan no se pueden transmitir."
            },
            "fork.1400.connectmobile": {
                "title": "El men\u00fa de transmisi\u00f3n cabe en el m\u00f3vil",
                "summary": "El men\u00fa de transmisi\u00f3n ya no se sale de la pantalla en el m\u00f3vil.",
                "body": "En el m\u00f3vil, el men\u00fa de transmisi\u00f3n se sal\u00eda por el borde izquierdo de la pantalla. Ahora se abre a lo ancho de la pantalla y se desplaza si es m\u00e1s alto que ella. En ordenadores se abre junto al bot\u00f3n como antes."
            },
            "fork.1400.subsonic": {
                "title": "Las apps de Subsonic siguen sonando",
                "summary": "Apps como Symfonium ya no se detienen al final de una canci\u00f3n.",
                "body": "Apps como Symfonium hacen muchas peticiones mientras sincronizan tu biblioteca y cargan portadas. Cuando una app alcanzaba el l\u00edmite por minuto de Kima, se rechazaba la petici\u00f3n de la siguiente canci\u00f3n y la reproducci\u00f3n se deten\u00eda hasta que pulsabas siguiente. Reproducir y descargar canciones ya no cuenta para ese l\u00edmite. Una canci\u00f3n cuyo archivo no se puede leer a mitad ya no deja la app esperando sin fin, y los archivos m4a y Ogg indican su formato real."
            }
        }
    },
    // release-candidate:1.39.1
    "1.39.1": {
        "titles": {
            "Kima Hub 1.39.1 \u2014 The right song in the player": "Kima Hub 1.39.1 \u2014 La canci\u00f3n correcta en el reproductor"
        },
        "summaries": {
            "While a song preview plays, the player now shows that song instead of the paused one.": "Mientras suena una vista previa, el reproductor muestra esa canci\u00f3n en lugar de la pausada."
        },
        "items": {
            "fork.1391.preview": {
                "title": "Las vistas previas aparecen en el reproductor",
                "summary": "El reproductor muestra la canci\u00f3n de la vista previa, no la pausada.",
                "body": "Las canciones marcadas como vista previa no est\u00e1n en tu biblioteca, as\u00ed que Kima reproduce un fragmento y pausa tu m\u00fasica. El reproductor segu\u00eda mostrando la canci\u00f3n pausada y parec\u00eda que sonaba la equivocada. Ahora el reproductor muestra la canci\u00f3n de la vista previa con Vista previa en reproducci\u00f3n, el bot\u00f3n de reproducir pasa a ser Detener vista previa y la fila de la vista previa queda resaltada. Al detener la vista previa, tu m\u00fasica contin\u00faa como antes."
            }
        }
    },
    // release-candidate:1.39.0
    "1.39.0": {
        "titles": {
            "Kima Hub 1.39.0 \u2014 A leaner image": "Kima Hub 1.39.0 \u2014 Una imagen m\u00e1s ligera"
        },
        "summaries": {
            "The all-in-one image drops a second Python, removing 21 HIGH scanner findings.": "La imagen todo en uno deja de incluir un segundo Python y tiene 21 avisos HIGH menos."
        },
        "items": {
            "fork.1390.image": {
                "title": "Un Python en lugar de dos",
                "summary": "La imagen ya no incluye el Python 3.13 adicional de Debian.",
                "body": "Supervisor, el gestor de procesos que mantiene en marcha los servicios de Kima, ahora usa el Python 3.11 propio de la imagen en lugar de a\u00f1adir un segundo Python. El an\u00e1lisis de la imagen baja de 516 a 495 avisos HIGH. No cambia nada en el funcionamiento de Kima y no hay migraci\u00f3n de base de datos."
            }
        }
    },
    // release-candidate:1.38.0
    "1.38.0": {
        "titles": {
            "Kima Hub 1.38.0 \u2014 Your language, everywhere": "Kima Hub 1.38.0 \u2014 Tu idioma, en todas partes"
        },
        "summaries": {
            "Your language now follows your account to every device, pages load lighter, and What's New speaks German, French and Spanish.": "Tu idioma ahora sigue a tu cuenta en cada dispositivo, las p\u00e1ginas pesan menos y las novedades hablan alem\u00e1n, franc\u00e9s y espa\u00f1ol."
        },
        "items": {
            "fork.1380.account": {
                "title": "Tu idioma en cada dispositivo",
                "summary": "Kima recuerda tu idioma en tu cuenta.",
                "body": "Cuando has iniciado sesi\u00f3n, el idioma que eliges se guarda en tu cuenta. Inicia sesi\u00f3n en otro m\u00f3vil, ordenador o televisor y Kima se abre al instante en ese idioma. Un idioma que Kima solo dedujo de tu navegador nunca se guarda."
            },
            "fork.1380.lighter": {
                "title": "P\u00e1ginas m\u00e1s ligeras",
                "summary": "Las p\u00e1ginas en tu idioma son m\u00e1s peque\u00f1as y cargan m\u00e1s r\u00e1pido.",
                "body": "Kima ya no mete toda la traducci\u00f3n en cada p\u00e1gina. Tu navegador la descarga una vez y la conserva, y las p\u00e1ginas siguen apareciendo al instante en tu idioma, sin pasar antes por el ingl\u00e9s."
            },
            "fork.1380.copy": {
                "title": "Mejor alem\u00e1n, franc\u00e9s y espa\u00f1ol",
                "summary": "Las novedades en tu idioma y traducciones m\u00e1s naturales.",
                "body": "Las novedades ahora tambi\u00e9n aparecen en alem\u00e1n, franc\u00e9s y espa\u00f1ol. Las traducciones se revisaron: un solo t\u00e9rmino por concepto, etiquetas de botones m\u00e1s cortas y algunas frases corregidas, entre ellas la l\u00ednea de Descubrir en Estad\u00edsticas."
            }
        }
    },
    // release-candidate:1.37.0
    "1.37.0": {
        "titles": {
            "Kima Hub 1.37.0 \u2014 Your language from the first page": "Kima Hub 1.37.0 \u2014 Tu idioma desde la primera p\u00e1gina"
        },
        "summaries": {
            "Kima opens in your browser's language and shows it straight away, without English first.": "Kima se abre en el idioma de tu navegador y lo muestra al instante, sin pasar antes por el ingl\u00e9s."
        },
        "items": {
            "fork.1370.detect": {
                "title": "Tu idioma desde el principio",
                "summary": "Quien visita Kima por primera vez lo ve en el idioma de su navegador.",
                "body": "En la primera visita, Kima usa el idioma de tu navegador si est\u00e1 disponible: alem\u00e1n, franc\u00e9s, espa\u00f1ol o neerland\u00e9s; si no, ingl\u00e9s. El idioma que elijas t\u00fa siempre tiene prioridad y se recuerda en este navegador.",
                "links": {
                    "/settings": "Elegir idioma"
                }
            },
            "fork.1370.noflash": {
                "title": "Sin destello en ingl\u00e9s",
                "summary": "Las p\u00e1ginas aparecen al instante en tu idioma.",
                "body": "Kima ahora genera cada p\u00e1gina en tu idioma antes de que llegue al navegador, as\u00ed que ya no ves texto en ingl\u00e9s un momento mientras carga la traducci\u00f3n. Las elecciones que hiciste antes se conservan autom\u00e1ticamente.",
                "links": {
                    "/settings": "Abrir ajustes"
                }
            }
        }
    },
    // release-candidate:1.36.0
    "1.36.0": {
        "titles": {
            "Kima Hub 1.36.0 \u2014 Speaks your language": "Kima Hub 1.36.0 \u2014 Habla tu idioma"
        },
        "summaries": {
            "Kima now speaks German, French and Spanish too, and loads only the language you use.": "Kima ahora tambi\u00e9n habla alem\u00e1n, franc\u00e9s y espa\u00f1ol, y solo carga el idioma que usas."
        },
        "items": {
            "fork.1360.languages": {
                "title": "Deutsch, Fran\u00e7ais, Espa\u00f1ol",
                "summary": "Elige alem\u00e1n, franc\u00e9s o espa\u00f1ol adem\u00e1s de ingl\u00e9s y neerland\u00e9s.",
                "body": "Todas las pantallas de Kima est\u00e1n ahora disponibles en alem\u00e1n, franc\u00e9s y espa\u00f1ol. Elige tu idioma en la barra superior, el men\u00fa m\u00f3vil o los ajustes; se guarda en este navegador. Las fechas, los n\u00fameros, los tiempos relativos y las etiquetas de Estad\u00edsticas siguen tu elecci\u00f3n.",
                "links": {
                    "/settings": "Elegir idioma"
                }
            },
            "fork.1360.lighter": {
                "title": "M\u00e1s ligero para todos",
                "summary": "Kima solo descarga el idioma que usas.",
                "body": "Cada idioma se carga ahora solo cuando alguien lo elige, tambi\u00e9n el neerland\u00e9s. Las p\u00e1ginas en ingl\u00e9s ya no descargan traducciones, y un idioma guardado empieza a cargarse antes de que aparezca la p\u00e1gina. Las frases con un nombre o un n\u00famero se traducen ahora completas, para que cada idioma pueda usar su propio orden de palabras.",
                "links": {
                    "/stats": "Abrir Estad\u00edsticas"
                }
            }
        }
    },
};

const RELEASE_COPY: Partial<Record<Locale, Record<string, VersionCopy>>> = { nl: dutch, de: german, fr: french, es: spanish };

const sourcePinnedSafetyCopy: Record<string, Record<string, Partial<Record<"discloses" | "confirmMessage", string>>>> = {
    "1.11.0": {
        "engine.wipe": {
            confirmMessage:
                "Clears what Kima worked out about your music: which recording each track is, audio analysis, vibe data, the " +
                "vibe map, artist bios and similar artists. Then it works it all out again with the new engine. Your music, playlists, plays, likes and edits stay. " +
                "Takes a few hours on a large library; the vibe map is back when it finishes.",
        },
        "gpu.accelerate": {
            discloses:
                "Kima downloads twelve pinned packages (about 2 GB) from PyPI, checks every file against a fixed " +
                "fingerprint, and installs them in your data folder, where they take about 3.4 GB. Nothing about " +
                "your library leaves your server.",
        },
    },
};

/**
 * Translate only the in-app editorial *display fields*. Saved decisions,
 * API identifiers, authorization flags, commands and link URLs are returned
 * unchanged. Missing/unknown content retains the server's English source.
 */
export function localizeRelease<T extends ReleaseForCopy>(release: T, locale: Locale): T {
    const copy = RELEASE_COPY[locale]?.[release.version];
    if (!copy) return release;

    const items = release.items.map((item) => {
        const itemCopy = copy.items[item.key];
        if (!itemCopy) return item;
        const { links: translatedLinks, ...display } = itemCopy;
        const originalFields = item as unknown as Record<string, unknown>;
        const safetyCopy = sourcePinnedSafetyCopy[release.version]?.[item.key];
        const safeDisplay = Object.fromEntries(
            Object.entries(display).filter(([field]) => {
                const source = originalFields[field];
                // Never introduce an optional field the server did not send.
                if (typeof source !== "string") return false;
                if (field === "discloses" || field === "confirmMessage") {
                    // A missing review baseline must also fail closed.
                    return source === safetyCopy?.[field];
                }
                return true;
            }),
        );
        return {
            ...item,
            ...safeDisplay,
            links: item.links
                ? item.links.map((link) => ({
                      ...link,
                      label: translatedLinks?.[link.href] ?? link.label,
                  }))
                : item.links,
        };
    });

    return {
        ...release,
        title: copy.titles[release.title] ?? release.title,
        summary: copy.summaries[release.summary] ?? release.summary,
        note: release.note && copy.noteBody && release.note.from === "Kevin"
            ? { ...release.note, body: copy.noteBody }
            : release.note,
        items,
    } as T;
}

/** Helper used by the release gate for a destructive action confirmation. */
export function localizeReleaseItem<T extends ReleaseForCopy["items"][number]>(
    version: string,
    item: T,
    locale: Locale,
): T {
    const translated = localizeRelease({
        version,
        title: "",
        summary: "",
        items: [item],
    }, locale);
    return translated.items[0] as T;
}
