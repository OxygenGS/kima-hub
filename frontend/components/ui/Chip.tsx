import type { ButtonHTMLAttributes, ReactNode } from "react";
import { cn } from "@/lib/cn";

export interface ChipProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "aria-pressed"> {
    /** Toggle state. Announced as aria-pressed so screen readers hear "pressed". */
    selected: boolean;
    size?: "sm" | "md";
    icon?: ReactNode;
}

/**
 * A selectable pill. Selected chips use the accent fill with the computed
 * contrast colour; unselected chips stay a quiet surface. Use several in a
 * role="group" with an aria-label for a set of options.
 */
export function Chip({ selected, size = "md", icon, className, children, type = "button", ...props }: ChipProps) {
    return (
        <button
            type={type}
            aria-pressed={selected}
            data-selected={selected || undefined}
            className={cn(
                "inline-flex items-center justify-center gap-1.5 rounded-pill font-semibold transition-colors duration-150",
                "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand",
                "disabled:cursor-not-allowed disabled:opacity-45",
                size === "sm" ? "min-h-9 px-3 text-xs" : "min-h-11 px-4 text-sm",
                selected
                    ? "bg-brand text-brand-ink"
                    : "bg-white/[0.07] text-[var(--text-primary)] hover:bg-white/[0.12]",
                className,
            )}
            {...props}
        >
            {icon}
            {children}
        </button>
    );
}
