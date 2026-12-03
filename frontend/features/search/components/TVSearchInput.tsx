"use client";

import { useState, useRef } from "react";
import { Search as SearchIcon } from "lucide-react";
import { useIsTV } from "@/lib/tv-utils";
import { cn } from "@/lib/cn";
import { useLanguage } from "@/lib/i18n/language-context";

interface TVSearchInputProps {
    initialQuery?: string;
    onSearch: (query: string) => void;
}

export function TVSearchInput({ initialQuery = "", onSearch }: TVSearchInputProps) {
    const { t } = useLanguage();
    const isTV = useIsTV();
    const inputRef = useRef<HTMLInputElement>(null);
    const [query, setQuery] = useState(initialQuery);
    const [isFocused, setIsFocused] = useState(false);

    const [syncedInitialQuery, setSyncedInitialQuery] = useState(initialQuery);
    if (initialQuery !== syncedInitialQuery) {
        setSyncedInitialQuery(initialQuery);
        setQuery(initialQuery);
    }

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        if (query.trim()) {
            onSearch(query.trim());
            // Blur the input after search to return to D-pad navigation
            inputRef.current?.blur();
        }
    };

    const handleKeyDown = (e: React.KeyboardEvent) => {
        if (e.key === "Enter") {
            handleSubmit(e);
        }
        if (e.key === "Escape") {
            inputRef.current?.blur();
        }
    };

    if (!isTV) {
        return null;
    }

    return (
        <div className="mb-8" data-tv-section="tv-search">
            <form onSubmit={handleSubmit}>
                <div className="relative max-w-2xl">
                    <SearchIcon className="absolute left-5 top-1/2 -translate-y-1/2 w-6 h-6 text-[var(--text-secondary)]" />
                    <input
                        ref={inputRef}
                        type="text"
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        onKeyDown={handleKeyDown}
                        onFocus={() => setIsFocused(true)}
                        onBlur={() => setIsFocused(false)}
                        placeholder={t("Press Enter to search...")}
                        autoCapitalize="none"
                        autoCorrect="off"
                        autoComplete="off"
                        data-tv-card
                        data-tv-card-index={0}
                        tabIndex={0}
                        className={cn(
                            "w-full h-16 pl-14 pr-6 bg-surface-2 rounded-card text-xl text-[var(--text-primary)] placeholder:text-[var(--text-muted)] transition-all outline-none border-2",
                            isFocused
                                ? "border-brand bg-surface-3"
                                : "border-hairline hover:bg-surface-3",
                        )}
                    />
                    {query && (
                        <div className="absolute right-5 top-1/2 -translate-y-1/2 text-sm text-[var(--text-muted)]">
                            {t("Press Enter to search")}
                        </div>
                    )}
                </div>
            </form>
        </div>
    );
}
