import { ToggleTrack } from "@/components/ui/Toggle";
import { cn } from "@/lib/cn";

interface SettingsToggleProps {
    id?: string;
    label?: string;
    checked: boolean;
    onChange: (checked: boolean) => void;
    disabled?: boolean;
}

/**
 * The redesign's switch (the Toggle primitive's drawn track) over a native
 * checkbox, so Settings keeps its form semantics: the checkbox is a direct
 * child of the label and is found by its accessible name.
 */
export function SettingsToggle({ id, label, checked, onChange, disabled }: SettingsToggleProps) {
    return (
        <label className={cn("relative inline-flex min-h-11 items-center", disabled ? "cursor-not-allowed opacity-45" : "cursor-pointer")}>
            <input
                id={id}
                aria-label={label}
                type="checkbox"
                checked={checked}
                onChange={event => onChange(event.target.checked)}
                disabled={disabled}
                className="peer sr-only"
            />
            <ToggleTrack
                checked={checked}
                className="peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-brand"
            />
        </label>
    );
}
