import tables from "./strings.generated.json";

export type Language = keyof typeof tables;
export type StringName = keyof (typeof tables)["en"];
export type Strings = Record<StringName, string>;

/** The table for a system language such as `nl-NL`. English when the language is not one of the five. */
export function stringsFor(locale: string): { language: Language; strings: Strings } {
    const short = locale.toLowerCase().split(/[-_]/)[0] ?? "en";
    const language = (short in tables ? short : "en") as Language;
    return { language, strings: tables[language] };
}

export function fill(text: string, values: Record<string, string>): string {
    return text.replace(/\{(\w+)\}/g, (whole, name: string) => values[name] ?? whole);
}
