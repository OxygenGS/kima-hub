"use client";
import { useLanguage } from "@/lib/i18n/language-context";

import { useState } from "react";
import { SettingsSection, SettingsRow } from "../ui";
import { api } from "@/lib/api";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ChevronDown, ChevronUp, RotateCcw } from "lucide-react";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Button } from "@/components/ui/Button";
import { GradientSpinner } from "@/components/ui/GradientSpinner";
import { fill } from "@/lib/i18n/translations";

export function CorruptTracksSection() {
    const { t } = useLanguage();
    const queryClient = useQueryClient();
    const [expanded, setExpanded] = useState(false);
    const [showConfirm, setShowConfirm] = useState(false);

    const { data, isLoading } = useQuery({
        queryKey: ["corrupt-tracks"],
        queryFn: () => api.getCorruptTracks(),
    });

    const clearMutation = useMutation({
        mutationFn: () => api.clearCorruptTracks(),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ["corrupt-tracks"] });
            setShowConfirm(false);
        },
    });

    const count = data?.count ?? 0;
    const tracks = data?.tracks ?? [];

    return (
        <SettingsSection
            id="corrupt-tracks"
            title={t("Corrupt Tracks")}
            description={t("Tracks that could not be read or decoded during library scan")}
        >
            <SettingsRow
                label={t("Corrupt files detected")}
                description={t("These files could not be read in the last scan and may be incomplete or damaged")}
            >
                <div className="flex items-center gap-3">
                    {isLoading ? (
                        <GradientSpinner size="sm" />
                    ) : (
                        <span className={`text-sm tabular-nums ${count > 0 ? "text-warning": "text-[var(--text-muted)]"}`}>
                            {count} {count === 1 ? t("file") : t("files")}
                        </span>
                    )}
                </div>
            </SettingsRow>

            {count > 0 && (
                <>
                    <div className="px-4 py-2">
                        <button
                            onClick={() => setExpanded(!expanded)}
                            className="flex items-center gap-2 text-xs tabular-nums text-[var(--text-muted)] hover:text-[var(--text-secondary)] transition-colors"
                        >
                            {expanded ? (
                                <ChevronUp className="w-3 h-3" />
                            ) : (
                                <ChevronDown className="w-3 h-3" />
                            )}
                            {t(expanded ? "Hide details" : "Show details")}
                        </button>

                        {expanded && (
                            <div className="mt-3 space-y-1 max-h-64 overflow-y-auto">
                                {tracks.map((track) => (
                                    <div
                                        key={track.id}
                                        className="flex items-start gap-3 px-3 py-2 bg-white/[0.02] rounded-control"
                                    >
                                        <AlertTriangle className="w-3.5 h-3.5 text-warning/60 mt-0.5 shrink-0" />
                                        <div className="min-w-0 flex-1">
                                            <p className="text-xs font-medium text-[var(--text-secondary)] truncate">
                                                {track.title}
                                            </p>
                                            <p className="text-xs tabular-nums text-[var(--text-muted)] truncate">
                                                {track.artist} -- {track.album}
                                            </p>
                                            <p className="text-micro tabular-nums text-[var(--text-muted)] truncate mt-0.5">
                                                {track.filePath}
                                            </p>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>

                    <div className="px-4 py-2">
                        <Button
                            variant="danger"
                            size="sm"
                            onClick={() => setShowConfirm(true)}
                            isLoading={clearMutation.isPending}
                        >
                            {!clearMutation.isPending && <RotateCcw className="w-3.5 h-3.5" />}
                            {t("Clear the corrupt marks")}
                        </Button>
                    </div>
                </>
            )}

            <ConfirmDialog
                isOpen={showConfirm}
                onClose={() => setShowConfirm(false)}
                onConfirm={() => clearMutation.mutate()}
                title={t("Clear the corrupt marks")}
                message={`${fill(t(count === 1 ? "This clears the corrupt mark on 1 track." : "This clears the corrupt mark on {count} tracks."), { count })} ${t("Nothing is deleted. The next library scan reads each file again and marks any that are still broken.")}`}
                confirmText={t("Clear marks")}
                variant="warning"
            />
        </SettingsSection>
    );
}
