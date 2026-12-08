# Kima Hub for desktop

Your own Kima Hub server in its own window, on Windows, macOS and Linux. The app shows the web
interface **as your server serves it**: it holds no music and no copy of the interface, so it
always matches the server it talks to. It needs a server that runs Kima Hub 1.43 or newer.

It adds what a browser tab does not have:

- **A server chooser.** Type the address once. The app checks that a Kima Hub answers there before it
  shows anything, explains what is wrong when none does, and remembers the servers you used.
- **One window that is always Kima.** Links to other sites open in your browser.
- **A tray icon** with play / pause, next, previous and quit. Closing the window keeps the music
  playing; the keyboard's media keys keep working.
- **Start when the computer starts**, if you turn it on, and a window that opens where you left it.
- **Updates by themselves** on Windows and for the Linux AppImage, with a switch to turn that off.

The plan and the reasons behind it are in [docs/apps/ARCHITECTURE.md](../../docs/apps/ARCHITECTURE.md);
what to try by hand before a release is in
[docs/apps/desktop-hand-checklist.md](../../docs/apps/desktop-hand-checklist.md).

## Installing

Releases are on the repository's Releases page, under names that start with `desktop-v`.

| System | File | State |
| --- | --- | --- |
| Windows 10 and 11 | `kima-hub-desktop-<version>-windows-x64.exe` | Tried by hand |
| Linux | `kima-hub-desktop-<version>-linux-x86_64.AppImage` | Preview: built and started by CI only |
| macOS | `kima-hub-desktop-<version>-macos-arm64.dmg` (Apple silicon) or `-x64.dmg` (Intel) | Preview: built and started by CI only |

**The builds are not signed.** Windows shows a SmartScreen warning: choose *More info*, then *Run
anyway*. macOS refuses the first start: allow it under *System Settings → Privacy & Security*. Compare
the file's checksum with `SHA256SUMS.txt` on the release if you want to be sure of what you got.

## What it does and does not do with your server

- **Signing in** happens in your server's own pages, exactly as in a browser, two-factor included.
  The app never sees or stores your password. What the pages keep (the session) stays in the app's
  own profile on this computer; removing a server from the list removes it.
- **`http` and `https`.** An `https` address is used as it is. For `http` the app asks first, and says
  whether the address is on your home network (others on that network could listen in) or goes over
  the internet (anyone along the way could).
- **A certificate of your own.** When your server's certificate was not issued by an authority the
  computer knows, the app shows its SHA-256 fingerprint and asks. After a yes, that one certificate
  is accepted for that one server, and nothing else is. When the server later presents another
  certificate, the app asks again. There is no "accept everything" setting.
- **Only your server loads.** A page from anywhere else never loads in the window, also not in a
  frame, and no page can open a second window. Pages get no access to the computer: no Node, no
  bridge, no file access; a page may go full screen and copy to the clipboard, and is refused the
  camera, the microphone, notifications, location and everything else without a question.
- **What leaves the computer besides the talk with your server:** when *Look for updates
  automatically* is on, the app asks GitHub for this repository's list of releases when it starts and
  every six hours, and downloads a newer build from there. Nothing about you or your server is in
  that request. Turn the switch off and the app contacts nobody but your server.

Known limits of this first version:

- The web app's "offline" page (its service worker) is not used here: when the server does not
  answer, the app shows its own page with *Try again* instead.
- A server that sits behind a separate sign-in portal (Authelia, Authentik and the like) is not
  recognised: the portal answers instead of Kima. The Android app has the same limit.
- On Linux the tray icon needs a desktop that shows such icons. Without one, turn *Keep playing when
  the window is closed* off; starting the app a second time brings a hidden window back.
- Text fields have no right-click menu; the keyboard shortcuts for copy and paste work.
- Updates by themselves need an installed copy: the Windows installer or the AppImage. A macOS build
  cannot update itself until it is signed.

## Building it yourself

Node 24. From this folder:

```sh
npm ci
npm run build        # bundles into dist/
npm start            # builds, then starts the shell from the sources
npm test             # unit tests: address, navigation, probe, settings, update rules
npm run typecheck
npm run dist         # an unsigned installer for the system you are on, in release/
```

The end-to-end tests start the real application with an empty profile:

```sh
npx playwright test e2e/smoke.spec.ts        # the shell alone, with a stand-in for the server
KIMA_URL=http://127.0.0.1:3140 npx playwright test   # everything, against the throwaway Kima of apps/testing
KIMAHUB_EXECUTABLE=release/linux-unpacked/kima-hub npx playwright test e2e/smoke.spec.ts   # a packaged build
```

On a Linux machine without a screen, put `xvfb-run -a` in front. Never point `KIMA_URL` at a real
server: the tests sign in with the public test account of `apps/testing`.

## How it is put together

| Part | What it is |
| --- | --- |
| `src/shared/` | The rules, free of Electron so they are unit-tested as they are: reading an address, judging who answered, where a link may lead, which release is an update, the settings file |
| `src/main/` | The main process: windows, the certificate rule, the tray, start at login, updates |
| `src/preload/page.ts` | Runs in the server's pages. Gives them no way to the system; it only remembers the media handlers the page registers itself, so the tray can press the same buttons as the media keys |
| `src/preload/chooser.ts`, `src/chooser/` | The chooser page and its five questions to the main process, each checked again there |
| `e2e/` | Playwright tests that launch the application |

The address rules, the connection check and the certificate rule are the Android app's, ported:
both apps judge a server the same way. The texts come from `apps/shared/i18n` (regenerate with
`npm run strings` after changing them there), the colours from `apps/shared/design/tokens.json`.
The interface follows the system's language; English when it is not one of the five.

## Releasing

A release is made by the workflow `apps-desktop-release.yml`, never from a developer's machine:
push a tag `desktop-v<version>` (or make it on the website with a new release, or start the workflow
by hand from `main` with a version). It checks and packages on all three systems, starts each
packaged build once, and puts the files on a GitHub Release that is never marked as the
repository's latest. A version with a suffix (`0.1.0-beta.1`) becomes a pre-release; installed
previews follow previews, installed final versions only follow final versions.
