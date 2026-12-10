# Kima Hub apps

OxygenGS Kima Hub has two apps besides the web app. Both are clients of a Kima Hub server you already run; no server runs inside them. Both are **pre-release test versions**, published on [GitHub Releases](https://github.com/OxygenGS/kima-hub/releases) under names that start with `android-v` and `desktop-v`.

## Guides for users

| Guide | For |
| --- | --- |
| [Kima Hub for Android](android.md) | Installing the APK, linking the phone, everyday use, offline downloads, Android Auto, playing on a speaker, removing a device, troubleshooting |
| [Kima Hub for desktop](desktop.md) | The Windows, macOS and Linux packages, first start, the tray, media keys, updates, uninstalling |
| [Privacy: the apps](../../PRIVACY.md#the-apps) | What each app stores, what it sends and to whom, the permissions of the Android app, and how to remove everything |

Related pages for the server's side: [user permissions](../user-permissions.md) (who may keep music offline), [security](../security.md) (keys and what an app's key may do) and [casting to speakers and TVs](../install.md#casting-to-speakers-and-tvs).

## How the apps are built

| Page | Holds |
| --- | --- |
| [Architecture and build plan](ARCHITECTURE.md) | Why the apps are built the way they are, the contract between app and server, security, and what each phase delivered and how it was tested |
| [apps/android](../../apps/android/README.md) | Building, testing and releasing the Android app |
| [apps/desktop](../../apps/desktop/README.md) | Building, testing and releasing the desktop app |

## Checklists for testers

What automated tests cannot cover, to try by hand on real hardware before a release:

- [Android: what to try by hand](android-hand-checklist.md)
- [Desktop: what to try by hand](desktop-hand-checklist.md)
