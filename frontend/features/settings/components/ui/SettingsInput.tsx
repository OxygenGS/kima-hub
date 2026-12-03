"use client";

import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { useStoredLocale } from "@/lib/i18n/language-context";
import { translate } from "@/lib/i18n/translations";
import { cn } from "@/lib/cn";
import { settingsFieldClass } from "./fieldStyles";

interface SettingsInputProps {
    id?: string;
    type?: "text" | "password" | "url" | "number";
    value: string;
    onChange: (value: string) => void;
    placeholder?: string;
    disabled?: boolean;
    className?: string;
}

export function SettingsInput({
    id,
    type = "text",
    value,
    onChange,
    placeholder,
    disabled,
    className = "",
}: SettingsInputProps) {
    const [showPassword, setShowPassword] = useState(false);
    // The stored locale, not useLanguage: the field also renders outside the provider.
    const locale = useStoredLocale();
    const isPassword = type === "password";

    return (
        <div className={cn("relative min-w-0", className)}>
            <input
                id={id}
                type={isPassword && showPassword ? "text" : type}
                value={value}
                onChange={event => onChange(event.target.value)}
                placeholder={placeholder}
                disabled={disabled}
                className={cn(settingsFieldClass, isPassword && "pr-12")}
            />
            {isPassword && (
                <button
                    type="button"
                    onClick={() => setShowPassword(value => !value)}
                    disabled={disabled}
                    aria-label={translate(locale, showPassword ? "Hide password" : "Show password")}
                    aria-pressed={showPassword}
                    className="absolute right-1 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-control text-[var(--text-muted)] transition-colors hover:bg-white/[0.06] hover:text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50"
                >
                    {showPassword ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
                </button>
            )}
        </div>
    );
}
