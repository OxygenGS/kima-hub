export const tierColors: Record<string, string> = {
    high: "text-brand-fg",
    medium: "text-[var(--text-primary)]",
    explore: "text-[var(--text-secondary)]",
    wildcard: "text-[var(--text-muted)]",
    // Tier names stored by earlier releases.
    low: "text-[var(--text-secondary)]",
    wild: "text-[var(--text-muted)]",
};

export const tierLabels: Record<string, string> = {
    high: "High Match",
    medium: "Medium Match",
    explore: "Explore",
    wildcard: "Wild Card",
    // Tier names stored by earlier releases.
    low: "Explore",
    wild: "Wild Card",
};
