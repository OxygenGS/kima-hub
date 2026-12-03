import type { ButtonHTMLAttributes } from "react";
import { cn } from "@/lib/cn";

export interface ToggleProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "onChange" | "role" | "aria-checked"> {
    checked: boolean;
    onChange: (checked: boolean) => void;
    /** Accessible name. Visible text beside the switch can use aria-labelledby instead. */
    label?: string;
}

/**
 * An on/off switch (role="switch"). The track fills with the accent when on;
 * the knob uses the accent's contrast colour so it reads on any brand.
 * 44px tall hit area around a 26px track.
 */
export function Toggle({ checked, onChange, label, className, disabled, ...props }: ToggleProps) {
    return (
        <button
            type="button"
            role="switch"
            aria-checked={checked}
            aria-label={label}
            disabled={disabled}
            onClick={() => onChange(!checked)}
            className={cn(
                "group inline-flex h-11 min-w-[52px] shrink-0 items-center justify-center rounded-pill",
                "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand",
                "disabled:cursor-not-allowed disabled:opacity-45",
                className,
            )}
            {...props}
        >
            <ToggleTrack checked={checked} />
        </button>
    );
}

/**
 * The drawn switch on its own, for a native checkbox that must keep its
 * checkbox role (Settings forms): put it after an sr-only `peer` input and
 * pass the peer focus classes through className.
 */
export function ToggleTrack({ checked, className }: { checked: boolean; className?: string }) {
    return (
        <span
            aria-hidden="true"
            className={cn(
                "relative inline-block h-[26px] w-[46px] shrink-0 rounded-pill transition-colors duration-200",
                checked ? "bg-brand" : "bg-white/[0.14]",
                className,
            )}
        >
            <span
                className={cn(
                    "absolute top-[3px] h-5 w-5 rounded-full transition-[left] duration-200 motion-reduce:transition-none",
                    checked ? "left-[23px] bg-brand-ink" : "left-[3px] bg-[var(--text-primary)]",
                )}
            />
        </span>
    );
}
