import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/cn";
import { settingsFieldClass } from "./fieldStyles";

interface Option {
    value: string;
    label: string;
    description?: string;
}

interface SettingsSelectProps {
    id?: string;
    value: string;
    onChange: (value: string) => void;
    options: Option[];
    disabled?: boolean;
}

export function SettingsSelect({ id, value, onChange, options, disabled }: SettingsSelectProps) {
    return (
        <div className="relative min-w-0">
            <select
                id={id}
                value={value}
                onChange={event => onChange(event.target.value)}
                disabled={disabled}
                className={cn(settingsFieldClass, "cursor-pointer appearance-none pr-10")}
            >
                {options.map(option => (
                    <option key={option.value} value={option.value}>
                        {option.label}
                    </option>
                ))}
            </select>
            <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" aria-hidden="true" />
        </div>
    );
}
