# Kima Hub for desktop

Your own Kima Hub server in its own window, on Windows, macOS and Linux. The app shows the web
interface **as your server serves it**: it holds no music and no copy of the interface, so it
always matches the server it talks to. It needs a server that runs Kima Hub 1.43 or newer.

It adds what a browser tab does not have:

- **A server chooser.** Type the address once. The app checks that a Kima Hub answers there before it
  shows anything, explains what is wrong when none does, and remembers the servers you used.
- **One window that is always Kima.** Links to other sites open in your browser.
- **This computer linked as a device.** Instead of a sign-in that sits in the app's files, the computer
  gets a key of its own that your operating system's keychain keeps. You see it in your account and can
  remove it there at any time.
- **A mini player.** A small window that stays on top of your other windows, with the cover, title,
  artist and previous / play-pause / next.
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

- **Signing in** is asked once for each new server, and there are two ways. The app never sees or
  stores your password in either.
    - **Link this computer.** In Kima in your browser you open Settings, choose *Link a device* and get a
      code. You type it in the app; the app shows a four-digit number, and you approve in the browser
      only when the page shows the same number. The computer then holds a key of its own. That key is
      kept by the operating system's keychain (DPAPI on Windows, Keychain on macOS, GNOME Keyring or
      KWallet on Linux) and is never written to a file as it is. The app adds it to its requests to
      your server's API and to nothing else; the pages themselves never hold it. *Sign out* (in the
      tray menu, or in Kima itself) removes the key from your account and from this computer, together
      with what the server's pages kept here. Remove the computer in Kima's device list and the app
      returns to this question at its next request, with nothing kept.
    - **Sign in in the window**, exactly as in a browser, two-factor included. What the pages keep (the
      session) stays in the app's own profile on this computer; removing a server from the list
      removes it. This is also what happens on a computer without a keychain: the app says so and
      never falls back to keeping a key in a plain file.
  A server you used before the app could link stays signed in in the window; the tray menu offers
  *Link this computer* for it.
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
- **The mini player** is a page of the app itself. It loads nothing from any network: the app reads
  title, artist and cover from what your server's page tells the system's media overlay, fetches the
  cover itself and hands the mini player the picture. Open and close it from the tray menu or with
  Ctrl+Shift+M (Cmd+Shift+M on a Mac) while the Kima window has the keyboard.

Known limits:

- **A linked computer administers only when an administrator said so.** A key an app obtained for
  itself does not count as an administrator, whoever it belongs to; the server refuses those requests
  and the pages show them as failed. An administrator can change that for one computer when approving
  its link in Kima in the browser: the approval then shows a switch *Give this computer administrator
  rights*, off unless switched on. Anyone who can use the app on that computer can then manage the
  server, so it is for a computer only you use. The app asks for nothing and stores nothing about it;
  the server decides at every request, and removing the computer under Settings → Native Apps ends
  it. The switch needs a server newer than v1.47.0. On an older server, or without the switch,
  administrators who need the settings sign out and choose *Sign in in the window*.
- **Linux without a keyring** (no GNOME Keyring or KWallet running, as in a bare window manager):
  linking is not offered. The same holds when the keyring is locked when the app starts: the app then
  asks, and a key that is already kept stays kept.
- **The mini player's key** only works while the Kima window has the keyboard; it is not a system-wide
  shortcut. On Linux under Wayland the desktop decides whether a window may stay on top and where it
  opens; some desktops ignore both.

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
npm test             # unit tests: address, navigation, probe, settings, update rules, linking, the key vault, the mini player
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

The test runner starts the application with the engine's fixed-password store on Linux and with a
stand-in keychain on macOS, so these tests never touch a real keychain. On Linux the application
therefore always finds no keychain there, and the test of linking takes its other path (the calm
notice, sign-in in the window); linking itself runs on Windows and macOS. A real Linux keyring and
the real macOS Keychain are on the hand checklist.

## How it is put together

| Part | What it is |
| --- | --- |
| `src/shared/` | The rules, free of Electron so they are unit-tested as they are: reading an address, judging who answered, where a link may lead, which release is an update, the settings file, linking a device and which requests carry its key (`link.ts`), the vault of sealed keys (`vault.ts`), what the mini player is told (`nowplaying.ts`) |
| `src/main/` | The main process: windows, the certificate rule, the tray, start at login, updates; `keys.ts` is the keychain and the shell's own requests about a key, `mini.ts` the mini player's window |
| `src/preload/page.ts` | Runs in the server's pages. Gives them no way to the system; it remembers the media handlers the page registers itself, so the tray and the mini player can press the same buttons as the media keys, and lets the shell read back what the page told the system's media overlay. In a linked window it removes a sign-in token an earlier sign-in left in the page's storage |
| `src/preload/chooser.ts`, `src/chooser/` | The chooser page (server, sign-in, link) and its eight questions to the main process, each checked again there |
| `src/preload/mini.ts`, `src/mini/` | The mini player's page and its two questions (what is playing, press a button), each checked again there |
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
repository's latest. A version with a suffix (`0.2.0-beta.1`) becomes a pre-release; installed
previews follow previews, installed final versions only follow final versions.
