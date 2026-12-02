import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from "react";
import { cn } from "@/lib/cn";

export interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "aria-label" | "children"> {
    /** Required: an icon-only button has no other accessible name. Also the tooltip. */
    label: string;
    icon: ReactNode;
    variant?: "ghost" | "surface" | "brand";
    /** Optional toggle state, announced as aria-pressed. */
    pressed?: boolean;
    /** Small status dot, e.g. unread activity. */
    badge?: boolean;
}

const VARIANT = {
    ghost: "text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-white/[0.06]",
    surface: "bg-white/[0.05] border border-hairline text-[var(--text-primary)] hover:bg-white/[0.09]",
    brand: "bg-brand text-brand-ink hover:bg-brand-hover",
} as const;

/** A 44x44 icon-only button with a required accessible label. */
export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
    { label, icon, variant = "ghost", pressed, badge, className, type = "button", title, ...props },
    ref,
) {
    return (
        <button
            ref={ref}
            type={type}
            aria-label={label}
            aria-pressed={pressed}
            title={title ?? label}
            className={cn(
                "relative inline-grid h-11 w-11 shrink-0 place-items-center rounded-control transition-colors duration-150",
                "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand",
                "disabled:cursor-not-allowed disabled:opacity-45",
                pressed ? "bg-brand-tint text-brand-fg" : VARIANT[variant],
                className,
            )}
            {...props}
        >
            {icon}
            {badge && <span aria-hidden="true" className="absolute right-2.5 top-2.5 h-1.5 w-1.5 rounded-full bg-brand" />}
        </button>
    );
});
