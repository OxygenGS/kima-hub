"use client";
import { useLanguage } from "@/lib/i18n/language-context";

import type { AudiobookSection } from "../types";
import { SectionHeader } from "@/components/ui/SectionHeader";

interface SectionListProps {
    sections: AudiobookSection[];
    onSeekToSection: (startTime: number) => void;
    formatTime: (seconds: number) => string;
}

export function SectionList({
    sections,
    onSeekToSection,
    formatTime,
}: SectionListProps) {
    const { t } = useLanguage();
    if (!sections || sections.length === 0 || sections.length > 50) {
        return null;
    }

    return (
        <section>
            <SectionHeader variant="plain" title={t("Chapters")} count={sections.length} />

            <div className="rounded-card border border-hairline bg-surface-1 overflow-hidden">
                <div className="divide-y divide-[var(--border-subtle)]">
                    {sections.map((section, index) => (
                        <button
                            key={section.index}
                            onClick={() => onSeekToSection(section.start)}
                            className="w-full text-left px-4 py-3 min-h-11 hover:bg-white/[0.04] transition-colors group flex items-center gap-4 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand"
                        >
                            <span className="text-xs tabular-nums text-[var(--text-muted)] w-6 text-right shrink-0">
                                {index + 1}
                            </span>
                            <span className="text-sm font-semibold text-[var(--text-primary)] group-hover:text-brand-fg transition-colors truncate tracking-tight">
                                {section.title}
                            </span>
                            <span className="ml-auto text-xs tabular-nums text-[var(--text-muted)] shrink-0">
                                {formatTime(section.start)}
                            </span>
                        </button>
                    ))}
                </div>
            </div>
        </section>
    );
}
