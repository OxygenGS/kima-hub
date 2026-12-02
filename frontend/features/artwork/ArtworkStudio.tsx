"use client";

/* eslint-disable @next/next/no-img-element -- previews are authenticated, short-lived blobs/URLs, not optimisable assets. */
import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { createPortal } from "react-dom";
import { useQueryClient } from "@tanstack/react-query";
import { ImageIcon, RotateCcw, Upload, X } from "lucide-react";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { useLanguage } from "@/lib/i18n/language-context";
import type { TranslationKey } from "@/lib/i18n/translations";
import { useDialog } from "@/hooks/useDialog";
import { Button } from "@/components/ui/Button";
import { GradientSpinner } from "@/components/ui/GradientSpinner";
import {
    cropStyle,
    cropToSend,
    initialCrop,
    moveCrop,
    normalizeCrop,
    resizeCrop,
    scaleCrop,
    scaleToSource,
    type Aspect,
    type CropRect,
    type ImageSize,
} from "./cropMath";
import type { ArtworkCandidate, ArtworkKind, ArtworkSource } from "./types";

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
const UPLOAD_TYPES = ["image/jpeg", "image/png", "image/webp"];

// Service names are proper nouns and stay as they are in every language.
const SOURCE_LABELS: Record<ArtworkSource, { key: TranslationKey } | { name: string }> = {
    current: { key: "Current" },
    embedded: { key: "Embedded in file" },
    folder: { key: "Folder on disk" },
    coverartarchive: { name: "Cover Art Archive" },
    fanart: { name: "fanart.tv" },
    deezer: { name: "Deezer" },
    wikidata: { name: "Wikidata" },
};

function sourceLabel(source: ArtworkSource, t: (key: TranslationKey) => string): string {
    const label = SOURCE_LABELS[source];
    return "key" in label ? t(label.key) : label.name;
}

type Tab = "current" | "upload" | "sources";

interface ArtworkStudioProps {
    kind: ArtworkKind;
    id: string;
    /** The album title or artist name, for labels. */
    name: string;
    /** The image currently shown (cover id, native: value or URL). */
    currentValue?: string | null;
    /** Whether an admin has chosen the current image (so it can be reset). */
    hasOverride: boolean;
    onChanged?: () => void | Promise<void>;
}

/**
 * Admin-only dialog to replace an album cover or artist image: upload (with
 * a crop), choose from sources the server found, or go back to automatic.
 * Renders nothing for other users; the server enforces the same rule.
 */
export function ArtworkStudio(props: ArtworkStudioProps) {
    const { user } = useAuth();
    if (user?.role !== "admin") return null;
    return <ArtworkStudioDialog {...props} />;
}

function ArtworkStudioDialog({ kind, id, name, currentValue, hasOverride, onChanged }: ArtworkStudioProps) {
    const { t } = useLanguage();
    const queryClient = useQueryClient();
    const [isOpen, setIsOpen] = useState(false);
    const [tab, setTab] = useState<Tab>("current");
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState<{ tone: "error" | "info"; text: string } | null>(null);
    const dialogRef = useRef<HTMLDivElement>(null);
    const titleId = useId();
    const close = useCallback(() => {
        if (!busy) setIsOpen(false);
    }, [busy]);
    useDialog(dialogRef, isOpen, close);

    const finish = async (text: string) => {
        // A new file name means every cached image URL changes by itself; the
        // queries only need to fetch the new value.
        await queryClient.invalidateQueries({
            predicate: (query) => ["album", "artist", "library", "search", "recommendations"].includes(String(query.queryKey[0])),
        });
        await onChanged?.();
        setMessage({ tone: "info", text });
        setIsOpen(false);
    };

    const run = async (work: () => Promise<unknown>, success: string) => {
        setBusy(true);
        setMessage(null);
        try {
            await work();
            await finish(success);
        } catch (error) {
            setMessage({ tone: "error", text: `${t("Could not save artwork")}: ${error instanceof Error ? error.message : ""}`.trim() });
        } finally {
            setBusy(false);
        }
    };

    const reset = () => {
        if (!confirm(t("Reset the artwork to the automatic image?"))) return;
        void run(() => api.resetArtwork(kind, id), t("Artwork reset to automatic"));
    };

    const tabs: Array<{ id: Tab; label: string }> = [
        { id: "current", label: t("Current") },
        { id: "upload", label: t("Upload image") },
        { id: "sources", label: t("Choose from sources") },
    ];

    const onTabKey = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
        if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
        event.preventDefault();
        const next = tabs[(index + (event.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length];
        setTab(next.id);
        document.getElementById(`${titleId}-tab-${next.id}`)?.focus();
    };

    return (
        <>
            <button
                type="button"
                onClick={() => { setMessage(null); setTab("current"); setIsOpen(true); }}
                className="inline-flex items-center justify-center w-10 h-10 shrink-0 rounded-full bg-white/10 border border-white/15 text-white hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white transition-colors"
                title={t("Artwork Studio")}
                aria-label={`${t("Change artwork")}: ${name}`}
            >
                <ImageIcon className="w-4 h-4 text-white" />
            </button>

            {/* Portalled: the page wrapper animates with a transform, which would
                make `fixed` resolve against it and let page content paint over it. */}
            {isOpen && typeof document !== "undefined" && createPortal(
                <div className="fixed inset-0 bg-black/80 flex items-center justify-center z-(--z-modal) p-2 sm:p-4" onClick={close}>
                    <div
                        ref={dialogRef}
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby={titleId}
                        onClick={(e) => e.stopPropagation()}
                        className="bg-[#121212] rounded-lg max-w-3xl w-full max-h-[94vh] overflow-hidden flex flex-col text-white"
                    >
                        <div className="flex items-center justify-between gap-4 p-4 sm:p-6 border-b border-white/10">
                            <div className="min-w-0">
                                <h2 id={titleId} className="text-xl sm:text-2xl font-bold">{t("Artwork Studio")}</h2>
                                <p className="text-sm text-[var(--text-secondary)] truncate">{name}</p>
                            </div>
                            <button type="button" onClick={close} aria-label={t("Close")} className="p-2 hover:bg-white/10 rounded-full" disabled={busy}>
                                <X className="w-6 h-6" />
                            </button>
                        </div>

                        <div role="tablist" aria-label={t("Artwork Studio")} className="flex gap-1 px-4 sm:px-6 pt-3 border-b border-white/10 overflow-x-auto">
                            {tabs.map((entry, index) => (
                                <button
                                    key={entry.id}
                                    id={`${titleId}-tab-${entry.id}`}
                                    type="button"
                                    role="tab"
                                    aria-selected={tab === entry.id}
                                    aria-controls={`${titleId}-panel`}
                                    tabIndex={tab === entry.id ? 0 : -1}
                                    onClick={() => setTab(entry.id)}
                                    onKeyDown={(e) => onTabKey(e, index)}
                                    className={`px-3 py-2 min-h-11 text-sm font-medium rounded-t whitespace-nowrap ${
                                        tab === entry.id ? "bg-white/10 text-white" : "text-[var(--text-secondary)] hover:text-white"
                                    }`}
                                >
                                    {entry.label}
                                </button>
                            ))}
                        </div>

                        <div id={`${titleId}-panel`} role="tabpanel" aria-labelledby={`${titleId}-tab-${tab}`} className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
                            {tab === "current" && (
                                <CurrentPanel kind={kind} name={name} currentValue={currentValue} hasOverride={hasOverride} busy={busy} onReset={reset} />
                            )}
                            {tab === "upload" && (
                                <UploadPanel
                                    kind={kind}
                                    busy={busy}
                                    onSave={(file, crop) => run(() => api.uploadArtwork(kind, id, file, crop), t("Artwork saved"))}
                                />
                            )}
                            {tab === "sources" && (
                                <SourcesPanel
                                    kind={kind}
                                    id={id}
                                    busy={busy}
                                    onSelect={(candidateId, crop) =>
                                        run(() => api.selectArtworkCandidate(kind, id, candidateId, crop), t("Artwork saved"))
                                    }
                                />
                            )}
                            <p role="status" aria-live="polite" className={message?.tone === "error" ? "text-sm text-red-400" : "text-sm text-[var(--text-secondary)]"}>
                                {message?.text}
                            </p>
                        </div>

                        <div className="px-4 sm:px-6 py-3 border-t border-white/10 text-xs text-[var(--text-muted)]">
                            {t("Music files are never modified.")}
                        </div>
                    </div>
                </div>,
                document.body,
            )}
        </>
    );
}

function CurrentPanel({ kind, name, currentValue, hasOverride, busy, onReset }: {
    kind: ArtworkKind;
    name: string;
    currentValue?: string | null;
    hasOverride: boolean;
    busy: boolean;
    onReset: () => void;
}) {
    const { t } = useLanguage();
    const src = currentValue ? api.getCoverArtUrl(currentValue, 600) : null;
    return (
        <div className="flex flex-col sm:flex-row gap-4 sm:items-start">
            <div className={`w-48 h-48 shrink-0 bg-white/5 overflow-hidden flex items-center justify-center ${kind === "artist" ? "rounded-full" : "rounded"}`}>
                {src ? <img src={src} alt={`${t("Current image")}: ${name}`} className="w-full h-full object-cover" /> : (
                    <span className="text-sm text-[var(--text-muted)]">{t("No image yet")}</span>
                )}
            </div>
            <div className="space-y-3">
                <p className="text-sm text-[var(--text-secondary)]">{hasOverride ? t("Chosen by an admin") : t("Found automatically")}</p>
                {hasOverride && (
                    <Button variant="danger" onClick={onReset} disabled={busy}>
                        <RotateCcw className="w-4 h-4" />
                        {t("Reset to automatic")}
                    </Button>
                )}
            </div>
        </div>
    );
}

function aspectChoices(kind: ArtworkKind): Array<{ label: TranslationKey; aspect: Aspect }> {
    return kind === "album"
        ? [{ label: "Square", aspect: 1 }]
        : [
              { label: "Free", aspect: null },
              { label: "Wide (16:9)", aspect: 16 / 9 },
              { label: "Square", aspect: 1 },
          ];
}

function UploadPanel({ kind, busy, onSave }: {
    kind: ArtworkKind;
    busy: boolean;
    onSave: (file: File, crop?: CropRect) => void;
}) {
    const { t } = useLanguage();
    const inputId = useId();
    const [file, setFile] = useState<File | null>(null);
    const [src, setSrc] = useState<string | null>(null);
    const [size, setSize] = useState<ImageSize | null>(null);
    const [aspect, setAspect] = useState<Aspect>(kind === "album" ? 1 : null);
    const [crop, setCrop] = useState<CropRect | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [dragging, setDragging] = useState(false);

    useEffect(() => () => { if (src) URL.revokeObjectURL(src); }, [src]);

    const accept = (picked: File | undefined) => {
        setError(null);
        if (!picked) return;
        if (!UPLOAD_TYPES.includes(picked.type)) return setError(t("Use a JPEG, PNG or WebP image."));
        if (picked.size > MAX_UPLOAD_BYTES) return setError(t("This image is larger than 10 MB."));
        setFile(picked);
        setSize(null);
        setCrop(null);
        setSrc(URL.createObjectURL(picked));
    };

    const onLoaded = (image: HTMLImageElement) => {
        // naturalWidth/Height follow EXIF orientation, matching the server's crop space.
        const loaded = { width: image.naturalWidth, height: image.naturalHeight };
        setSize(loaded);
        setCrop(initialCrop(loaded, aspect));
    };

    const changeAspect = (next: Aspect) => {
        setAspect(next);
        if (size) setCrop(initialCrop(size, next));
    };

    return (
        <div className="space-y-4">
            <label
                htmlFor={inputId}
                onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
                onDragLeave={() => setDragging(false)}
                onDrop={(e) => { e.preventDefault(); setDragging(false); accept(e.dataTransfer.files?.[0]); }}
                className={`flex flex-col items-center justify-center gap-2 p-6 min-h-32 rounded-lg border-2 border-dashed cursor-pointer text-center ${
                    dragging ? "border-white/60 bg-white/10" : "border-white/20 hover:border-white/40"
                }`}
            >
                <Upload className="w-6 h-6" aria-hidden="true" />
                <span className="font-medium">{t("Drop an image here or choose a file")}</span>
                <span className="text-xs text-[var(--text-muted)]">{t("JPEG, PNG or WebP, up to 10 MB")}</span>
                <input
                    id={inputId}
                    type="file"
                    accept={UPLOAD_TYPES.join(",")}
                    className="sr-only"
                    onChange={(e) => { accept(e.target.files?.[0]); e.target.value = ""; }}
                />
            </label>
            {error && <p role="alert" className="text-sm text-red-400">{error}</p>}

            {src && (
                <>
                    <AspectPicker kind={kind} aspect={aspect} onChange={changeAspect} />
                    {/* Hidden loader: measures the oriented size before the crop box exists. */}
                    {!size && <img src={src} alt="" className="hidden" onLoad={(e) => onLoaded(e.currentTarget)} />}
                    {size && crop && (
                        <CropEditor src={src} size={size} aspect={aspect} value={crop} onChange={setCrop} />
                    )}
                    <div className="flex justify-end">
                        <Button
                            variant="primary"
                            disabled={busy || !file || !size || !crop}
                            onClick={() => file && size && crop && onSave(file, cropToSend(crop, size))}
                        >
                            {busy ? <><GradientSpinner size="sm" />{t("Saving...")}</> : t("Save artwork")}
                        </Button>
                    </div>
                </>
            )}
        </div>
    );
}

function AspectPicker({ kind, aspect, onChange }: { kind: ArtworkKind; aspect: Aspect; onChange: (a: Aspect) => void }) {
    const { t } = useLanguage();
    const choices = aspectChoices(kind);
    if (choices.length === 1) return <p className="text-sm text-[var(--text-secondary)]">{t("Album covers are square.")}</p>;
    return (
        <fieldset className="flex flex-wrap items-center gap-2">
            <legend className="text-sm font-bold mb-1 w-full">{t("Shape")}</legend>
            {choices.map((choice) => (
                <button
                    key={choice.label}
                    type="button"
                    aria-pressed={aspect === choice.aspect}
                    onClick={() => onChange(choice.aspect)}
                    className={`px-3 py-2 min-h-11 rounded-full text-sm border ${
                        aspect === choice.aspect ? "bg-white text-black border-white" : "border-white/20 hover:border-white/50"
                    }`}
                >
                    {t(choice.label)}
                </button>
            ))}
        </fieldset>
    );
}

/**
 * Pointer + keyboard crop box over an image, with numeric fields as a
 * fallback. All values are source pixels.
 */
function CropEditor({ src, size, aspect, value, onChange }: {
    src: string;
    size: ImageSize;
    aspect: Aspect;
    value: CropRect;
    onChange: (rect: CropRect) => void;
}) {
    const { t } = useLanguage();
    const frameRef = useRef<HTMLDivElement>(null);
    const drag = useRef<{ mode: "move" | "resize"; startX: number; startY: number; start: CropRect; scale: number } | null>(null);
    const hintId = useId();

    const begin = (event: PointerEvent<HTMLElement>, mode: "move" | "resize") => {
        event.preventDefault();
        event.stopPropagation();
        const frame = frameRef.current;
        if (!frame) return;
        const scale = size.width / frame.getBoundingClientRect().width;
        drag.current = { mode, startX: event.clientX, startY: event.clientY, start: value, scale };
        event.currentTarget.setPointerCapture(event.pointerId);
    };

    const move = (event: PointerEvent<HTMLElement>) => {
        const state = drag.current;
        if (!state) return;
        const dx = (event.clientX - state.startX) * state.scale;
        const dy = (event.clientY - state.startY) * state.scale;
        onChange(state.mode === "move" ? moveCrop(state.start, dx, dy, size) : resizeCrop(state.start, dx, dy, size, aspect));
    };

    const end = (event: PointerEvent<HTMLElement>) => {
        drag.current = null;
        if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    };

    const onKey = (event: KeyboardEvent<HTMLDivElement>) => {
        const step = Math.max(1, Math.round((event.shiftKey ? 0.1 : 0.01) * Math.max(size.width, size.height)));
        const moves: Record<string, [number, number]> = {
            ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step],
        };
        if (moves[event.key]) {
            event.preventDefault();
            onChange(moveCrop(value, moves[event.key][0], moves[event.key][1], size));
        } else if (event.key === "+" || event.key === "=") {
            event.preventDefault();
            onChange(scaleCrop(value, step, size, aspect));
        } else if (event.key === "-" || event.key === "_") {
            event.preventDefault();
            onChange(scaleCrop(value, -step, size, aspect));
        }
    };

    const setField = (field: keyof CropRect, raw: string) => {
        const number = parseInt(raw, 10);
        if (Number.isNaN(number)) return;
        const next = { ...value, [field]: number };
        // Changing one side of a fixed shape changes the other side too.
        if (aspect && field === "height") next.width = Math.round(number * aspect);
        onChange(normalizeCrop(next, size, aspect));
    };

    const style = cropStyle(value, size);
    const fields: Array<{ key: keyof CropRect; label: TranslationKey }> = [
        { key: "x", label: "Crop left" },
        { key: "y", label: "Crop top" },
        { key: "width", label: "Crop width" },
        { key: "height", label: "Crop height" },
    ];

    return (
        <div className="space-y-3">
            <div className="flex justify-center">
                <div ref={frameRef} className="relative inline-block max-w-full select-none touch-none">
                    <img src={src} alt="" draggable={false} className="block max-w-full max-h-[50vh] w-auto h-auto" />
                    <div
                        role="group"
                        tabIndex={0}
                        aria-label={`${t("Crop area")}: ${value.x}, ${value.y}, ${value.width} × ${value.height}`}
                        aria-describedby={hintId}
                        onKeyDown={onKey}
                        onPointerDown={(e) => begin(e, "move")}
                        onPointerMove={move}
                        onPointerUp={end}
                        onPointerCancel={end}
                        className="absolute border-2 border-white cursor-move focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400"
                        style={{ ...style, boxShadow: "0 0 0 9999px rgba(0,0,0,0.55)" }}
                    >
                        <span
                            aria-hidden="true"
                            onPointerDown={(e) => begin(e, "resize")}
                            onPointerMove={move}
                            onPointerUp={end}
                            onPointerCancel={end}
                            className="absolute -right-3 -bottom-3 w-6 h-6 rounded-full bg-white border-2 border-black cursor-nwse-resize"
                        />
                    </div>
                </div>
            </div>
            <p id={hintId} className="text-xs text-[var(--text-muted)]">
                {t("Drag to move, drag the corner to resize. Arrow keys move, + and - resize.")}
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {fields.map((field) => (
                    <label key={field.key} className="text-xs text-[var(--text-secondary)] space-y-1">
                        <span className="block">{t(field.label)}</span>
                        <input
                            type="number"
                            inputMode="numeric"
                            min={0}
                            value={value[field.key]}
                            onChange={(e) => setField(field.key, e.target.value)}
                            className="w-full px-3 py-2 min-h-11 bg-[#181818] border border-white/10 rounded text-white text-sm focus:border-white/30 focus:outline-none"
                        />
                    </label>
                ))}
            </div>
        </div>
    );
}

function SourcesPanel({ kind, id, busy, onSelect }: {
    kind: ArtworkKind;
    id: string;
    busy: boolean;
    onSelect: (candidateId: string, crop?: CropRect) => void;
}) {
    const { t } = useLanguage();
    const [state, setState] = useState<{ loading: boolean; error: boolean; candidates: ArtworkCandidate[]; failed: ArtworkSource[] }>({
        loading: true, error: false, candidates: [], failed: [],
    });
    const [selected, setSelected] = useState<ArtworkCandidate | null>(null);
    const [attempt, setAttempt] = useState(0);

    useEffect(() => {
        const controller = new AbortController();
        api.listArtworkCandidates(kind, id, controller.signal)
            .then((result) => setState({ loading: false, error: false, candidates: result.candidates, failed: result.failedSources }))
            .catch(() => { if (!controller.signal.aborted) setState({ loading: false, error: true, candidates: [], failed: [] }); });
        return () => controller.abort();
    }, [kind, id, attempt]);

    const searchAgain = () => {
        setState((s) => ({ ...s, loading: true, error: false }));
        setSelected(null);
        setAttempt((n) => n + 1);
    };

    if (state.loading) {
        return (
            <div className="flex items-center gap-3 text-sm text-[var(--text-secondary)]" role="status">
                <GradientSpinner size="sm" /> {t("Searching sources...")}
            </div>
        );
    }

    return (
        <div className="space-y-4">
            {state.error && <p role="alert" className="text-sm text-red-400">{t("Could not load sources")}</p>}
            {!state.error && state.candidates.length === 0 && <p className="text-sm text-[var(--text-secondary)]">{t("No images found.")}</p>}
            {state.failed.length > 0 && (
                <p className="text-xs text-[var(--text-muted)]">
                    {t("Not reachable right now:")} {state.failed.map((s) => sourceLabel(s, t)).join(", ")}
                </p>
            )}

            {selected ? (
                <SelectedCandidate
                    kind={kind}
                    candidate={selected}
                    busy={busy}
                    onCancel={() => setSelected(null)}
                    onUse={(crop) => onSelect(selected.candidateId, crop)}
                />
            ) : (
                <ul className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                    {state.candidates.map((candidate) => (
                        <li key={candidate.candidateId}>
                            <button
                                type="button"
                                onClick={() => setSelected(candidate)}
                                className="w-full text-left rounded-lg overflow-hidden bg-white/5 hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-sky-400"
                            >
                                <span className="block aspect-square bg-black/40">
                                    <img
                                        src={api.getArtworkPreviewUrl(candidate.previewUrl)}
                                        alt={`${sourceLabel(candidate.source, t)}: ${candidate.label}`}
                                        loading="lazy"
                                        className="w-full h-full object-cover"
                                    />
                                </span>
                                <span className="block p-2 text-xs">
                                    <span className="block font-semibold">{sourceLabel(candidate.source, t)}</span>
                                    <span className="block truncate text-[var(--text-secondary)]">{candidate.label}</span>
                                    {candidate.width && candidate.height && (
                                        <span className="block text-[var(--text-muted)]">{candidate.width} × {candidate.height}</span>
                                    )}
                                </span>
                            </button>
                        </li>
                    ))}
                </ul>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-[var(--text-muted)]">{t("Previews expire after ten minutes. Search again if a choice fails.")}</p>
                <Button variant="secondary" size="sm" onClick={searchAgain} disabled={busy}>
                    {t("Search again")}
                </Button>
            </div>
        </div>
    );
}

function SelectedCandidate({ kind, candidate, busy, onCancel, onUse }: {
    kind: ArtworkKind;
    candidate: ArtworkCandidate;
    busy: boolean;
    onCancel: () => void;
    onUse: (crop?: CropRect) => void;
}) {
    const { t } = useLanguage();
    const src = api.getArtworkPreviewUrl(candidate.previewUrl);
    const full = candidate.width && candidate.height ? { width: candidate.width, height: candidate.height } : null;
    const [preview, setPreview] = useState<ImageSize | null>(null);
    const [cropping, setCropping] = useState(false);
    const [aspect, setAspect] = useState<Aspect>(kind === "album" ? 1 : null);
    const [crop, setCrop] = useState<CropRect | null>(null);

    const startCrop = () => {
        if (!preview) return;
        setCrop(initialCrop(preview, aspect));
        setCropping(true);
    };

    const use = () => {
        if (!cropping || !crop || !preview || !full) return onUse(undefined);
        // The crop was drawn on the preview; the server crops the full-size image.
        onUse(cropToSend(scaleToSource(crop, preview, full), full));
    };

    return (
        <div className="space-y-3">
            <p className="text-sm">
                <span className="font-semibold">{sourceLabel(candidate.source, t)}</span>
                <span className="text-[var(--text-secondary)]"> · {candidate.label}</span>
            </p>
            {!cropping && (
                <img
                    src={src}
                    alt={`${sourceLabel(candidate.source, t)}: ${candidate.label}`}
                    onLoad={(e) => setPreview({ width: e.currentTarget.naturalWidth, height: e.currentTarget.naturalHeight })}
                    className="max-h-[50vh] max-w-full mx-auto rounded"
                />
            )}
            {cropping && preview && crop && (
                <>
                    <AspectPicker kind={kind} aspect={aspect} onChange={(a) => { setAspect(a); setCrop(initialCrop(preview, a)); }} />
                    <CropEditor src={src} size={preview} aspect={aspect} value={crop} onChange={setCrop} />
                </>
            )}
            {kind === "album" && !full && <p className="text-xs text-[var(--text-muted)]">{t("Will be centred to a square.")}</p>}
            <div className="flex flex-wrap justify-end gap-2">
                <Button variant="secondary" onClick={onCancel} disabled={busy}>{t("Cancel")}</Button>
                {full && !cropping && (
                    <Button variant="secondary" onClick={startCrop} disabled={busy || !preview}>{t("Adjust crop")}</Button>
                )}
                <Button variant="primary" onClick={use} disabled={busy}>
                    {busy ? <><GradientSpinner size="sm" />{t("Saving...")}</> : t("Use this image")}
                </Button>
            </div>
        </div>
    );
}
