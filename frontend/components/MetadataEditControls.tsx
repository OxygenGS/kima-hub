"use client";

import { ComponentProps, lazy, Suspense } from "react";
import type { MetadataEditor as Editor } from "@/components/MetadataEditor";
import { useLanguage } from "@/lib/i18n/language-context";

// The editor is a modal opened on demand, so it loads only when a page can show it.
const MetadataEditor = lazy(() => import("@/components/MetadataEditor").then((mod) => ({ default: mod.MetadataEditor })));
const ArtworkStudio = lazy(() => import("@/features/artwork/ArtworkStudio").then((mod) => ({ default: mod.ArtworkStudio })));

type MetadataEditControlsProps = ComponentProps<typeof Editor> & {
    edited: boolean;
    editable: boolean;
    /** Album or artist artwork, for the admin-only Artwork Studio. */
    artwork?: {
        name: string;
        currentValue?: string | null;
        hasOverride: boolean;
    };
};

/** The "edited" mark and the edit button beside an album or artist title. */
export function MetadataEditControls({ edited, editable, artwork, ...editor }: MetadataEditControlsProps) {
    const { t } = useLanguage();
    const artworkKind = editor.type === "album" || editor.type === "artist" ? editor.type : null;
    return (
        <>
            {edited && (
                <span className="px-2 py-0.5 text-xs bg-white/10 text-[var(--text-secondary)] rounded-full border border-white/10 shrink-0">
                    {t("Edited")}
                </span>
            )}
            {editable && (
                <Suspense fallback={null}>
                    <MetadataEditor {...editor} />
                    {artwork && artworkKind && (
                        <ArtworkStudio
                            kind={artworkKind}
                            id={editor.id}
                            name={artwork.name}
                            currentValue={artwork.currentValue}
                            hasOverride={artwork.hasOverride}
                            onChanged={() => editor.onSave?.(null)}
                        />
                    )}
                </Suspense>
            )}
        </>
    );
}
