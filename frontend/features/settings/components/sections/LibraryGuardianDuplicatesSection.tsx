"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/lib/auth-context";
import { useLanguage } from "@/lib/i18n/language-context";
import type { Locale } from "@/lib/i18n/locales";
import { api, type GuardianEvidence, type LibraryGuardianDuplicateReport } from "@/lib/api";
import { settingsButtonClass } from "../ui";

const COPY = {
    en: {
        title: "Library Guardian — potential duplicate recordings",
        description: "Compare tracks with the same MusicBrainz recording ID. These may be different album editions, so do not delete anything based only on this report.",
        action: "Inspect possible duplicates",
        refresh: "Check again",
        inspecting: "Checking indexed recording evidence...",
        failed: "Duplicate check failed. Nothing in the library was changed.",
        empty: "No repeated MusicBrainz recording IDs found among available local tracks.",
        candidates: "recording groups to review",
        copies: "indexed copies",
        more: "Additional groups exist. Only the most frequently repeated recordings are shown.",
        sample: "Examples",
        album: "Review album",
        duration: "Duration",
        path: "Indexed file path",
        warning: "Read-only. A matching recording ID or acoustic fingerprint does not prove files are byte-identical or safe to remove.",
        basis: "Based on the last index. No new disk scan was performed.",
        evidence: {
            "matching-acoustic-fingerprint": "Matching acoustic signature and similar duration",
            "same-recording-close-duration": "Same recording ID, title and similar duration",
            "shared-recording-id": "Same recording ID; versions may differ",
        },
    },
    nl: {
        title: "Library Guardian — mogelijke dubbele opnames",
        description: "Vergelijk nummers met dezelfde MusicBrainz-opname-ID. Verschillende albumuitgaven kunnen terecht naast elkaar bestaan; verwijder niets alleen op basis van dit rapport.",
        action: "Mogelijke dubbelen controleren",
        refresh: "Opnieuw controleren",
        inspecting: "Geïndexeerde opnames worden vergeleken...",
        failed: "Controle mislukt. Er is niets aan de bibliotheek gewijzigd.",
        empty: "Geen herhaalde MusicBrainz-opname-ID's gevonden bij beschikbare lokale nummers.",
        candidates: "groepen om te controleren",
        copies: "geïndexeerde exemplaren",
        more: "Er zijn meer groepen. Alleen de meest voorkomende worden getoond.",
        sample: "Voorbeelden",
        album: "Album bekijken",
        duration: "Speelduur",
        path: "Geïndexeerd bestandspad",
        warning: "Alleen-lezen. Dezelfde opname-ID of akoestische vingerafdruk bewijst niet dat bestanden byte-identiek zijn of veilig verwijderd kunnen worden.",
        basis: "Gebaseerd op de laatste indexering. Er is geen nieuwe schijfscan uitgevoerd.",
        evidence: {
            "matching-acoustic-fingerprint": "Gelijke akoestische kenmerken en vergelijkbare speelduur",
            "same-recording-close-duration": "Dezelfde opname-ID, titel en vergelijkbare speelduur",
            "shared-recording-id": "Dezelfde opname-ID; uitvoeringen kunnen verschillen",
        },
    },
    de: {
        title: "Library Guardian – mögliche doppelte Aufnahmen",
        description: "Vergleiche Titel mit derselben MusicBrainz-Aufnahme-ID. Es kann sich um verschiedene Albumausgaben handeln, lösche also nichts allein auf Grundlage dieses Berichts.",
        action: "Mögliche Duplikate prüfen",
        refresh: "Erneut prüfen",
        inspecting: "Indexierte Aufnahmedaten werden geprüft...",
        failed: "Duplikatprüfung fehlgeschlagen. In der Bibliothek wurde nichts geändert.",
        empty: "Unter den verfügbaren lokalen Titeln wurden keine mehrfachen MusicBrainz-Aufnahme-IDs gefunden.",
        candidates: "Aufnahmegruppen zu prüfen",
        copies: "indexierte Kopien",
        more: "Es gibt weitere Gruppen. Nur die am häufigsten wiederholten Aufnahmen werden angezeigt.",
        sample: "Beispiele",
        album: "Album ansehen",
        duration: "Dauer",
        path: "Indexierter Dateipfad",
        warning: "Nur Lesezugriff. Eine übereinstimmende Aufnahme-ID oder ein akustischer Fingerabdruck beweist nicht, dass Dateien byte-identisch sind oder sicher entfernt werden können.",
        basis: "Basiert auf der letzten Indexierung. Es wurde kein neuer Festplattenscan durchgeführt.",
        evidence: {
            "matching-acoustic-fingerprint": "Übereinstimmende akustische Signatur und ähnliche Dauer",
            "same-recording-close-duration": "Gleiche Aufnahme-ID, gleicher Titel und ähnliche Dauer",
            "shared-recording-id": "Gleiche Aufnahme-ID; Darbietungen können sich unterscheiden",
        },
    },
    fr: {
        title: "Library Guardian — enregistrements potentiellement en double",
        description: "Compare les titres ayant le même identifiant d'enregistrement MusicBrainz. Il peut s'agir d'éditions d'album différentes : ne supprimez rien sur la seule base de ce rapport.",
        action: "Examiner les doublons possibles",
        refresh: "Vérifier à nouveau",
        inspecting: "Vérification des données d'enregistrement indexées...",
        failed: "La recherche de doublons a échoué. Rien n'a été modifié dans la bibliothèque.",
        empty: "Aucun identifiant d'enregistrement MusicBrainz répété parmi les titres locaux disponibles.",
        candidates: "groupes d'enregistrements à examiner",
        copies: "copies indexées",
        more: "D'autres groupes existent. Seuls les enregistrements les plus souvent répétés sont affichés.",
        sample: "Exemples",
        album: "Voir l'album",
        duration: "Durée",
        path: "Chemin du fichier indexé",
        warning: "Lecture seule. Un identifiant d'enregistrement ou une empreinte acoustique identique ne prouve pas que les fichiers sont identiques à l'octet près ni qu'ils peuvent être supprimés sans risque.",
        basis: "Basé sur la dernière indexation. Aucune nouvelle analyse du disque n'a été effectuée.",
        evidence: {
            "matching-acoustic-fingerprint": "Signature acoustique identique et durée similaire",
            "same-recording-close-duration": "Même identifiant d'enregistrement, même titre et durée similaire",
            "shared-recording-id": "Même identifiant d'enregistrement ; les interprétations peuvent différer",
        },
    },
    es: {
        title: "Library Guardian: posibles grabaciones duplicadas",
        description: "Compara canciones con el mismo ID de grabación de MusicBrainz. Pueden ser ediciones distintas de un álbum, así que no elimines nada basándote solo en este informe.",
        action: "Revisar posibles duplicados",
        refresh: "Volver a comprobar",
        inspecting: "Comprobando los datos de grabación indexados...",
        failed: "La comprobación de duplicados falló. No se ha cambiado nada en la biblioteca.",
        empty: "No se encontraron IDs de grabación de MusicBrainz repetidos entre las canciones locales disponibles.",
        candidates: "grupos de grabaciones para revisar",
        copies: "copias indexadas",
        more: "Hay más grupos. Solo se muestran las grabaciones que más se repiten.",
        sample: "Ejemplos",
        album: "Ver álbum",
        duration: "Duración",
        path: "Ruta del archivo indexado",
        warning: "Solo lectura. Que coincida el ID de grabación o la huella acústica no demuestra que los archivos sean idénticos byte a byte ni que se puedan eliminar con seguridad.",
        basis: "Basado en la última indexación. No se ha realizado un nuevo escaneo del disco.",
        evidence: {
            "matching-acoustic-fingerprint": "Firma acústica coincidente y duración similar",
            "same-recording-close-duration": "Mismo ID de grabación, título y duración similar",
            "shared-recording-id": "Mismo ID de grabación; las interpretaciones pueden variar",
        },
    },
} satisfies Record<Locale, {
    title: string; description: string; action: string; refresh: string;
    inspecting: string; failed: string; empty: string; candidates: string;
    copies: string; more: string; sample: string; album: string;
    duration: string; path: string; warning: string; basis: string;
    evidence: Record<GuardianEvidence, string>;
}>;

function durationLabel(seconds: number): string {
    if (!Number.isFinite(seconds) || seconds < 0) return "—";
    const mins = Math.floor(seconds / 60);
    return `${mins}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
}

export function LibraryGuardianDuplicatesSection() {
    const { user } = useAuth();
    const { locale } = useLanguage();
    const text = COPY[locale];
    const ownerId = user?.id ?? null;
    const [snapshot, setSnapshot] = useState<{ ownerId: string; data: LibraryGuardianDuplicateReport } | null>(null);
    const [pending, setPending] = useState<{ ownerId: string; controller: AbortController } | null>(null);
    const [failedOwner, setFailedOwner] = useState<string | null>(null);
    const pendingRef = useRef<AbortController | null>(null);

    useEffect(() => () => {
        pendingRef.current?.abort();
        pendingRef.current = null;
    }, [ownerId]);

    const report = snapshot?.ownerId === ownerId ? snapshot.data : null;
    const loading = !!ownerId && !!pending && pending.ownerId === ownerId && !pending.controller.signal.aborted;
    const failed = !!ownerId && failedOwner === ownerId;

    const inspect = async () => {
        if (!ownerId || loading) return;
        pendingRef.current?.abort();
        const controller = new AbortController();
        pendingRef.current = controller;
        setPending({ ownerId, controller });
        setFailedOwner(null);
        try {
            const result = await api.getLibraryGuardianDuplicates(8, controller.signal);
            if (!controller.signal.aborted) setSnapshot({ ownerId, data: result });
        } catch {
            if (!controller.signal.aborted) {
                setSnapshot(null);
                setFailedOwner(ownerId);
            }
        } finally {
            if (!controller.signal.aborted) setPending(null);
            if (pendingRef.current === controller) pendingRef.current = null;
        }
    };

    const format = (n: number) => new Intl.NumberFormat(locale).format(n);

    return (
        <section className="space-y-3 rounded-control border border-hairline bg-white/[0.03] p-4" aria-label={text.title}>
            <div className="space-y-1">
                <h3 className="text-base font-semibold text-[var(--text-primary)]">{text.title}</h3>
                <p className="text-xs leading-relaxed text-[var(--text-secondary)]">{text.description}</p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
                <button type="button" onClick={() => { void inspect(); }}
                    disabled={!ownerId || loading}
                    className={settingsButtonClass("secondary")}>
                    {loading ? text.inspecting : report ? text.refresh : text.action}
                </button>
                {report && <time dateTime={report.generatedAt} className="text-xs text-[var(--text-muted)]">
                    {new Date(report.generatedAt).toLocaleString(locale)}
                </time>}
            </div>
            {loading && <p role="status" className="text-xs text-[var(--text-secondary)]">{text.inspecting}</p>}
            {failed && <p role="alert" className="text-xs text-danger-light">{text.failed}</p>}
            {report && (
                <div className="space-y-3" aria-live="polite">
                    <p className="text-sm text-[var(--text-primary)]">
                        {format(report.candidates.length)} {text.candidates}
                    </p>
                    {report.candidates.length === 0 && <p className="text-xs text-[var(--text-secondary)]">{text.empty}</p>}
                    {report.hasMore && <p className="text-xs text-[var(--text-secondary)]">{text.more}</p>}
                    <div className="space-y-2">
                        {report.candidates.map(candidate => (
                            <details key={candidate.recordingMbid} className="rounded-control border border-hairline bg-white/[0.03] p-3">
                                <summary className="cursor-pointer space-y-1 text-sm">
                                    <span className="block font-semibold text-[var(--text-primary)]">
                                        {candidate.tracks[0]?.artistName} — {candidate.tracks[0]?.title}
                                    </span>
                                    <span className="block text-xs text-[var(--text-secondary)]">
                                        {format(candidate.indexedCopies)} {text.copies} · {text.evidence[candidate.evidence]}
                                    </span>
                                </summary>
                                <ul className="mt-3 space-y-2">
                                    {candidate.tracks.map(track => (
                                        <li key={track.id} className="rounded-md bg-white/[0.03] p-3">
                                            <p className="text-sm font-medium text-[var(--text-primary)]">{track.title}</p>
                                            <p className="text-xs text-[var(--text-secondary)]">{track.artistName} · {track.albumTitle}</p>
                                            <p className="mt-1 text-xs text-[var(--text-muted)]">{text.duration}: {durationLabel(track.duration)}</p>
                                            <p className="break-all text-xs text-[var(--text-muted)]">{text.path}: {track.filePath}</p>
                                            <Link href={`/album/${encodeURIComponent(track.albumId)}`}
                                                className="mt-2 inline-flex min-h-10 items-center text-sm text-brand-fg underline-offset-4 hover:underline">
                                                {text.album}
                                            </Link>
                                        </li>
                                    ))}
                                </ul>
                                <p className="mt-2 break-all text-xs text-[var(--text-muted)]">
                                    MusicBrainz: {candidate.recordingMbid}
                                </p>
                            </details>
                        ))}
                    </div>
                </div>
            )}
            <p className="text-xs leading-relaxed text-[var(--text-muted)]">{text.warning}</p>
            <p className="text-xs text-[var(--text-muted)]">{text.basis}</p>
        </section>
    );
}
