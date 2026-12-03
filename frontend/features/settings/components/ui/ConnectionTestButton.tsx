"use client";
import { useLanguage } from "@/lib/i18n/language-context";
import { translate } from "@/lib/i18n/translations";
import { InlineStatus } from "@/components/ui/InlineStatus";
import { settingsButtonClass } from "./fieldStyles";
import type { useConnectionTest } from "../../hooks/useConnectionTest";

interface ConnectionTestButtonProps {
    connection: ReturnType<typeof useConnectionTest>;
    disabled: boolean;
}

export function ConnectionTestButton({ connection, disabled }: ConnectionTestButtonProps) {
    const { t, locale } = useLanguage();
    return (
        <div className="inline-flex flex-wrap items-center gap-3">
            <button type="button" className={settingsButtonClass("secondary", "sm")} onClick={connection.test} disabled={disabled}>
                {connection.status === "loading" ? translate(locale, connection.busy) : t("Test Connection")}
            </button>
            <InlineStatus
                status={connection.status}
                message={translate(locale, connection.message)}
                onClear={connection.clear}
            />
        </div>
    );
}
