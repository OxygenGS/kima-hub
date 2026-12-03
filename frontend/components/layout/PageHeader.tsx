"use client";

import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { useLanguage } from "@/lib/i18n/language-context";
import { translate } from "@/lib/i18n/translations";

interface PageHeaderProps {
    eyebrow?: string;
    title: ReactNode;
    description?: ReactNode;
    actions?: ReactNode;
    children?: ReactNode;
    className?: string;
}

/**
 * The shared page heading, in the same voice as Studio and Settings: a small
 * accent eyebrow, a large calm title, an optional one-line description and
 * actions on the right (below the title on phones).
 */
export function PageHeader({ eyebrow, title, description, actions, children, className }: PageHeaderProps) {
    const { locale } = useLanguage();
    return (
        <header data-page-header className={cn("page-shell pb-6 pt-6 sm:pt-10", className)}>
            <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
                <div className="min-w-0 max-w-3xl">
                    {eyebrow && (
                        <p className="text-sm font-bold text-brand-fg">{translate(locale, eyebrow)}</p>
                    )}
                    <h1 className="mt-1.5 text-3xl font-extrabold tracking-tight text-[var(--text-primary)] sm:text-[44px] sm:leading-[1.05]">
                        {typeof title === "string" ? translate(locale, title) : title}
                    </h1>
                    {description && (
                        <p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)] sm:text-base">
                            {typeof description === "string" ? translate(locale, description) : description}
                        </p>
                    )}
                </div>
                {actions && <div className="flex flex-wrap items-center gap-3">{actions}</div>}
            </div>
            {children}
        </header>
    );
}
