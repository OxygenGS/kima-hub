import { buttonClass, type ButtonProps } from "@/components/ui/Button";
import { cn } from "@/lib/cn";

/**
 * One look for every Settings control, matching the redesign: a quiet surface
 * well, a hairline border, the control radius and the Branding focus ring.
 * Colours come only from the surface/brand tokens.
 */
export const settingsFieldClass = cn(
    "min-h-11 w-full rounded-control border border-hairline bg-surface-2 px-3.5 py-2.5 text-left",
    "text-sm text-[var(--text-primary)] outline-none transition-colors",
    "placeholder:text-[var(--text-muted)] hover:border-hairline-strong",
    "focus:border-[var(--brand-ring)] focus:ring-2 focus:ring-[var(--brand-ring)]",
    "disabled:cursor-not-allowed disabled:opacity-50",
);

/** A well inside a section card: nested forms, status panels, lists. */
export const settingsWellClass = "rounded-control border border-hairline bg-white/[0.03]";

/** Inline code/value chips (API keys, URLs, recovery codes). */
export const settingsCodeClass = "rounded-control border border-hairline bg-surface-2 font-mono text-sm text-[var(--text-primary)]";

/** Error and danger copy. */
export const settingsErrorTextClass = "text-xs text-danger-light";

const BUTTON = {
    primary: "",
    secondary: "border-hairline bg-white/[0.05] text-[var(--text-primary)] hover:border-hairline-strong hover:bg-white/[0.09] hover:text-[var(--text-primary)]",
    ghost: "",
    danger: "",
    ai: "",
    icon: "",
} as const;

/**
 * The shared Button styling with the redesign radius and hairline, plus the
 * Branding focus outline, for Settings buttons that are not <Button>.
 */
export function settingsButtonClass(
    variant: NonNullable<ButtonProps["variant"]> = "secondary",
    size: NonNullable<ButtonProps["size"]> = "sm",
    className?: string,
) {
    return buttonClass(
        variant,
        size,
        cn(
            "rounded-control focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand",
            BUTTON[variant],
            className,
        ),
    );
}
