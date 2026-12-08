# Kima Hub apps

The installed apps for Kima Hub: an Android app and a desktop app for Windows, macOS and Linux.
They connect to a Kima Hub server you already run; the server is not inside the app.

The plan, the reasons behind it and the build phases are in
[docs/apps/ARCHITECTURE.md](../docs/apps/ARCHITECTURE.md).

| Folder | What it holds | State |
| --- | --- | --- |
| `android/` | The Android app (Kotlin, Compose, Media3) | Phases 1 and 2 built: links, browses, plays, and does what a daily player needs. See [android/README.md](android/README.md) |
| `desktop/` | The desktop app (an Electron shell around the server's own web interface) | Phase 3 built: chooses a server, shows it in a locked window, tray, updates. See [desktop/README.md](desktop/README.md) |
| `shared/contract/` | What the apps may rely on in the server's answers, with one real example per answer | In use |
| `shared/design/` | The Kima colours and shapes, taken from the web app's stylesheet | In use |
| `shared/i18n/` | The apps' texts in five languages, reusing the web app's translations | In use |
| `testing/` | A throwaway Kima with generated tones, for app tests | In use |

## Apart from the server

Nothing in this folder is part of the server's Docker image, and the apps are released on their own:

- `apps` is listed in `.dockerignore`.
- App releases use tags that start with `android-v` or `desktop-v`. Server releases use `v1.2.3`,
  and only those start the image publisher.
- An app release is never marked as the repository's latest release.

`.github/ci/check-apps-isolation.py` checks all three on every pull request.

## Checks

```sh
node --test "apps/**/*.test.mjs"            # the shared sources and their tools
node apps/shared/design/tokens.mjs --check  # design tokens match the web stylesheet
cd apps/android && ./gradlew lintDebug testDebugUnitTest   # the Android app
cd apps/desktop && npm ci && npm run typecheck && npm test   # the desktop app
```

The client contract is checked by the backend tests: see [shared/contract](shared/contract/README.md).
