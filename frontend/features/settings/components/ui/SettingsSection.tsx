import type { ReactNode } from "react";
import { Surface } from "@/components/ui/Surface";

interface SettingsSectionProps {
    id: string;
    title: string;
    description?: string;
    children: ReactNode;
    /** Kept for existing callers; cards now separate themselves. */
    showSeparator?: boolean;
}

/**
 * One Settings card in the redesign's language: a Surface panel with a calm
 * heading, an optional one-line description, and its rows divided by
 * hairlines. Every section keeps its original id (the deep-link anchor).
 */
export function SettingsSection({ id, title, description, children }: SettingsSectionProps) {
    return (
        <Surface
            as="section"
            id={id}
            aria-label={title}
            radius="card"
            padding="none"
            data-settings-section={id}
            className="min-w-0 scroll-mt-24"
        >
            <header className="border-b border-hairline px-5 pb-4 pt-5 sm:px-6">
                <h2 className="text-lg font-extrabold tracking-tight text-[var(--text-primary)]">
                    {title}
                </h2>
                {description && (
                    <p className="mt-1 max-w-3xl text-sm leading-relaxed text-[var(--text-secondary)]">
                        {description}
                    </p>
                )}
            </header>

            <div className="min-w-0 px-5 pb-2 pt-1 sm:px-6">
                {children}
            </div>
        </Surface>
    );
}
