import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
import { LANGUAGES, parseCatalog, readWebCatalogs } from "./web-catalog.mjs";
import { androidStrings, androidText, fromSources, problemsIn } from "./android-strings.mjs";

const catalogs = (entries) =>
    Object.fromEntries(Object.keys(LANGUAGES).map((language) => [language, new Map(Object.entries(entries[language] ?? entries.en))]));

test("reads every entry of every web table, and all five have the same keys", () => {
    const tables = readWebCatalogs();

    for (const [language, file] of Object.entries(LANGUAGES)) {
        const lines = fs.readFileSync(file, "utf8").split("\n").filter((line) => /^ {4}"/.test(line)).length;
        assert.equal(tables[language].size, lines, `${language}: every entry line is read`);
        assert.deepEqual([...tables[language].keys()], [...tables.en.keys()], `${language} has the English keys, in order`);
    }
    assert.ok(tables.en.size > 2500);
    assert.equal(tables.nl.get("Add to playlist"), "Toevoegen aan afspeellijst");
});

test("refuses a table line it cannot read, and not a comment or the closing brace", () => {
    assert.equal(parseCatalog('/** A "quoted" comment */\nexport const x = {\n    "A \\"b\\"": "C\\nd",\n};\n').get('A "b"'), "C\nd");
    assert.throws(() => parseCatalog('    "A": "one" +\n        "two",\n'), /line 1 is not a one-line/);
    assert.throws(() => parseCatalog("    'A': 'b',\n"), /not a one-line/);
    assert.throws(() => parseCatalog('    "A": "b",\n    "A": "c",\n'), /twice/);
});

test("the app's own sources are complete: every mapped sentence and every app string exists in five languages", () => {
    const files = fromSources();

    assert.deepEqual(Object.keys(files), ["en", "nl", "de", "fr", "es"]);
    assert.match(files.nl, /<string name="nav_library">Bibliotheek<\/string>/);
    assert.match(files.en, /<string name="link_pairing_number">Approve only if Kima shows this number: %1\$s<\/string>/);
    assert.match(files.fr, /<item quantity="many">%1\$d titres<\/item>/);
    for (const content of Object.values(files)) {
        assert.equal(content.match(/<string /g).length, files.en.match(/<string /g).length);
    }
});

test("numbers arguments by the English order, so a translation may reorder them", () => {
    const files = androidStrings(
        { shared_by: "{album} by {artist}" },
        {},
        catalogs({ en: { "{album} by {artist}": "{album} by {artist}" }, nl: { "{album} by {artist}": "{artist} met {album}" } }),
    );

    assert.match(files.en, />%1\$s by %2\$s</);
    assert.match(files.nl, />%2\$s met %1\$s</);
});

test("escapes what Android and XML would misread", () => {
    assert.equal(androidText("Don't \"stop\" <now> & go", []), "Don\\'t \\\"stop\\\" &lt;now&gt; &amp; go");
    assert.equal(androidText("@home", []), "\\@home");
    assert.equal(androidText("Loading...", []), "Loading\u2026");
    assert.equal(androidText("Line one\nLine two", []), "Line one\\nLine two");
    assert.equal(androidText("{count} at 50%", ["count"]), "%1$d at 50%%");
    assert.match(androidStrings({ half: "50% done" }, {}, catalogs({ en: { "50% done": "50% done" } })).en, /<string name="half" formatted="false">50% done</);
});

test("names every problem in the sources at once", () => {
    const problems = problemsIn(
        { "Bad-Name": "Play", missing_key: "Not in the web app" },
        { strings: { only_english: { en: "Hello" } }, plurals: { things: { en: { one: "a", other: "b" }, fr: { one: "a", other: "b" } } } },
        catalogs({ en: { Play: "Play" } }),
    );

    assert.ok(problems.includes('"Bad-Name" is not a valid Android resource name'));
    assert.ok(problems.includes('missing_key: the web app has no nl entry for "Not in the web app"'));
    assert.ok(problems.includes("only_english: no de text"));
    assert.ok(problems.includes("things: fr needs the forms many,one,other, and has one,other"));
});

test("refuses a translation whose placeholders differ from the English sentence", () => {
    const tables = catalogs({ en: { "Hi {name}": "Hi {name}" }, de: { "Hi {name}": "Hallo {nam}" } });

    assert.throws(() => androidStrings({ greeting: "Hi {name}" }, {}, tables), /greeting \(de\): .*\{nam\}/);
});

test("the desktop shell's strings exist in five languages, with the same placeholders", async () => {
    const { desktopStrings, fromSources: desktopFromSources } = await import("./desktop-strings.mjs");
    const strings = desktopFromSources();

    assert.deepEqual(Object.keys(strings), ["en", "nl", "de", "fr", "es"]);
    assert.equal(strings.nl.action_retry, "Opnieuw proberen");
    assert.equal(strings.nl.cert_trust, "Dit certificaat vertrouwen");
    for (const table of Object.values(strings)) assert.deepEqual(Object.keys(table), Object.keys(strings.en));

    const five = (text) => ({ en: text, nl: text, de: text, fr: text, es: text });
    assert.throws(() => desktopStrings({ shared: ["missing"] }, { strings: {} }, catalogs({ en: {} })), /missing: not in app-strings/);
    assert.throws(() => desktopStrings({ web: { a: "Nope" } }, { strings: {} }, catalogs({ en: {} })), /a: no en text/);
    assert.throws(() => desktopStrings({ strings: { a: { ...five("{x} y"), nl: "y" } } }, { strings: {} }, catalogs({ en: {} })), /nl text does not have the placeholders/);
    assert.throws(() => desktopStrings({ shared: ["a"], strings: { a: five("b") } }, { strings: { a: five("c") } }, catalogs({ en: {} })), /defined twice/);
});
