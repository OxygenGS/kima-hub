import { describe, expect, it } from "vitest";
import { renderToString } from "react-dom/server";
import { localeFromAcceptLanguage, pickSupportedLocale } from "../i18n/locales";
import { LanguageProvider, useLanguage } from "../i18n/language-context";
import { translations } from "../i18n/translation-tables";

describe("browser language detection", () => {
    it("picks the first supported primary language", () => {
        expect(pickSupportedLocale(["de-AT", "en"])).toBe("de");
        expect(pickSupportedLocale(["pt-BR", "es_MX"])).toBe("es");
        expect(pickSupportedLocale(["ja"])).toBe("en");
        expect(pickSupportedLocale(undefined)).toBe("en");
    });

    it("honours Accept-Language q-values and ignores wildcards and q=0", () => {
        expect(localeFromAcceptLanguage("de-DE,de;q=0.9,en;q=0.8")).toBe("de");
        expect(localeFromAcceptLanguage("it-IT,fr;q=0.5,nl;q=0.7")).toBe("nl");
        expect(localeFromAcceptLanguage("en;q=0.2, fr-CA")).toBe("fr");
        expect(localeFromAcceptLanguage("*, es;q=0")).toBe("en");
        expect(localeFromAcceptLanguage("nl;q=abc, de;q=0.1")).toBe("de");
        expect(localeFromAcceptLanguage("")).toBe("en");
        expect(localeFromAcceptLanguage(null)).toBe("en");
    });
});

function Heading() {
    const { locale, t } = useLanguage();
    return <h1 lang={locale}>{t("Welcome back")}</h1>;
}

describe("LanguageProvider server rendering", () => {
    it("renders the language the server chose, in that language", () => {
        const html = renderToString(
            <LanguageProvider initialLocale="fr" initialTable={translations.fr}>
                <Heading />
            </LanguageProvider>,
        );
        expect(html).toContain('lang="fr"');
        expect(html).toContain(translations.fr["Welcome back"]);
    });

    it("renders English without a table", () => {
        const html = renderToString(
            <LanguageProvider>
                <Heading />
            </LanguageProvider>,
        );
        expect(html).toContain('lang="en"');
        expect(html).toContain("Welcome back");
    });
});
