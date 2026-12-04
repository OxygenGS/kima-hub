# Interface languages — English, Dutch, German, French and Spanish

OxygenGS Kima Hub offers English (default), Dutch (`nl`), German (`de`), French (`fr`) and Spanish (`es`) interface text. The German, French and Spanish tables (since v1.36.0) are machine-translated with the Dutch table as reference; corrections from native speakers are welcome. What's New release notes are available in English and Dutch, and from v1.36.0 also in German, French and Spanish; older releases show English in those languages. Signed-in users switch languages under **Settings → Language**; the login screen follows the saved browser choice but has no language dropdown.

## How it works

- Changing language updates supported **user-facing UI** immediately; select a language in the top bar, the mobile menu or Settings. Each language's table loads only when it is chosen; until it arrives the interface stays in English.
- The preference is saved locally in your browser (`kima-hub-language`) and shared with other tabs for the same origin when browser storage is available.
- Without a saved choice, the first visit uses the browser's preferred language (`Accept-Language`) when Kima offers it, and English otherwise.
- The choice is also kept in a first-party cookie with the same name, so the server renders each page directly in that language: no English text flashes before the translation loads.
- When signed in, the choice is also saved to your account (`UserSettings.language`, via `PUT /api/settings/language`) so it follows you to other devices. At sign-in the account's language wins; an account without one takes this browser's explicit choice. A language detected from the browser is never saved to the account.
- Changing language does **not** translate song titles, artist names, filenames or music-library metadata.
- API identifiers, permissions, database values and stored playlists remain unchanged. The selector never changes a user's download privileges.

Numerous existing views already have EN/NL support (including player controls, home, Stats, Discover, Vibe Map and Mood Mixer). However a translation **catalog entry does not mean the screen uses it**: some routes and nested dialogs still have literal English copy. Work is continuing in reviewable frontend-only PRs. Provide the screen path, label and expected Dutch wording when reporting remaining untranslated controls.

## Translation development

The English catalog (`frontend/lib/i18n/english-catalog.ts`) defines every key; each language has its own table in `frontend/lib/i18n/locales/` (`nl.ts`, `de.ts`, `fr.ts`, `es.ts`), and `frontend/lib/i18n/locales.ts` lists the languages. Add a new key to the English catalog and every language table together (a unit test checks that they match), then render client-side labels with `useLanguage().t("English source key")`. For sentences with a name or number, use one key with `{placeholders}` and `fill()` instead of concatenating fragments. Keep dictionary keys aligned and **never translate** route names, API enums, option values, credentials, file paths or user music metadata.

Both languages must preserve visible labels, `aria-label` names, keyboard instructions and meaningful errors. Unknown provider-generated text should be displayed unmodified rather than guessed at.

## Verification

```bash
cd frontend
npm ci
npm run typecheck
npm run lint
npm run test:unit
npx playwright test --config playwright.public-locale.config.ts
```

Automated Chromium tests exercise public language switching and preference persistence. Additional component tests cover authenticated screens and permission-sensitive actions; test actual NL/EN switching on each newly translated view. The [combined v1.11 E2E run](https://github.com/OxygenGS/kima-hub/actions/runs/39301901157) also passed predeploy and functional browser tests. These are not a substitute for accessibility and real-device feedback.

For general use, see [using Kima](using-kima.md). For access control, see [user permissions](user-permissions.md).

## Coverage audit and remaining work

The catalog currently has over 2,700 keys, aligned across all five languages, but full coverage also requires wiring every rendered frontend component to those keys. Translation passes cover:

- Browse playlists and Deezer playlist details: search, dialogs, action labels, errors and counts.
- Queue and Release Radar: headings, dates, controls, confirmations and status badges.
- Settings user management: roles, album/track permission toggles, labels and deletion confirmation.
- Playlist library: create/import actions, public/private options, M3U feedback and visibility controls.

**Still to audit and finish**, including dynamic messages and accessible names:

- [ ] Import preview, download progress and completion
- [ ] Individual playlist detail and share/link dialogs
- [ ] Search/Soulseek nested results and bulk actions
- [ ] Artist/album details and full library filtering
- [ ] Podcast and audiobook screens
- [ ] Discover, Vibe, radio and Stats subviews
- [ ] Every Settings panel, validation message and help tooltip
- [ ] Onboarding, sharing, offline/device/sync flows and mobile/TV affordances

These checkboxes are deliberately not marked complete without inspecting the nested components. **Full app-wide Dutch translation is not yet declared finished.** Maintain both locales in sync and add EN/NL switching tests when closing each area.
