import { ButtonHTMLAttributes, forwardRef, memo } from "react";
import { cn } from "@/lib/cn";
import { GradientSpinner } from "./GradientSpinner";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
    variant?: "primary" | "secondary" | "ghost" | "danger" | "ai" | "icon";
    size?: "sm" | "md" | "lg";
    isLoading?: boolean;
}

const BASE =
    "inline-flex items-center justify-center gap-2 min-h-[44px] rounded-control font-semibold transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:opacity-50 disabled:cursor-not-allowed";

const VARIANT = {
    primary: "bg-brand hover:bg-brand-hover text-brand-ink",
    secondary: "bg-white/[0.05] hover:bg-white/[0.09] text-[var(--text-primary)] border border-hairline hover:border-hairline-strong",
    ghost: "text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-white/[0.06]",
    danger: "text-danger hover:bg-danger/10 border border-danger/20 hover:border-danger/40",
    ai: "bg-surface-2 hover:bg-brand-tint text-brand-fg border border-hairline hover:border-[var(--brand-ring)]",
    icon: "w-11 h-11 text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-white/[0.06]",
};

const SIZE = {
    sm: "px-3 text-xs",
    md: "px-4 text-sm",
    lg: "min-h-12 px-6 text-sm",
};

/* Button styling for elements that are not buttons, such as a Link. */
export function buttonClass(
    variant: NonNullable<ButtonProps["variant"]> = "secondary",
    size: NonNullable<ButtonProps["size"]> = "md",
    className?: string,
) {
    return cn(BASE, VARIANT[variant], variant !== "icon" && SIZE[size], className);
}

const Button = memo(forwardRef<HTMLButtonElement, ButtonProps>(
    (
        {
            className,
            variant = "secondary",
            size = "md",
            isLoading,
            children,
            disabled,
            ...props
        },
        ref
    ) => {
        return (
            <button
                ref={ref}
                className={buttonClass(variant, size, className)}
                disabled={disabled || isLoading}
                {...props}
            >
                {isLoading ? (
                    <>
                        <GradientSpinner size="sm" />
                        {children}
                    </>
                ) : (
                    children
                )}
            </button>
        );
    }
));

Button.displayName = "Button";

export { Button };
