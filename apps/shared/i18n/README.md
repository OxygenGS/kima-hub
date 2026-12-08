# App texts

The apps speak the same five languages as the web app: English, Dutch, German, French and Spanish.
A label that already exists on the web is translated once, there, and reused here.

| File | What it is |
| --- | --- |
| `android-strings.json` | Android resource name → the English sentence the web app uses for it |
| `app-strings.json` | Texts only the apps need, and every plural, in all five languages |
| `android-strings.mjs` | Builds Android's `strings.xml` for the five languages from the two files above |
| `desktop-strings.json` | What the desktop shell shows: names of app texts it shares with Android, web sentences it reuses, and the few texts only it needs |
| `desktop-strings.mjs` | Builds the desktop shell's `strings.generated.json` for the five languages |
| `web-catalog.mjs` | Reads the web app's translation tables in `frontend/lib/i18n/` |

## Adding a text

- **The web app already has the sentence** (look in `frontend/lib/i18n/english-catalog.ts`): add a
  line to `android-strings.json`. The translations come along by themselves.
- **Only the apps need it, or it counts something:** add it to `app-strings.json`, in all five
  languages. Write values to fill in as `{name}`, as the web app does. A plural needs the forms
  `one` and `other`, and in French and Spanish also `many`.

Then regenerate the app's resources (from phase 1 on the Android build checks that they are current):

```sh
node apps/shared/i18n/android-strings.mjs apps/android/app/src/main/res
```

For the desktop shell, add the name to `desktop-strings.json` (under `shared` when Android has the
text too, under `web` when the web app has the sentence, else under `strings`) and regenerate:

```sh
node apps/shared/i18n/desktop-strings.mjs apps/desktop/src/shared/strings.generated.json
```

The tool refuses to write when a sentence is missing in a language, when a translation's `{name}`
values differ from the English ones, or when a name is not a valid Android resource name, and it
lists every such problem at once.

Changing how a sentence reads on the web changes it in the apps too, at their next build. Renaming
a web sentence's key breaks the line in `android-strings.json` that points to it, and the tests
here say which one.
