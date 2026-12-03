"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Plus, Trash2, Check, Sparkles, Music } from "lucide-react";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { formatTime } from "@/lib/format";
import { useLanguage } from "@/lib/i18n/language-context";
import type { TranslationKey } from "@/lib/i18n/translations";
import { Button } from "@/components/ui/Button";
import { CachedImage } from "@/components/ui/CachedImage";
import { settingsFieldClass } from "@/features/settings/components/ui/fieldStyles";
import {
    SMART_CONDITION_KINDS,
    SMART_KEYS,
    SMART_MAX_CONDITIONS,
    SMART_MAX_LIMIT,
    SMART_MOODS,
    SMART_SORTS,
    changeConditionKind,
    defaultCondition,
    defaultRulesDraft,
    isPercentKind,
    rulesToDraft,
    serializeRules,
    type ConditionDraft,
    type RulesDraft,
    type SmartConditionKind,
    type SmartMood,
    type SmartPlaylistPreview,
    type SmartRules,
    type SmartSort,
} from "./smartRules";

const KIND_LABEL: Record<SmartConditionKind, TranslationKey> = {
    genre: "Genre",
    bpm: "BPM",
    energy: "Energy",
    danceability: "Danceability",
    valence: "Positivity (valence)",
    mood: "Mood",
    key: "Musical key",
    year: "Release year",
    duration: "Duration",
    liked: "Liked songs",
    playCount: "Play count",
    lastPlayed: "Last played",
    addedWithinDays: "Added to library",
};

const SORT_LABEL: Record<SmartSort, TranslationKey> = {
    random: "Random",
    "most-played": "Most played",
    "least-played": "Least played",
    "recently-added": "Recently added",
    "bpm-asc": "BPM (low to high)",
    "bpm-desc": "BPM (high to low)",
    title: "Title (A–Z)",
    "energy-desc": "Energy (high to low)",
};

const MOOD_LABEL: Record<SmartMood, TranslationKey> = {
    happy: "Happy",
    sad: "Sad",
    relaxed: "Relaxed",
    aggressive: "Aggressive",
    party: "Party",
    acoustic: "Acoustic",
    electronic: "Electronic",
};

/** The Settings field look, sized to sit inline in a rule row. */
const INPUT = cn(settingsFieldClass, "w-auto px-3 py-2");
const SELECT = cn(INPUT, "pr-8 [color-scheme:dark]");
const NUMBER = cn(INPUT, "w-24 tabular-nums");
const PREVIEW_DEBOUNCE_MS = 450;

function NumberField({
    label,
    value,
    onChange,
    suffix,
    min,
    max,
    step,
}: {
    label: string;
    value: string;
    onChange: (value: string) => void;
    suffix?: string;
    min?: number;
    max?: number;
    step?: number;
}) {
    const id = useId();
    return (
        <span className="inline-flex items-center gap-2">
            <label htmlFor={id} className="text-xs text-[var(--text-muted)]">{label}</label>
            <input
                id={id}
                type="number"
                inputMode="decimal"
                value={value}
                min={min}
                max={max}
                step={step}
                onChange={(e) => onChange(e.target.value)}
                className={NUMBER}
            />
            {suffix && <span className="text-xs text-[var(--text-muted)]">{suffix}</span>}
        </span>
    );
}

function ConditionFields({
    draft,
    update,
}: {
    draft: ConditionDraft;
    update: (patch: Partial<ConditionDraft>) => void;
}) {
    const { t } = useLanguage();

    switch (draft.kind) {
        case "genre":
            return (
                <>
                    <select
                        aria-label={t("Condition")}
                        value={draft.op}
                        onChange={(e) => update({ op: e.target.value })}
                        className={SELECT}
                    >
                        <option value="contains">{t("contains")}</option>
                        <option value="not-contains">{t("does not contain")}</option>
                    </select>
                    <input
                        type="text"
                        aria-label={t("Genre name")}
                        placeholder={t("Genre name")}
                        value={draft.text}
                        maxLength={60}
                        onChange={(e) => update({ text: e.target.value })}
                        className={cn(INPUT, "flex-1 min-w-[140px]")}
                    />
                </>
            );
        case "bpm":
        case "year":
        case "playCount":
        case "energy":
        case "danceability":
        case "valence": {
            const percent = isPercentKind(draft.kind);
            const bounds =
                draft.kind === "bpm" ? { min: 0, max: 400, step: 1 } :
                draft.kind === "year" ? { min: 1000, max: 3000, step: 1 } :
                draft.kind === "playCount" ? { min: 0, max: 1_000_000, step: 1 } :
                { min: 0, max: 100, step: 1 };
            return (
                <>
                    <NumberField label={t("Min")} value={draft.min} onChange={(min) => update({ min })} suffix={percent ? "%" : undefined} {...bounds} />
                    <NumberField label={t("Max")} value={draft.max} onChange={(max) => update({ max })} suffix={percent ? "%" : undefined} {...bounds} />
                </>
            );
        }
        case "duration":
            return (
                <>
                    <NumberField label={t("Min")} value={draft.min} onChange={(min) => update({ min })} suffix={t("minutes")} min={0} max={1440} step={0.5} />
                    <NumberField label={t("Max")} value={draft.max} onChange={(max) => update({ max })} suffix={t("minutes")} min={0} max={1440} step={0.5} />
                </>
            );
        case "mood":
            return (
                <>
                    <select
                        aria-label={t("Mood")}
                        value={draft.mood}
                        onChange={(e) => update({ mood: e.target.value as SmartMood })}
                        className={SELECT}
                    >
                        {SMART_MOODS.map((mood) => (
                            <option key={mood} value={mood}>{t(MOOD_LABEL[mood])}</option>
                        ))}
                    </select>
                    <NumberField label={t("At least")} value={draft.min} onChange={(min) => update({ min })} suffix="%" min={0} max={100} step={1} />
                </>
            );
        case "key": {
            const keys: string[] = (SMART_KEYS as readonly string[]).includes(draft.key)
                ? [...SMART_KEYS]
                : [draft.key, ...SMART_KEYS];
            return (
                <>
                    <select
                        aria-label={t("Musical key")}
                        value={draft.key}
                        onChange={(e) => update({ key: e.target.value })}
                        className={SELECT}
                    >
                        {keys.map((key) => <option key={key} value={key}>{key}</option>)}
                    </select>
                    <select
                        aria-label={t("Scale")}
                        value={draft.scale}
                        onChange={(e) => update({ scale: e.target.value as ConditionDraft["scale"] })}
                        className={SELECT}
                    >
                        <option value="">{t("Any scale")}</option>
                        <option value="major">{t("Major")}</option>
                        <option value="minor">{t("Minor")}</option>
                    </select>
                </>
            );
        }
        case "liked":
            return (
                <select
                    aria-label={t("Liked songs")}
                    value={draft.liked ? "yes" : "no"}
                    onChange={(e) => update({ liked: e.target.value === "yes" })}
                    className={SELECT}
                >
                    <option value="yes">{t("Liked by me")}</option>
                    <option value="no">{t("Not liked by me")}</option>
                </select>
            );
        case "lastPlayed":
            return (
                <>
                    <select
                        aria-label={t("Last played")}
                        value={draft.op}
                        onChange={(e) => update({ op: e.target.value })}
                        className={SELECT}
                    >
                        <option value="within-days">{t("Played in the last")}</option>
                        <option value="not-within-days">{t("Not played in the last")}</option>
                        <option value="never">{t("Never played")}</option>
                    </select>
                    {draft.op !== "never" && (
                        <NumberField label={t("Days")} value={draft.days} onChange={(days) => update({ days })} suffix={t("days")} min={1} max={3650} step={1} />
                    )}
                </>
            );
        case "addedWithinDays":
            return (
                <NumberField
                    label={t("Added to library in the last")}
                    value={draft.days}
                    onChange={(days) => update({ days })}
                    suffix={t("days")}
                    min={1}
                    max={3650}
                    step={1}
                />
            );
    }
}

export interface SmartPlaylistBuilderProps {
    /** Edit an existing smart playlist's rules; omit to create a new one. */
    playlistId?: string;
    initialRules?: SmartRules;
    onSaved: (result: { id: string; trackCount: number }) => void;
    onCancel: () => void;
    /** Create mode: persists name/visibility through this callback. */
    onCreate?: (input: { name: string; isPublic: boolean; rules: SmartRules }) => Promise<{ id: string; trackCount: number }>;
    /** Edit mode: persists the rules through this callback. */
    onUpdate?: (rules: SmartRules) => Promise<{ id: string; trackCount: number }>;
}

/** Rule builder with a live, debounced preview of what the rules select. */
export function SmartPlaylistBuilder({
    playlistId,
    initialRules,
    onSaved,
    onCancel,
    onCreate,
    onUpdate,
}: SmartPlaylistBuilderProps) {
    const { t } = useLanguage();
    const isEdit = Boolean(playlistId);
    const [draft, setDraft] = useState<RulesDraft>(() =>
        initialRules ? rulesToDraft(initialRules) : defaultRulesDraft(),
    );
    const [name, setName] = useState("");
    const [isPublic, setIsPublic] = useState(false);
    const [saving, setSaving] = useState(false);
    const [saveError, setSaveError] = useState<string | null>(null);
    const [showErrors, setShowErrors] = useState(false);
    const [preview, setPreview] = useState<SmartPlaylistPreview | null>(null);
    const [previewState, setPreviewState] = useState<"idle" | "loading" | "error">("idle");
    const nameRef = useRef<HTMLInputElement>(null);
    const headingId = useId();
    const limitId = useId();
    const sortId = useId();

    useEffect(() => {
        if (!isEdit) nameRef.current?.focus();
    }, [isEdit]);

    const result = useMemo(() => serializeRules(draft), [draft]);
    const rulesKey = result.ok ? JSON.stringify(result.rules) : null;

    // Live preview: debounced, and a newer request cancels the one in flight.
    useEffect(() => {
        if (!rulesKey) return;
        const controller = new AbortController();
        const timer = setTimeout(() => {
            setPreviewState("loading");
            api.previewSmartPlaylist(JSON.parse(rulesKey) as SmartRules, controller.signal)
                .then((data) => {
                    setPreview(data);
                    setPreviewState("idle");
                })
                .catch(() => {
                    if (!controller.signal.aborted) setPreviewState("error");
                });
        }, PREVIEW_DEBOUNCE_MS);
        return () => {
            clearTimeout(timer);
            controller.abort();
        };
    }, [rulesKey]);

    const invalid = new Set(result.ok ? [] : result.invalidIds);
    const updateCondition = (id: string, patch: Partial<ConditionDraft>) =>
        setDraft((d) => ({ ...d, conditions: d.conditions.map((c) => (c.id === id ? { ...c, ...patch } : c)) }));
    const setKind = (id: string, kind: SmartConditionKind) =>
        setDraft((d) => ({ ...d, conditions: d.conditions.map((c) => (c.id === id ? changeConditionKind(c, kind) : c)) }));
    const removeCondition = (id: string) =>
        setDraft((d) => ({ ...d, conditions: d.conditions.filter((c) => c.id !== id) }));
    const addCondition = () =>
        setDraft((d) =>
            d.conditions.length >= SMART_MAX_CONDITIONS
                ? d
                : { ...d, conditions: [...d.conditions, defaultCondition("genre")] },
        );

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setShowErrors(true);
        setSaveError(null);
        if (!result.ok) return;
        if (!isEdit && !name.trim()) {
            nameRef.current?.focus();
            return;
        }
        setSaving(true);
        try {
            const saved = isEdit
                ? await onUpdate!(result.rules)
                : await onCreate!({ name: name.trim(), isPublic, rules: result.rules });
            onSaved(saved);
        } catch {
            setSaveError(t(isEdit ? "Failed to update smart playlist" : "Failed to create smart playlist"));
            setSaving(false);
        }
    };

    const validationMessage = !result.ok && showErrors
        ? result.empty
            ? t("Add at least one rule")
            : result.limitInvalid && result.invalidIds.length === 0
                ? t("Limit must be between 1 and 500")
                : t("Complete or remove the highlighted rules")
        : null;

    return (
        <form onSubmit={handleSubmit} aria-labelledby={headingId} className="space-y-4" noValidate>
            <h2 id={headingId} className="flex items-center gap-2 text-sm font-bold text-[var(--text-primary)]">
                <Sparkles className="w-4 h-4 text-brand-fg" aria-hidden="true" />
                {t(isEdit ? "Edit rules" : "New smart playlist")}
            </h2>

            {!isEdit && (
                <div className="flex flex-wrap items-center gap-3">
                    <input
                        ref={nameRef}
                        type="text"
                        value={name}
                        maxLength={200}
                        onChange={(e) => setName(e.target.value)}
                        placeholder={t("Smart playlist name...")}
                        aria-label={t("Smart playlist name...")}
                        aria-invalid={showErrors && !name.trim()}
                        className={cn(INPUT, "flex-1 min-w-[180px]")}
                        disabled={saving}
                    />
                    <button
                        type="button"
                        aria-pressed={isPublic}
                        onClick={() => setIsPublic(!isPublic)}
                        className={cn(
                            "min-h-[44px] px-3 py-2 rounded-pill text-xs font-semibold border transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand",
                            isPublic
                                ? "bg-brand-tint border-[var(--brand-ring)] text-brand-fg"
                                : "bg-white/[0.05] border-hairline text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-white/[0.09]",
                        )}
                    >
                        {t(isPublic ? "Public" : "Private")}
                    </button>
                </div>
            )}

            <fieldset className="flex flex-wrap items-center gap-2">
                <legend className="sr-only">{t("Match")}</legend>
                <span className="text-xs text-[var(--text-muted)] mr-1" aria-hidden="true">{t("Match")}</span>
                {(["all", "any"] as const).map((match) => (
                    <label
                        key={match}
                        className={cn(
                            "min-h-[44px] inline-flex items-center px-3 rounded-pill text-xs font-semibold border cursor-pointer transition-colors focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-brand",
                            draft.match === match
                                ? "bg-brand-tint border-[var(--brand-ring)] text-brand-fg"
                                : "bg-white/[0.05] border-hairline text-[var(--text-secondary)] hover:text-[var(--text-primary)]",
                        )}
                    >
                        <input
                            type="radio"
                            name={`${headingId}-match`}
                            value={match}
                            checked={draft.match === match}
                            onChange={() => setDraft((d) => ({ ...d, match }))}
                            className="sr-only"
                        />
                        {t(match === "all" ? "All rules" : "Any of the rules")}
                    </label>
                ))}
            </fieldset>

            <ol className="space-y-2" aria-label={t("Rules")}>
                {draft.conditions.map((condition, index) => {
                    const isInvalid = showErrors && invalid.has(condition.id);
                    return (
                        <li
                            key={condition.id}
                            className={cn(
                                "flex flex-wrap items-center gap-2 p-2 rounded-control border bg-white/[0.03]",
                                isInvalid ? "border-danger/50" : "border-hairline",
                            )}
                        >
                            <span className="sr-only">{`${t("Rule")} ${index + 1}`}</span>
                            <select
                                aria-label={`${t("Rule type")} ${index + 1}`}
                                value={condition.kind}
                                onChange={(e) => setKind(condition.id, e.target.value as SmartConditionKind)}
                                className={SELECT}
                            >
                                {SMART_CONDITION_KINDS.map((kind) => (
                                    <option key={kind} value={kind}>{t(KIND_LABEL[kind])}</option>
                                ))}
                            </select>
                            <ConditionFields
                                draft={condition}
                                update={(patch) => updateCondition(condition.id, patch)}
                            />
                            <button
                                type="button"
                                onClick={() => removeCondition(condition.id)}
                                aria-label={`${t("Remove rule")} ${index + 1}`}
                                title={t("Remove rule")}
                                className="ml-auto w-11 h-11 flex items-center justify-center rounded-control text-[var(--text-muted)] hover:text-danger-light hover:bg-white/[0.06] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                            >
                                <Trash2 className="w-4 h-4" />
                            </button>
                        </li>
                    );
                })}
            </ol>

            <div className="flex flex-wrap items-center gap-3">
                <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={addCondition}
                    disabled={draft.conditions.length >= SMART_MAX_CONDITIONS}
                >
                    <Plus className="w-3.5 h-3.5" />
                    {t("Add rule")}
                </Button>
                <span className="inline-flex items-center gap-2">
                    <label htmlFor={limitId} className="text-xs text-[var(--text-muted)]">{t("Track limit")}</label>
                    <input
                        id={limitId}
                        type="number"
                        inputMode="numeric"
                        min={1}
                        max={SMART_MAX_LIMIT}
                        value={draft.limit}
                        onChange={(e) => setDraft((d) => ({ ...d, limit: e.target.value }))}
                        aria-invalid={showErrors && !result.ok && result.limitInvalid}
                        className={NUMBER}
                    />
                </span>
                <span className="inline-flex items-center gap-2">
                    <label htmlFor={sortId} className="text-xs text-[var(--text-muted)]">{t("Sort by")}</label>
                    <select
                        id={sortId}
                        value={draft.sort}
                        onChange={(e) => setDraft((d) => ({ ...d, sort: e.target.value as SmartSort }))}
                        className={SELECT}
                    >
                        {SMART_SORTS.map((sort) => (
                            <option key={sort} value={sort}>{t(SORT_LABEL[sort])}</option>
                        ))}
                    </select>
                </span>
            </div>

            <section
                aria-live="polite"
                aria-busy={previewState === "loading"}
                className="rounded-control border border-hairline bg-white/[0.03] p-3"
            >
                <div className="flex items-center justify-between gap-2 mb-2">
                    <h3 className="text-xs font-semibold text-[var(--text-secondary)]">{t("Preview")}</h3>
                    {result.ok && preview && (
                        <span className="text-xs tabular-nums text-[var(--text-primary)]">
                            {preview.count} {t(preview.count === 1 ? "song" : "songs")}
                            {preview.matched > preview.count && (
                                <span className="text-[var(--text-muted)]">
                                    {" · "}{preview.matched} {t("matching")}
                                </span>
                            )}
                        </span>
                    )}
                </div>
                {!result.ok ? (
                    <p className="text-xs text-[var(--text-muted)]">{t("Complete the rules to see a preview.")}</p>
                ) : previewState === "error" ? (
                    <p className="text-xs text-danger-light">{t("Could not preview these rules")}</p>
                ) : !preview ? (
                    <p className="text-xs text-[var(--text-muted)]">{t("Updating preview…")}</p>
                ) : preview.sample.length === 0 ? (
                    <p className="text-xs text-[var(--text-muted)]">{t("No songs match these rules yet.")}</p>
                ) : (
                    <ul className={cn("space-y-1 max-h-64 overflow-y-auto", previewState === "loading" && "opacity-60")}>
                        {preview.sample.map((track) => (
                            <li key={track.id} className="flex items-center gap-3 min-w-0">
                                <div className="relative w-8 h-8 rounded-[6px] bg-surface-2 shrink-0 overflow-hidden border border-hairline">
                                    {track.album.coverArt ? (
                                        <CachedImage src={api.getCoverArtUrl(track.album.coverArt, 100)} alt="" fill sizes="32px" className="object-cover" />
                                    ) : (
                                        <Music className="w-4 h-4 m-2 text-[var(--text-muted)]" aria-hidden="true" />
                                    )}
                                </div>
                                <div className="min-w-0 flex-1">
                                    <p className="text-xs text-[var(--text-primary)] truncate">{track.title}</p>
                                    <p className="text-micro text-[var(--text-muted)] truncate">{track.artist.name}</p>
                                </div>
                                <span className="text-micro tabular-nums text-[var(--text-muted)]">{formatTime(track.duration)}</span>
                            </li>
                        ))}
                    </ul>
                )}
            </section>

            {(validationMessage || saveError) && (
                <p role="alert" className="text-xs text-danger-light">{validationMessage ?? saveError}</p>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2">
                <Button type="button" variant="ghost" size="sm" onClick={onCancel} disabled={saving}>
                    {t("Cancel")}
                </Button>
                <Button type="submit" variant="primary" size="sm" isLoading={saving}>
                    {!saving && <Check className="w-3.5 h-3.5" />}
                    {t(isEdit ? "Save rules" : "Create smart playlist")}
                </Button>
            </div>
        </form>
    );
}
