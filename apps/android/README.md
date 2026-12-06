# Kima Hub for Android

Empty until phase 1 of the [plan](../../docs/apps/ARCHITECTURE.md): linking to a server, browsing
the library and reliable playback.

Decided so far:

- Application id `io.github.oxygengs.kimahub`, link scheme `kimahub://`.
- Kotlin, Jetpack Compose and Media3. No Google Play Services, no analytics.
- Released as an APK on GitHub Releases, under tags that start with `android-v`.

Two files in this project will be generated, and must not be edited by hand:

- the theme tokens, by `apps/shared/design/compose-theme.mjs`;
- `strings.xml` for the five languages, by `apps/shared/i18n/android-strings.mjs`.
