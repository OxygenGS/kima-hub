"use client";

import { useEffect } from "react";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { isLocale } from "@/lib/i18n/locales";
import {
    onLocaleChosen,
    readSavedLocale,
    useLanguage,
} from "@/lib/i18n/language-context";

/**
 * Lets the interface language follow a signed-in person to every device.
 *
 * On sign-in the account's language wins and is applied here. An account
 * without one takes this browser's explicit choice, if any. After that, every
 * language the person picks is saved to the account.
 */
export function AccountLanguageSync() {
    const { user } = useAuth();
    const { setLocale } = useLanguage();
    const userId = user?.id ?? null;

    useEffect(() => {
        if (!userId) return;
        let active = true;

        const stopListening = onLocaleChosen((locale) => {
            api.setAccountLanguage(locale).catch(() => {
                // The choice still holds in this browser; the next pick retries.
            });
        });

        api.getSettings()
            .then((settings) => {
                if (!active) return;
                const saved = (settings as { language?: unknown }).language;
                if (isLocale(saved)) {
                    setLocale(saved, { automatic: true });
                    return;
                }
                const local = readSavedLocale();
                if (local) return api.setAccountLanguage(local);
            })
            .catch(() => {
                // Without the account the browser's own choice stays in effect.
            });

        return () => {
            active = false;
            stopListening();
        };
    }, [userId, setLocale]);

    return null;
}
