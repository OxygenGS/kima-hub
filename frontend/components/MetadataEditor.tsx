"use client";

import { useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Edit, X, Save } from "lucide-react";
import { api } from "@/lib/api";
import { useLanguage } from "@/lib/i18n/language-context";
import { notify } from "@/lib/notify";
import { GradientSpinner } from "./ui/GradientSpinner";
import { Button } from "@/components/ui/Button";
import { useDialog } from "@/hooks/useDialog";
import { CachedImage } from "@/components/ui/CachedImage";
import { buildMetadataPatch, type MetadataBaseline } from "@/lib/metadataEdit";

interface MetadataEditorProps {
    type: "artist" | "album" | "track";
    id: string;
    currentData: {
        name?: string;
        title?: string;
        bio?: string;
        genres?: string[];
        year?: number;
        mbid?: string;
        rgMbid?: string;
        coverUrl?: string;
        heroUrl?: string;
        // Original values for comparison (when user overrides exist)
        _originalName?: string;
        _originalBio?: string | null;
        _originalGenres?: string[];
        _originalHeroUrl?: string | null;
        _originalTitle?: string;
        _originalYear?: number | null;
        _originalCoverUrl?: string | null;
        _hasUserOverrides?: boolean;
        /** The stored overrides (null when unset), so saving sends only real changes. */
        _overrides?: MetadataBaseline["override"];
    };
    onSave?: (updatedData: Record<string, unknown> | null) => void;
}

/** An http(s) address of at most 2048 characters without spaces, as the server requires. */
export function isHttpImageUrl(value: string): boolean {
    if (value.length > 2048 || /\s/.test(value)) return false;
    try {
        const url = new URL(value);
        return (url.protocol === "http:" || url.protocol === "https:") && !url.username && !url.password;
    } catch {
        return false;
    }
}

/** Images Kima stores itself (`native:` ids) are internal; they are changed in the Artwork Studio. */
export function isStoredImage(value: string | null | undefined): boolean {
    return typeof value === "string" && value.trim().startsWith("native:");
}

/** A pencil button that opens a dialog for editing artist, album or track metadata. */
export function MetadataEditor({
    type,
    id,
    currentData,
    onSave,
}: MetadataEditorProps) {
    const { t } = useLanguage();
    const [isOpen, setIsOpen] = useState(false);
    const [isSaving, setIsSaving] = useState(false);
    const [isResetting, setIsResetting] = useState(false);
    const [formData, setFormData] = useState(currentData);
    const hasOverrides = currentData._hasUserOverrides ?? false;

    const imageKey = type === "artist" ? "heroUrl" : type === "album" ? "coverUrl" : null;
    // The URL field never shows internal stored-image ids; it starts empty instead.
    const editableData = () =>
        imageKey && isStoredImage(currentData[imageKey]) ? { ...currentData, [imageKey]: "" } : currentData;

    const handleOpen = () => {
        setFormData(editableData());
        setIsOpen(true);
    };

    const handleClose = () => {
        setIsOpen(false);
        setFormData(currentData);
    };

    const dialogRef = useRef<HTMLDivElement>(null);
    useDialog(dialogRef, isOpen, handleClose);

    const handleReset = async () => {
        if (
            !confirm(
                t("reset all metadata to original values? this cannot be undone.")
            )
        ) {
            return;
        }

        setIsResetting(true);
        try {
            if (type === "artist") {
                await api.resetArtistMetadata(id);
            } else if (type === "album") {
                await api.resetAlbumMetadata(id);
            } else {
                await api.resetTrackMetadata(id);
            }

            onSave?.(null);
            setIsOpen(false);
        } catch (error: unknown) {
            notify.error(t("Failed to reset metadata"), { message: error instanceof Error ? error.message : undefined });
        } finally {
            setIsResetting(false);
        }
    };

    const imageField = type === "artist" ? "heroUrl" : type === "album" ? "coverUrl" : null;
    const imageValue = imageField ? (formData[imageField] ?? "").trim() : "";
    const storedImage = !!imageField && isStoredImage(currentData[imageField]);
    const imageBaseline = storedImage || !imageField ? "" : (currentData[imageField] ?? "").trim();
    const imageChanged = !!imageField && imageValue !== imageBaseline;
    // The server accepts only http(s) addresses here; uploads go through the Artwork Studio.
    const imageInvalid = imageChanged && imageValue !== "" && !isHttpImageUrl(imageValue);

    const handleSave = async () => {
        if (imageInvalid) return;
        setIsSaving(true);
        try {
            // Only send what was edited, so saving the genres never freezes the
            // name, bio or year (or turns the automatic picture into a manual
            // override) and later enrichment still shows.
            const payload: Record<string, string | number | string[] | null> = buildMetadataPatch(
                type,
                formData,
                {
                    canonical: {
                        name: currentData._originalName,
                        title: currentData._originalTitle,
                        bio: currentData._originalBio,
                        year: currentData._originalYear,
                        genres: currentData._originalGenres,
                    },
                    override: currentData._overrides ?? {},
                },
            );
            if (imageField && imageChanged) payload[imageField] = imageValue;
            const mbidField = type === "album" ? "rgMbid" : "mbid";
            const mbidValue = (formData[mbidField] ?? "").trim();
            if (mbidValue !== "" && mbidValue !== (currentData[mbidField] ?? "").trim()) {
                payload[mbidField] = mbidValue;
            }
            if (Object.keys(payload).length === 0) {
                setIsOpen(false);
                return;
            }
            let response;
            if (type === "artist") {
                response = await api.updateArtistMetadata(id, payload as Parameters<typeof api.updateArtistMetadata>[1]);
            } else if (type === "album") {
                response = await api.updateAlbumMetadata(id, payload as Parameters<typeof api.updateAlbumMetadata>[1]);
            } else {
                response = await api.updateTrackMetadata(id, payload);
            }

            onSave?.(response);
            setIsOpen(false);
        } catch (error: unknown) {
            notify.error(t("Failed to update metadata"), { message: error instanceof Error ? error.message : undefined });
        } finally {
            setIsSaving(false);
        }
    };

    const handleChange = (field: string, value: string | number | string[] | null) => {
        setFormData((prev) => ({ ...prev, [field]: value }));
    };

    return (
        <>
            <button
                onClick={handleOpen}
                className="inline-flex items-center justify-center w-10 h-10 shrink-0 rounded-full bg-white/10 border border-white/15 text-white hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white transition-colors"
                title={`${t("Edit")} ${t(type === "artist" ? "Artist" : type === "album" ? "Album" : "Track")} ${t("Metadata")}`}
                aria-label={`${t("Edit")} ${t(type === "artist" ? "Artist" : type === "album" ? "Album" : "Track")} ${t("Metadata")}`}
            >
                <Edit className="w-4 h-4 text-white" />
            </button>

            {/* Portalled: the page wrapper animates with a transform, which would
                make `fixed` resolve against it and let page content paint over it. */}
            {isOpen && typeof document !== "undefined" && createPortal(
                <div
                    className="fixed inset-0 bg-black/80 flex items-center justify-center z-(--z-modal) p-4"
                    onClick={handleClose}
                >
                    <div
                        ref={dialogRef}
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="metadata-editor-title"
                        onClick={(e) => e.stopPropagation()}
                        className="bg-[#121212] rounded-lg max-w-2xl w-full max-h-[90vh] overflow-hidden flex flex-col"
                    >
                        <div className="flex items-center justify-between p-6 border-b border-white/10">
                            <h2 id="metadata-editor-title" className="text-2xl font-bold text-white">
                                {t("Edit")}{" "}
                                {t(type === "artist" ? "Artist" : type === "album" ? "Album" : "Track")}{" "}
                                {t("Metadata")}
                            </h2>
                            <button
                                onClick={handleClose}
                                aria-label={t("Close")}
                                className="p-2 hover:bg-white/10 rounded-full transition-all"
                            >
                                <X className="w-6 h-6 text-white" />
                            </button>
                        </div>

                        <div className="flex-1 overflow-y-auto p-6 space-y-4">
                            <div>
                                <label className="block text-sm font-bold text-white mb-2">
                                    {t(type === "artist" ? "Artist Name" : type === "album" ? "Album Title" : "Track Title")}
                                </label>
                                <input
                                    type="text"
                                    value={
                                        formData.name || formData.title || ""
                                    }
                                    onChange={(e) =>
                                        handleChange(
                                            type === "artist"
                                                ? "name"
                                                : "title",
                                            e.target.value
                                        )
                                    }
                                    className="w-full px-4 py-2 bg-[#181818] border border-white/10 rounded text-white focus:border-white/30 focus:outline-none"
                                />
                                {type === "artist" &&
                                    currentData._originalName &&
                                    currentData._originalName !==
                                        (formData.name || "") && (
                                        <p className="mt-1 text-xs text-[var(--text-muted)]">
                                            {t("Original:")}{" "}
                                            {currentData._originalName}
                                        </p>
                                    )}
                                {type !== "artist" &&
                                    currentData._originalTitle &&
                                    currentData._originalTitle !==
                                        (formData.title || "") && (
                                        <p className="mt-1 text-xs text-[var(--text-muted)]">
                                            {t("Original:")}{" "}
                                            {currentData._originalTitle}
                                        </p>
                                    )}
                            </div>

                            {type === "artist" && (
                                <div>
                                    <label className="block text-sm font-bold text-white mb-2">
                                        {t("Biography")}
                                    </label>
                                    <textarea
                                        value={formData.bio || ""}
                                        onChange={(e) =>
                                            handleChange("bio", e.target.value)
                                        }
                                        rows={6}
                                        className="w-full px-4 py-2 bg-[#181818] border border-white/10 rounded text-white focus:border-white/30 focus:outline-none resize-none"
                                    />
                                    {currentData._originalBio &&
                                        currentData._originalBio !==
                                            (formData.bio || "") && (
                                            <p className="mt-1 text-xs text-[var(--text-muted)]">
                                                {t("Original:")}{" "}
                                                {currentData._originalBio.substring(
                                                    0,
                                                    100
                                                )}
                                                ...
                                            </p>
                                        )}
                                </div>
                            )}

                            {type === "album" && (
                                <div>
                                    <label className="block text-sm font-bold text-white mb-2">
                                        {t("Release Year")}
                                    </label>
                                    <input
                                        type="number"
                                        value={formData.year || ""}
                                        onChange={(e) =>
                                            handleChange(
                                                "year",
                                                parseInt(e.target.value)
                                            )
                                        }
                                        className="w-full px-4 py-2 bg-[#181818] border border-white/10 rounded text-white focus:border-white/30 focus:outline-none"
                                    />
                                    {currentData._originalYear &&
                                        currentData._originalYear !==
                                            (formData.year || null) && (
                                            <p className="mt-1 text-xs text-[var(--text-muted)]">
                                                {t("Original:")}{" "}
                                                {currentData._originalYear}
                                            </p>
                                        )}
                                </div>
                            )}

                            <div>
                                <label className="block text-sm font-bold text-white mb-2">
                                    {t("Genres")}
                                    <span className="text-xs text-[var(--text-secondary)] ml-2">
                                        {t("(comma-separated)")}
                                    </span>
                                </label>
                                <input
                                    type="text"
                                    value={formData.genres?.join(", ") || ""}
                                    onChange={(e) =>
                                        handleChange(
                                            "genres",
                                            e.target.value
                                                .split(",")
                                                .map((g) => g.trim())
                                                .filter(Boolean)
                                        )
                                    }
                                    placeholder="Rock, Alternative, Indie"
                                    className="w-full px-4 py-2 bg-[#181818] border border-white/10 rounded text-white focus:border-white/30 focus:outline-none"
                                />
                                {currentData._originalGenres &&
                                    currentData._originalGenres.length > 0 &&
                                    JSON.stringify(
                                        [...currentData._originalGenres].sort()
                                    ) !==
                                        JSON.stringify(
                                            [...(formData.genres || [])].sort()
                                        ) && (
                                        <p className="mt-1 text-xs text-[var(--text-muted)]">
                                            {t("Original:")}{" "}
                                            {currentData._originalGenres.join(
                                                ", "
                                            )}
                                        </p>
                                    )}
                            </div>

                            <div>
                                <label className="block text-sm font-bold text-white mb-2">
                                    MusicBrainz ID
                                    <span className="text-xs text-[var(--text-secondary)] ml-2">
                                        {t("(leave empty to auto-fetch)")}
                                    </span>
                                </label>
                                <input
                                    type="text"
                                    value={
                                        type === "artist"
                                            ? formData.mbid || ""
                                            : type === "album"
                                            ? formData.rgMbid || ""
                                            : formData.mbid || ""
                                    }
                                    onChange={(e) =>
                                        handleChange(
                                            type === "artist"
                                                ? "mbid"
                                                : type === "album"
                                                ? "rgMbid"
                                                : "mbid",
                                            e.target.value
                                        )
                                    }
                                    placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
                                    className="w-full px-4 py-2 bg-[#181818] border border-white/10 rounded text-white focus:border-white/30 focus:outline-none text-sm"
                                />
                            </div>

                            <div>
                                <label className="block text-sm font-bold text-white mb-2">
                                    {t(type === "artist" ? "Artist Image URL" : "Cover Art URL")}
                                    <span className="text-xs text-[var(--text-secondary)] ml-2">
                                        {t("(leave empty to auto-fetch)")}
                                    </span>
                                </label>
                                <input
                                    type="url"
                                    value={
                                        type === "artist"
                                            ? formData.heroUrl || ""
                                            : formData.coverUrl || ""
                                    }
                                    onChange={(e) =>
                                        handleChange(
                                            type === "artist"
                                                ? "heroUrl"
                                                : "coverUrl",
                                            e.target.value
                                        )
                                    }
                                    placeholder="https://..."
                                    aria-invalid={imageInvalid}
                                    aria-describedby={imageInvalid ? "metadata-image-url-error" : undefined}
                                    className="w-full px-4 py-2 bg-[#181818] border border-white/10 rounded text-white focus:border-white/30 focus:outline-none text-sm"
                                />
                                {storedImage && !imageChanged && (
                                    <p className="mt-1 text-xs text-[var(--text-muted)]">
                                        {t("Kima stores this image itself. Use Artwork Studio to change or reset it, or enter a URL here to replace it.")}
                                    </p>
                                )}
                                {imageInvalid && (
                                    <p id="metadata-image-url-error" role="alert" className="mt-1 text-xs text-red-400">
                                        {t("Enter a valid http(s) image URL.")}
                                    </p>
                                )}
                                {type === "artist" &&
                                    currentData._originalHeroUrl &&
                                    !isStoredImage(currentData._originalHeroUrl) &&
                                    currentData._originalHeroUrl !==
                                        (formData.heroUrl || "") && (
                                        <p className="mt-1 text-xs text-[var(--text-muted)] truncate">
                                            {t("Original:")}{" "}
                                            {currentData._originalHeroUrl}
                                        </p>
                                    )}
                                {type === "album" &&
                                    currentData._originalCoverUrl &&
                                    !isStoredImage(currentData._originalCoverUrl) &&
                                    currentData._originalCoverUrl !==
                                        (formData.coverUrl || "") && (
                                        <p className="mt-1 text-xs text-[var(--text-muted)] truncate">
                                            {t("Original:")}{" "}
                                            {currentData._originalCoverUrl}
                                        </p>
                                    )}
                                {isHttpImageUrl(imageValue) && (
                                    <div className="mt-2">
                                        <CachedImage
                                            src={imageValue}
                                            alt={t("Preview")}
                                            width={128}
                                            height={128}
                                            className="w-32 h-32 object-cover rounded"
                                        />
                                    </div>
                                )}
                            </div>

                            <div className="bg-warning/10 border border-warning/20 rounded p-4">
                                <p className="text-sm text-warning">
                                    <strong>{t("Note:")}</strong> {t("Manually edited metadata will not be overwritten by automatic enrichment.")}
                                </p>
                            </div>
                        </div>

                        <div className="flex items-center justify-end gap-3 p-6 border-t border-white/10">
                            {hasOverrides && (
                                <Button
                                    variant="danger"
                                    onClick={handleReset}
                                    disabled={isSaving || isResetting}
                                >
                                    {isResetting
                                        ? t("Resetting...")
                                        : t("Reset to Original")}
                                </Button>
                            )}
                            <Button
                                variant="secondary"
                                onClick={handleClose}
                                disabled={isSaving}
                            >
                                {t("Cancel")}
                            </Button>
                            <Button
                                variant="primary"
                                onClick={handleSave}
                                disabled={isSaving || imageInvalid}
                            >
                                {isSaving ? (
                                    <>
                                        <GradientSpinner size="sm" />
                                        {t("Saving...")}
                                    </>
                                ) : (
                                    <>
                                        <Save className="w-4 h-4" />
                                        {t("Save Changes")}
                                    </>
                                )}
                            </Button>
                        </div>
                    </div>
                </div>,
                document.body,
            )}
        </>
    );
}
