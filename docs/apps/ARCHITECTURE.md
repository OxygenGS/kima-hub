# Native apps: architecture and build plan

**Status: all seven phases are built. All are released: the Android app as a signed pre-release (`android-v0.7.0-beta.1`, which updates itself from inside the app when asked; `0.6.1-beta.1` gave a car square covers) with its server side in server v1.47.0, and the desktop shell as a pre-release (`desktop-v0.1.0-beta.1`), which the maintainer has installed on Windows and played music with; the rest of its hand checklist is open. Phase 7 (the desktop app linked as a device with its key in the system keychain, a mini player, the user guides and the privacy section) was released as `desktop-v0.2.0-beta.1`; the current desktop pre-release is `desktop-v0.5.2-beta.1`, which says with a notification when an update is ready and looks for one when asked from the tray menu; its Windows installer shows the licence and installs in Program Files for everyone, in a folder the person may change; since `0.3.0-beta.1` an administrator can give it administrator rights when approving its link on a server of v1.48.0 or later (S27). Playing on a speaker needs a server with API level 5. The maintainer has used Android Auto in a car, which showed that the car stretched covers that are not square (fixed in `0.6.1-beta.1`); nobody has held the rest of phase 4, 5 or 6 on a phone or next to a speaker yet, and nobody has used a linked desktop window with a real server.** The maintainer's decisions of 6 December 2026 are recorded in [section 9](#9-decisions-and-remaining-questions). What each phase delivered, how it was tested and where it left the plan is in [7.1](#71-what-phase-0-delivered) to [7.8](#78-what-phase-7-delivered). This document plans an Android app and a desktop app (Windows, macOS, Linux) for OxygenGS Kima Hub. Both are clients of an existing self-hosted Kima server; no server runs inside the apps. It was written against server v1.42.0. The decisions taken and what is still open are in [section 9](#9-decisions-and-remaining-questions).

The goal: people get the full Kima listening experience in an installed app, so a third-party Subsonic client such as Symfonium is no longer needed. The server and the web app stay as stable as they are today; every server change below is additive.

## Contents

1. [Summary of the decisions](#1-summary-of-the-decisions)
2. [The server API today](#2-the-server-api-today)
3. [Approach: options weighed](#3-approach-options-weighed)
4. [The contract between app and server](#4-the-contract-between-app-and-server)
5. [Security](#5-security)
6. [Repository, CI, signing and releases](#6-repository-ci-signing-and-releases)
7. [Phased build plan](#7-phased-build-plan)
8. [Risks](#8-risks)
9. [Decisions and remaining questions](#9-decisions-and-remaining-questions)

---

## 1. Summary of the decisions

| Topic | Decision |
| --- | --- |
| Android | A native app: Kotlin, Jetpack Compose, Media3 (ExoPlayer with a `MediaLibraryService`). It is a second user interface, limited to listening. Server management stays in the web app. |
| Desktop | A thin shell around the web UI **as the user's own server serves it**. The shell is Electron; Tauri was the close runner-up, see [3.4](#34-desktop-electron-or-tauri). |
| One cross-platform codebase | Rejected. See [3.3](#33-rejected-alternatives). |
| API | Kima's own `/api`, not Subsonic. A documented subset becomes the *client contract*, frozen by tests. |
| Versioning | An integer `apiLevel` plus capability flags from a new public endpoint. No `/api/v2` copy of the API. |
| Sign-in | The existing device-link flow gives the app its own revocable API key. Password sign-in exists as a fallback and is exchanged for a key at once; the password is never stored. |
| Repository | Same repository, under `apps/`. App releases use their own tag prefixes, so the server release pipeline is untouched. |
| Names | Android application id `io.github.oxygengs.kimahub`, desktop app id `io.github.oxygengs.kimahub.desktop`, link scheme `kimahub://`. Decided. |
| Distribution and signing | Android through GitHub Releases, signed with a keystore the maintainer creates and keeps. Desktop builds start unsigned, as previews; Windows is the system tested by hand. |

Three findings shaped the plan more than anything else:

- **The server is already close to app-ready.** An API key sent as `X-API-Key` is accepted on every authenticated `/api` route, streaming supports byte ranges and validators, and the device-link flow with owner approval exists, including a web page that shows the code and a QR code. Phase 1 on Android needs only small server additions.
- **The `/api` surface is shaped by the web app and has no stability promise.** There is no version, no schema for responses, and the same object (a track) has seven different shapes depending on the endpoint. A web app ships together with its server; an installed app does not. This is the main thing the contract in section 4 fixes.
- **Three things the request lists do not exist yet anywhere in Kima's own API:** track likes (only the Subsonic API can write them, and the web app has no like button), offline storage in the web app (the service worker deliberately caches no media), and any way to fetch only what changed in the library.

---

## 2. The server API today

Read from the code at v1.42.0. Everything is JSON over HTTP under `/api`, served on the same port as the web app (the Next.js server forwards `/api`, `/rest` and `/health` to the backend). Ids are cuid strings.

### 2.1 Sign-in and tokens

`backend/src/middleware/auth.ts` accepts four credentials on a request, in this order:

| Credential | Lifetime | Revoked by | Suited to an app |
| --- | --- | --- | --- |
| Session cookie | 7 days | — | No. Login does not set one; effectively unused. |
| API key in `X-API-Key` | Until revoked | Deleting that one key | **Yes.** Per device, shown in Settings, stored on the server only as a SHA-256 digest. |
| Login token, `Authorization: Bearer` | 24 hours, renewed with a 30-day refresh token | Password change (`tokenVersion`) | Only as a stepping stone to a key. |
| `?token=` in the address | As the token inside it | As above | Only for players that cannot send headers. A *stream ticket* (4 hours, valid only on `…/stream` and cover-art addresses) exists for that. |

Relevant routes:

- `POST /api/auth/login` takes `{username, password, token?}`. With two-factor on and no code it answers `200 {requires2FA: true}`; the client asks for the code and repeats the call. Recovery codes are accepted in the same field.
- `POST /api/auth/refresh`, `GET /api/auth/me` (id, username, role, `canRequestAlbums`, `canDownloadTracks`), `POST /api/auth/stream-ticket`.
- `POST /api/api-keys` creates a key from a signed-in session, `GET` lists, `DELETE /:id` revokes.
- Device link (`backend/src/routes/deviceLink.ts`): a signed-in user asks for a six-character code that lives five minutes (`POST /api/device-link/generate`). The device sends it with a name to `POST /api/device-link/verify`, which needs no sign-in and **holds the request for up to 45 seconds until the code's owner approves or denies** in the web app. On approval the device receives `{apiKey, userId, username}`. The web page at `/device` already drives this, shows a QR code with the server address and the code, and lists and revokes linked devices. It is reachable only by address; no menu links to it.

What an app runs into:

- `verify` does not return the id of the key it created, and no route says "the key I am using". An app therefore cannot remove its own key when the user signs out.
- A key stores only a name, a creation time and a last-used time. The device list cannot say what kind of client or which app version it is.
- **A key is not affected by a password change.** Changing the password signs out every login token but leaves every API key working. Today that is the right behaviour for Subsonic clients; with phones in the picture it deserves a visible choice. See [5.3](#53-revoking-a-device).
- A key has the full rights of its user, including administration when the user is an administrator.
- `verify` is bounded only by the general limit of 5,000 requests a minute per address. The owner's approval is what protects it; see [5.1](#51-linking-a-device).

### 2.2 What an app needs, by area

Legend: **Ready** = usable as it is. **Care** = usable, with the noted caveat. **Missing** = needs a server change.

| Area | Endpoints | State |
| --- | --- | --- |
| Library lists | `GET /api/library/artists`, `/albums`, `/tracks` with `limit`, `offset`, `sortBy`, `filter`; each answers with its list plus `total`, `offset` and `limit` | **Ready.** Page size up to 10,000. |
| Album | `GET /api/library/albums/:id` | **Care.** Returns the raw database row plus tracks, and calls Lidarr and Deezer while answering, so it can be slow. |
| Artist | `GET /api/library/artists/:id/overview` (database only) and `/artists/:id` (adds outside sources) | **Ready** for the overview; **care** for the full page, which is slow. |
| Home | `GET /api/library/recently-listened`, `/recently-added`, `/genres`, `/decades` | **Ready.** |
| Search | `GET /api/search?q&type&limit` | **Care.** Track and album results are stubs (`trackNo: 0`, no cover). Enough to list and play; not enough to cache. |
| Streaming | `GET /api/library/tracks/:id/stream?quality=original\|high\|medium\|low` | **Ready.** Details in [2.3](#23-streaming-and-covers). |
| Covers | `GET /api/library/cover-art/:id?url=&size=` | **Ready.** |
| Lyrics | `GET /api/library/tracks/:id/lyrics` → plain and synced text | **Ready.** |
| Loudness | `GET /api/library/tracks/loudness?ids=` (EBU R128 estimate per track) | **Ready.** The app can level volume the way the web player does. |
| Play reporting | `POST /api/plays {trackId, secondsListened}`; the server decides whether it counts | **Ready.** Streaming alone records nothing. |
| Queue across devices | `GET/POST/DELETE /api/playback-state`, with `?since=`, an ETag, partial updates and compare-and-set through `baseUpdatedAt` (409 on conflict) | **Care.** One row per user, no device identity. The `/api` route never writes the position inside the track (only the Subsonic route does), and nothing announces a change, so other devices must poll. |
| Playlists | `GET /api/playlists`, `/:id`, create, rename, delete, add, remove, move items | **Care.** The list is a bare array with page/limit paging; the detail returns every item at once; two "add items" routes answer with different keys. |
| Likes | — | **Missing.** `LikedTrack` exists, but only `/rest/star`, `/unstar` and `/setRating` write it. No `/api` route, no web button. Albums and artists cannot be liked at all. |
| Radio and mixes | `GET /api/library/radio?type&value`, `GET /api/mixes`, `/mixes/:id`, mood mixes | **Care.** The radio answer includes each track's `filePath` on the server; a mix's `color` is a CSS gradient string. |
| Flow and Vibe | `POST /api/vibe/flow`, `/flow/feedback`, `GET /vibe/similar/:trackId`, `POST /vibe/search`, `/vibe/path`, `/vibe/alchemy`, `GET /vibe/map` | **Ready** for Flow, similar tracks and text search. The map is a large payload built for the 3D web view. |
| Discover, Release Radar | `/api/discover/*`, `/api/releases/*` | **Ready** to read. Actions that fetch music need `canRequestAlbums`. |
| Podcasts | Lists, episodes with paging, subscribe, stream with byte ranges, `POST …/progress` | **Ready.** Progress comes embedded in the episode lists. |
| Audiobooks | List, detail with chapters, stream (passed through from Audiobookshelf), `POST /:id/progress` | **Care.** The list is not paged. |
| Offline | `POST /api/offline/albums/:id/download` (a list of stream addresses), `…/tracks/:id/complete`, `GET /albums`, `/stats` | **Care.** It is bookkeeping only; the client downloads through the stream route. Albums only. Rows are keyed by user, track and quality with **no device**, so two devices of one person overwrite each other and share one quota. Needs `canDownloadTracks`. |
| Casting | `GET /api/cast/devices`, `POST /cast/play`, `/control`, `/stop`, `GET /status` | **Ready.** The *server* talks to the Chromecast; a client is only a remote control. No Google Cast SDK is needed in the app. |
| Settings | `GET/POST /api/settings`, `PUT /api/settings/language` | **Care.** `wifiOnly`, `offlineEnabled` and `maxCacheSizeMb` are per user, not per device. |
| Notifications | `GET /api/notifications`, `/unread-count`, mark read, clear | **Ready** as an in-app list. No push of any kind exists. |
| Live events | `POST /api/events/ticket`, then `GET /api/events?ticket=` (server-sent events) | **Care.** At most five streams per user, no replay after a reconnect, a fresh ticket for every connection. |
| Server facts | `GET /api/health` (public; includes the version), `GET /api/system/features`, `GET /api/branding` (public) | **Care.** No API version and no list of capabilities. |
| Server management | Scans, enrichment, users, integrations, Soulseek, imports, Library Doctor | Out of scope for the Android app; these stay in the web app. |

### 2.3 Streaming and covers

Read from `backend/src/routes/library/streaming.ts` and `backend/src/services/audioStreaming.ts`.

- `original` sends the file as it is. `high`, `medium` and `low` are MP3 at 320, 192 and 128 kbit/s. A source that is already at or below the target in a common format is sent untouched.
- Every answer comes from a finished file, so byte ranges, `ETag`, `Last-Modified` and `304` all work, for transcodes too. This is what a native player needs for seeking and for caching.
- **The first request for a transcode waits until ffmpeg has converted the whole track.** After that it comes from the server's transcode cache. `POST /api/library/tracks/:id/prewarm` starts the conversion early; the app should call it for the next track in the queue.
- There is no Opus or AAC output. MP3 at 128 kbit/s is the smallest choice for mobile data.
- Stream and cover requests are outside the rate limits that matter here: streams are never counted, covers have their own budget of 3,000 a minute.
- Cover values in answers are strings of three kinds: a local file (`native:…`), an outside address that the server fetches on the client's behalf, and an audiobook cover. `size` from 16 to 2048 resizes local covers. A missing local cover may answer with a redirect to an outside address.

### 2.4 What is web-specific or unstable

| Topic | Finding | Consequence |
| --- | --- | --- |
| Cookies | Not used for sign-in. Only the party guest page and the language choice use one. | None for apps. |
| CORS | Every origin is allowed by default. With `ALLOWED_ORIGINS` set (as [security.md](../security.md) advises for internet-facing servers) other origins are refused. | A native HTTP client sends no `Origin`, and a shell that loads the server's own pages is same-origin: both are unaffected. A shell that *bundles* the web UI would be refused on exactly the hardened servers. |
| Server-rendered parts | The root layout reads cookies and headers and fetches branding on the server; the event stream and the PWA manifest go through Next.js route handlers; `rewrites`, `redirects` and the content security policy live in `frontend/next.config.ts`; fourteen routes have dynamic segments. | A static export of the web app would be a rewrite of its foundations. See [3.3](#33-rejected-alternatives). |
| Base address | `getApiBaseUrl()` in `frontend/lib/api.ts` is fixed at build time. | The web UI cannot be pointed at another server at runtime without changing it. |
| Response shapes | No schema validates any answer. Album, artist and playlist details spread the database row into the answer, so a migration changes the API. A track has seven shapes: nested in the track list, flat in the detail, with `filePath` in radio, stubbed in search, with the artist as a plain string in recommendations, and two more in Vibe and mixes. Cover fields are named `coverArt`, `coverUrl`, `heroUrl` or `image`. | The app needs one mapper per endpoint and the server needs tests that fail when a contract shape changes. |
| Lists | Three paging styles (limit/offset, page/limit, none) and both bare arrays and wrapped objects. | Handled per endpoint in the app. |
| Errors | Usually `{error: string}`, sometimes with `code`, `details`, `message` or `permission`. A rate-limit refusal is plain text, not JSON. | The app branches on the HTTP status and on `code` where one exists, never on the text. |
| Change tracking | No list takes "changed since". Albums and artists have no modification time, and deletions leave no trace. | The app is online-first with a cache; a full offline copy of the library is a later, separate step. |
| Audio features in the web player | Crossfade, Auto DJ and the equaliser (Sound Lab) are built on Web Audio in `frontend/lib/audio-controller.ts` and are switched off for phone browsers. | They come along for free in a desktop shell and would have to be rebuilt natively on Android. |

### 2.5 Subsonic

`/rest` implements OpenSubsonic and is what Symfonium and Feishin use today ([subsonic.md](../subsonic.md)). It stays exactly as it is. It has no access to Flow, Vibe, mixes, Discover, audiobooks, podcast progress, casting, notifications, settings, device linking or the compare-and-set queue. It is the only way to write a like.

---

## 3. Approach: options weighed

### 3.1 The three options

**(a) The web UI in a shell on every platform** (Tauri or Capacitor, connecting to a remote server).

**(b) Native per platform** (Kotlin with Compose and Media3 on Android; something lighter on desktop).

**(c) One cross-platform codebase** (Compose Multiplatform, Flutter or React Native).

| Criterion | (a) Shell everywhere | (b) Native Android, shell on desktop | (c) One codebase |
| --- | --- | --- | --- |
| Android playback: background, lock screen, notification, headset keys, audio focus | Weak. A WebView is throttled or stopped in the background unless a native service owns playback. | Best. Media3 is the platform's own answer. | Good, but through a wrapper around the same Media3 (Flutter `audio_service`, React Native track players). |
| Android Auto | Not possible without a native media library service, which no WebView provides. | Native `MediaLibraryService`. | Possible through the wrappers, second-class. |
| Gapless | Web: two audio elements, close but not sample-exact. | ExoPlayer plays a playlist gaplessly for FLAC, Opus, Vorbis, AAC and MP3 with encoder padding information. | Android as (b); desktop depends on a second engine (libmpv or VLC). |
| Offline downloads on Android | WebView storage: quota, eviction, no downloads while the app is closed. | Files on disk, background workers, Media3 cache. | Possible. |
| Desktop media keys (SMTC, MPRIS, macOS Now Playing) | From the browser engine's Media Session, which the web player already feeds. | Same. | Hand-built per operating system. |
| Native feel | Web feel everywhere. | Native on Android; on desktop the web UI is already the desktop design. | In between. Flutter draws its own widgets. |
| Reuse of existing code, translations and design | Highest. | Desktop: everything. Android: translations and design tokens through a generator; no code. | Lowest. Nothing is reused except through the same generators. |
| Upkeep for one developer | Lowest on paper; highest risk in practice because playback on Android would be a hybrid. | Two user interfaces to keep current: web (which is also desktop) and Android. | Three: web plus the new one, and that one has two playback engines. |
| Feature parity with the web app | Automatic. | Automatic on desktop. On Android by choice, feature by feature. | Never automatic. |
| GPL-3.0 | Fine. | Fine: Media3, Compose, OkHttp and Room are Apache-2.0; Electron and Tauri are MIT. | Fine for Flutter and Compose Multiplatform. |

### 3.2 Chosen: native Android, shell on desktop

**Android gets a native app.** The stated bar is "no need for Symfonium any more". That bar is set by Media3-based players: playback that survives the screen turning off, a proper media session, Android Auto, and downloads that work with the app closed. Every other route on Android ends up wrapping Media3 anyway, and a wrapper adds a layer that fails in ways one developer cannot easily debug. The price is a second user interface. It is kept affordable by a firm scope: the Android app is for listening. Scans, enrichment, users, integrations and the other administrator screens stay in the web app, opened in the browser from the app's settings.

**Desktop gets a shell that loads the web UI from the user's server.** On a computer the web app *is* the designed experience, including Sound Lab, the 3D Vibe map and every administrator screen. Loading it from the server rather than bundling it has decisive advantages:

- The UI always matches the server it talks to. There is no compatibility matrix on desktop at all.
- Nothing in the web app has to change for a first version: same origin, same sign-in, same content security policy.
- It works on servers that set `ALLOWED_ORIGINS`.

What the shell adds over a browser tab or the installed PWA has to be worth installing. The list: a server chooser with a connection check, remembered servers, support for a self-signed certificate after an explicit confirmation, a tray icon with basic controls, media keys that work while the window is closed to the tray, start at login, one window that is always "Kima", operating-system notifications, the `kimahub://` link scheme and automatic updates. Offline listening on desktop is *not* in the first version, because the web app has none to reuse; see phase 7.

### 3.3 Rejected alternatives

- **Capacitor or a WebView on Android.** The web player would have to hand playback to a native service to survive the background, and Android Auto has no WebView at all, so the queue and the data layer would exist twice: once in the web player (about 9,700 lines of player and queue code) and once natively. That means rewriting the most delicate part of the stable web app to serve two masters. It is the fastest route to feature parity and the slowest to reliable playback.
- **A trusted web activity or the PWA as "the app".** No Android Auto, no downloads, and it is what exists today.
- **Bundling a static export of the web UI in the desktop shell.** Blocked by the server-rendered root layout, the route handlers, the rewrites, the build-time base address and the dynamic routes ([2.4](#24-what-is-web-specific-or-unstable)). Solving these means changing the foundations of the app that must stay stable, and then keeping a bundled UI compatible with servers of other versions.
- **Flutter.** The strongest of the single-codebase options. Rejected because playback would run on two different engines (ExoPlayer on Android, libmpv on desktop) behind community plugins of uneven upkeep, Android Auto support through `audio_service` trails Media3, a new language enters a TypeScript and Kotlin project, and the desktop result would be a third user interface competing with a web UI that is already better on desktop.
- **Compose Multiplatform for Android and desktop.** Shares Kotlin UI code, but desktop has no Media3: playback needs libVLC or libmpv bindings, and the Windows media controls, MPRIS and macOS Now Playing integrations would each be hand-written. It also creates the third user interface.
- **React Native.** Would reuse TypeScript knowledge and the translation tables directly. Rejected for weak desktop support (none for Linux) and for playback through a third-party wrapper.
- **Subsonic as the app's API.** See [4.1](#41-kimas-own-api-not-subsonic).

### 3.4 Desktop: Electron or Tauri

The request names Tauri, so this is argued separately. Both are compatible with GPL-3.0 and both can load a remote server's pages.

| | Electron | Tauri 2 |
| --- | --- | --- |
| Engine | Bundled Chromium, the same on all three systems, and the engine the web UI's browser tests run on. | The system's web view: WebView2 (Chromium) on Windows, WKWebView on macOS, WebKitGTK on Linux. |
| Media keys | Chromium maps the web player's Media Session to Windows media controls, MPRIS and macOS Now Playing without extra code. | Fine on Windows. On Linux it depends on how the distribution built WebKitGTK, and WebKit's bug tracker has open reports about MPRIS. Otherwise a native crate plus a bridge. |
| Audio | Identical to Chrome, including the Web Audio graph behind Sound Lab. | WebKitGTK plays through GStreamer; codecs depend on installed plugins and on what an AppImage bundles. |
| Self-signed certificates | One API for all systems to accept a certificate the user confirmed. | No uniform hook across the three web views. |
| Bridge to remote pages | A preload script, limited to the configured server's origin. | Capabilities for remote addresses; the addresses are user-chosen, so they must be granted at runtime. |
| Size | About 100 MB installed. | About 10 MB. |
| Language | TypeScript, as the rest of the repository. | Rust for the native side. |
| Upkeep | Follow Electron releases to stay on a supported Chromium. | Engine updates come from the operating system. |

**Decided: Electron.** The criteria put playback reliability first, and Linux matters for a self-hosting audience. Electron's cost is size and a dependency that must be kept current; Tauri's cost is that the one thing this app exists for behaves differently on each system, in a web view the project does not control. It also counts that only Windows is tested by hand for now: with one bundled engine, what works on Windows is far more likely to work on the two systems nobody has checked. Should the choice ever be revisited, the plan changes in one place only (phase 3), and that phase should then start with a playback check on a Linux desktop before anything else is built.

---

## 4. The contract between app and server

### 4.1 Kima's own API, not Subsonic

The Android app uses `/api` only.

- Everything that makes Kima more than a file server is missing from Subsonic ([2.5](#25-subsonic)).
- Mixing both would mean two sign-in schemes, two data models and two error models in one client.
- A client that controls both ends has no need for a lowest common denominator.

Subsonic's real advantage is that its shapes are fixed by a specification. The contract below gives `/api` the same property for the parts the apps use. `/rest` is not touched and keeps its own tests.

### 4.2 Versioning

**No copy of the API under a new prefix.** Duplicating handlers under `/api/v1` would double the surface one developer maintains. Instead:

1. **`apiLevel`**: one integer for the client contract, starting at 1. It rises whenever the contract gains something an app could depend on.
2. **Capabilities**: named flags for optional features (`likes`, `playbackPosition`, `vibe`, `audiobooks`, `podcasts`, `cast`, `lyrics`, `transcoding`…). The app shows or hides features by flag, never by comparing version numbers.
3. **Additive only.** Within the contract, fields are added, never renamed, retyped or removed. A change that cannot be additive gets a new endpoint or a new field next to the old one, and the old one stays for at least the support window (every server release of the previous twelve months).

A new public endpoint tells an app what it is talking to before sign-in:

```http
GET /api/client/info
```

```json
{
  "product": "kima-hub",
  "version": "1.43.0",
  "apiLevel": 1,
  "minClientApiLevel": 1,
  "instanceName": "Kima",
  "signIn": { "deviceLink": true, "password": true }
}
```

It reveals nothing new: `/api/health` already publishes the version and `/api/branding` the name without sign-in. A second endpoint, `GET /api/client/bootstrap`, needs sign-in and returns in one call what the app otherwise collects from four (`/auth/me`, `/settings`, `/system/features`, `/playback-state/limit`): the user and permissions, the capability flags, limits, the key in use and the account's language.

The app sends `User-Agent: KimaHub-Android/<version>` and `X-Kima-Client: android; <app version>; <api level>`.

How the app behaves:

| Situation | Behaviour |
| --- | --- |
| No `/api/client/info` (a server older than the contract, or upstream Kima) | "This server is too old for the app. It needs Kima Hub x.y or newer." The version from `/api/health` is shown when available. Nothing else is attempted. |
| Server `apiLevel` below the app's minimum | The same message with the required version. |
| Server `apiLevel` between the app's minimum and its target | Works. Features whose capability flag is absent are hidden. |
| Server newer than the app | Works. Unknown fields are ignored, unknown enum values map to "unknown", unknown capabilities are ignored. |
| Server `minClientApiLevel` above the app's level | "Update the app." This is the server's way to retire very old clients, and it should be used rarely. |
| The product is not `kima-hub` | "This is not a Kima Hub server." |

The desktop shell needs none of this for the UI, because it shows the server's own pages. It reads `/api/client/info` only to check that the address is a Kima server.

### 4.3 Keeping the contract honest

- **Response schemas on the server.** The backend already uses zod 4 to validate requests. Each contract endpoint gets a zod schema for its *response* in a new `backend/src/contracts/` folder. A Jest test per endpoint runs the real route against the test database and parses the answer with the schema in strict mode for required fields and tolerant mode for extra ones. A change to a contract shape fails the server's own tests, in the pull request that makes it.
- **Golden fixtures shared with the app.** The same tests write one example answer per endpoint to `apps/shared/contract/fixtures/`. The Android unit tests parse exactly these files with the app's own models. A shape change therefore breaks the Android build in the same pull request, without an OpenAPI generator in the toolchain. zod 4 can also emit JSON Schema, which is published next to the fixtures as documentation.
- **Tolerant models in the app.** `kotlinx.serialization` with unknown keys ignored, every non-essential field nullable or defaulted, one model per endpoint mapped to one internal model per concept (one `Track`, one `Album`). The seven track shapes stay the server's business.
- **A support matrix in CI.** The integration tests of the app run against the current server and against the oldest supported server image.

### 4.4 Contract endpoints by phase

Phase 1 freezes only what phase 1 uses; each later phase adds its endpoints to the contract when it starts using them.

| Phase | Endpoints entering the contract |
| --- | --- |
| 1 | `client/info`, `client/bootstrap`, `device-link/verify`, `auth/login` (as a stepping stone), `api-keys` (create, current), `library/artists`, `artists/:id/overview`, `library/albums`, `albums/:id`, `library/tracks`, `tracks/:id/stream`, `tracks/:id/prewarm`, `library/cover-art`, `playlists` (read), `plays`, `tracks/loudness` |
| 2 | `search`, likes (new), `playlists` (write), `playback-state`, `events`, `library/radio`, `mixes`, `vibe/flow`, `vibe/similar`, `tracks/:id/lyrics`, `recently-listened`, `recently-added`, `settings/language`, `artists/:id` |
| 4 | Nothing new for downloads themselves; `library/revision` (new) to refresh the cache; `permissions.keepOffline` and the key's `scope` in `client/bootstrap`; `playedAt` on `plays` |
| 5 | `podcasts` (list, one show, `episodes`, `subscribe`, `unsubscribe`, `refresh`, `discover/top`, `preview/:id`, an episode's `stream` and `progress`, both covers), `audiobooks` (list, one book, `series/:name`, `stream`, `progress`, `cover`), `notifications` (list, `unread-count`, `read`, `read-all`, `clear`, `clear-all`) and their three events, `vibe/search`, `vibe/path`, `discover/current`, `releases/radar`, `releases/download/:albumMbid`; the capabilities `notifications`, `discover` and `releaseRadar` in `client/bootstrap` |
| 6 | `cast/devices` (the list), `cast/play`, `cast/control`, `cast/stop`, `cast/status`, each with its refusals and their codes. Adding and removing a speaker by address stays outside: it is an administrator's job, which an app's key never has |

### 4.5 Server changes

All additive. None changes what the web app or a Subsonic client sends or receives today.

**Phase 0 (before any app code):**

| # | Change | Why | Compatibility |
| --- | --- | --- | --- |
| S1 | `GET /api/client/info`, public | Recognise a Kima server and its API level before sign-in | New route |
| S2 | `GET /api/client/bootstrap`, signed in | One call at start; carries capability flags | New route |
| S3 | `POST /api/device-link/verify` and `POST /api/api-keys` also return the new key's `id` | The app must know its own key | New field |
| S4 | `GET` and `DELETE /api/api-keys/current`, valid only when the request is signed in with a key | Sign-out removes the device's key from the server | New routes |
| S5 | Response schemas, contract tests and fixtures for the phase 1 endpoints | [4.3](#43-keeping-the-contract-honest) | Tests only |
| S6 | An optional `pairingNumber` (four to six digits) in the `verify` request, shown to the owner at approval and not stored. The limit on wrong codes that was planned here was dropped, see [5.1](#51-linking-a-device) | [5.1](#51-linking-a-device) | The new field is optional |
| S7 | The `/device` page becomes reachable from **Settings → Native Apps**, shows the pairing number at approval, and on an Android device gains an "Open in the app" button that uses `kimahub://link?server=…&code=…` | The page exists but nothing links to it; a phone cannot scan its own screen | Web UI addition. The QR code keeps its present content (`kima://link?code=…&server=…`), which the app's scanner reads, so anything else that reads it today keeps working. |

**Phase 2:**

| # | Change | Why | Compatibility |
| --- | --- | --- | --- |
| S8 | Likes in `/api`: `PUT` and `DELETE /api/library/tracks/:id/like`, `GET /api/library/liked` (paged tracks with the time of liking), `GET /api/library/liked/ids` | Likes are requested, and only Subsonic can write them today | New routes on the existing `LikedTrack` table, so stars set in Symfonium and likes set in the app are the same thing |
| S9 | `POST /api/playback-state` accepts optional `position` (milliseconds) and `changedBy` | Resume inside a track on another device. The columns exist and Subsonic already writes them. | Optional fields; a request without them behaves as today |
| S10 | A `playback-state:updated` event on the event stream with `{updatedAt, changedBy}` | Follow another device without polling | New event type. To be verified first: the web app ignores event types it does not know. |
| S11 | Search results carry the real track number and cover | The app caches what it shows | Fills fields that are placeholders today |
| S12 | Optional `clientType` and `clientVersion` on an API key, filled from `X-Kima-Client`, shown in the device list | "Pixel 8 · Kima Hub app 1.2 · used today" | Two nullable columns |
| S19 | A heart button for tracks in the web app, using S8 | A like set in the app must be visible and changeable on the web | Web UI addition |
| S20 | `POST /api/auth/change-password` accepts an optional `revokeApiKeys`, and the web form gets a box "also unlink all apps and devices" | After a lost phone, a password change should be able to cut off its key | Optional field; the box is unchecked by default, so Subsonic clients are not surprised |

**Later, each decided when its phase starts:**

| # | Change | Phase | Note |
| --- | --- | --- | --- |
| S13 | `GET /api/library/revision`: a token that changes when a scan finishes or the library is edited | 4 | Tells the app its cached lists are stale. Not a change feed. |
| S14 | A scope on API keys: a key the app obtained, by device link or by the password fallback, cannot use administrator routes. Keys made by hand in Settings keep their present rights. | 4 | Decided. [5.5](#55-user-permissions). Touches the core of `requireAdmin`; needs its own careful review. |
| S18 | A user permission "may keep music offline", on by default, returned by `auth/me` and `bootstrap` and set in User Management | 4 | Decided, in place of reusing `canDownloadTracks`. One new column with a default; followed by the app ([5.5](#55-user-permissions)). |
| S21 | `POST /api/plays` accepts an optional `playedAt` | 4 | For plays heard offline and reported later. Optional field; the duplicate rule that makes a repeat harmless already existed. |
| S22 | `POST /api/podcasts/:podcastId/episodes/:episodeId/progress` checks its body, and that the episode belongs to that podcast and the caller follows it | 5 | A wrong type or an unknown episode was a 500 and is now a 400 or a 404. What the web player sends is accepted as before. |
| S23 | The capabilities `notifications`, `discover` and `releaseRadar` in `GET /api/client/bootstrap` | 5 | New names in an object that apps read tolerantly. `releaseRadar` is true only while a Lidarr is configured. |
| S24 | An episode the server holds is streamed with an `ETag` and `Last-Modified` | 5 | So that a download that was cut off can be continued safely. New headers on the 200 and 206 answers; no status changes, and no 304. |
| S25 | Every refusal of `POST /api/cast/play` and `POST /api/cast/control` carries a `code` next to its `error` | 6 | Three different reasons are a 502 and the sentences are English only, so an app could not say in its own words what went wrong. New field; statuses and sentences are as before, and the web app reads only `error`. |
| S26 | `POST /api/cast/control` refuses a `seek` without a place (or with one below zero) and a `volume` without a level with a 400 | 6 | It was a 409 with the session's status, as if the speaker had failed. The web player always sends a number with both, so its requests are answered as before. |
| S27 | `POST /api/device-link/approve/:code` accepts an optional `adminRights` and an optional `pairingNumber`. With `adminRights: true` the linked key gets scope `full`, but only for a desktop app, only from an administrator who is not signed in with an app's key, and only when `pairingNumber` names the waiting device. The waiting status carries `canGrantAdminRights: true` when the choice would be honoured | after 7 | Decided on 10 December 2026: a desktop app an administrator links may administer, by an explicit choice at each approval; a phone never. Optional fields: a request without them is answered exactly as before. A wish that is not allowed is no error: the device is linked as an app and the answer says `adminRights: false`. No API level raised |
| S15 | An Opus transcode tier for mobile data | 4 or later | Half the size of MP3 at the same quality. Optional. |
| S16 | Changes since a point in time, with deletions | Not planned | Only if a full offline library becomes a goal. Needs modification times and tombstones on albums and artists. |
| S17 | `filePath` removed from the radio answer | Not in this plan | A removal, so not additive. Worth a separate look: every signed-in user currently sees server paths. |

---

## 5. Security

### 5.1 Linking a device

**Main route: device link.** It suits the requirements as built: the app never sees the password, two-factor is covered because the person approving is already signed in with it, and the result is a key for this one device.

1. In the web app: **Settings → Native Apps → Link a device**. A code and a QR code appear.
2. In the app: scan the QR code (it already carries the server address and the code), or type the address and the code. Opened on the phone itself, the page offers a button that opens the app through `kimahub://`.
3. The app calls `/api/client/info`, then `verify` with its device name, and waits.
4. The web page shows "*Pixel 8* wants to link" with approve and deny.
5. On approval the app receives its key, stores it ([5.2](#52-storing-the-key)) and calls `bootstrap`.

Hardening, given that `verify` needs no sign-in:

- **No separate limit on wrong codes.** The first plan added one per address. It was dropped while building: an existing test states the opposite on purpose ("wrong codes are not capped across the server, so a stranger cannot block linking"), and the server's own rule is that an address can be claimed by a client and is not something to count guesses against. A code has about a billion possibilities and lives five minutes, the general request limit applies, and a right code still gives nothing without the owner's approval. The pairing number below closes what remained.
- **A pairing number.** A code alone proves little: someone who guesses or observes a code can send their own request with a plausible device name, and the owner may approve the wrong device. The app shows a random four-digit number and sends it along; the web page shows it next to the device name ("Pixel 8 · 4821"). The person approves only when the numbers match. This is S6. An app that sends no number is shown as before, so nothing that links today changes.
- The QR code is scanned with ZXing inside the app. No Google ML Kit, which is proprietary.

**Fallback route: sign in with the password.** For someone with only the phone at hand. The app sends username, password and, when asked, the two-factor code to `/api/auth/login`, uses the short-lived token once to create an API key named after the device, and then discards both token and password. Nothing but the key is ever written to storage. Recovery codes work in the same field.

**Desktop.** The first version signs in exactly as a browser does, inside the shell: the web app keeps its tokens in the shell's own profile, as it does in a browser today. The password is not stored. Moving the desktop credential into the operating system's keychain is phase 7.

### 5.2 Storing the key

- **Android:** the key is encrypted with an AES-GCM key that lives in the Android Keystore (hardware-backed where the device offers it) and never leaves it; only the ciphertext is saved. The Keystore is used directly, not through the deprecated `EncryptedSharedPreferences` wrapper. Credentials are excluded from cloud backup and device transfer.
- The key travels only in the `X-API-Key` header. It is never placed in an address, a log line, a crash report or the notification artwork path. Media3 and the image loader share one HTTP client that adds the header.
- Where something outside the app's process must fetch media by address, the app asks for a stream ticket (4 hours, streaming and covers only).
- **Desktop, phase 7:** the shell links as a device, keeps the key through the operating system (DPAPI on Windows, Keychain on macOS, the Secret Service on Linux) and adds the header to requests for the server's origin. The plan expected this to need a small change to the web app's sign-in check; when it was built in phase 7 ([7.8](#78-what-phase-7-delivered)) it did not: the web app asks the server who is signed in, and that request succeeds once the shell adds the header.

### 5.3 Revoking a device

- **From the web app:** Settings → Native Apps lists every key with its name and last use; removing one cuts off that device at its next request. This exists today.
- **From the device:** signing out deletes the key on the server (S4), then locally. Offline, the local copy is deleted at once and the server-side deletion is retried.
- **When a key stops working:** any `401` on a signed-in call makes the app drop the key, stop playback of anything not downloaded and return to the link screen. Downloads on that device are removed as well.
- **Password change.** Today it does not touch API keys. Decided (S20): the change-password form gains a checkbox "also unlink all apps and devices", unchecked by default so Subsonic clients keep working as they do now.

### 5.4 Plain HTTP and private certificates

Kima is built for home networks, so the app must accept `http://` on a LAN, and Android refuses that unless the app allows it.

- **HTTP.** The app's network security configuration permits cleartext, because the allowed hosts cannot be known in advance; Jellyfin, Home Assistant and Symfonium do the same. The app itself adds the judgement: an `http://` address on a private, link-local or carrier-grade-NAT range (which covers Tailscale) or a `.local` name is accepted after a short question; any other `http://` address needs an explicit confirmation that the key and the music travel unencrypted. (As built, the app asks in both cases, with a different text.) `https://` is tried first when no scheme is typed.
- **A private certificate authority.** Since Android 7 apps ignore authorities the user installed. The configuration adds the user store to the trust anchors, so a home CA installed on the phone simply works.
- **A self-signed certificate.** The app shows the certificate's SHA-256 fingerprint and the names it is valid for and asks once. On confirmation that one certificate is pinned for that one server. A later change of certificate stops the connection and asks again. There is no "accept all certificates" switch. Streaming and images use the same pinned client.
- **Desktop.** The shell applies the same rule through Electron's certificate verification hook. Without confirmation a bad certificate shows an error page, as in a browser.
- **A reverse proxy that asks for its own sign-in** (Cloudflare Access, Authelia, client certificates) is not supported in the first versions. Optional custom request headers are a possible later addition.

### 5.5 User permissions

- The app holds no rights of its own. The server checks every request against the database, as [user-permissions.md](../user-permissions.md) describes, and the app reads `canRequestAlbums` and `canDownloadTracks` from `bootstrap` only to hide what would be refused. A refused request (`403`) is shown as "not allowed", and the flags are refreshed.
- Actions that fetch new music (Discover generation, Release Radar downloads, Soulseek, imports) appear only with the matching permission. The Android app's first phases contain none of them.
- **Downloads for offline listening.** Today the server ties "save a file on a device" to `canDownloadTracks` in both places where it has an opinion: `/api/offline` and Subsonic's `download`. That mixes two different things, fetching new music onto the server and keeping a copy on a phone. Decided: the app gets its own permission, "may keep music offline" (S18), on by default and set per user in User Management next to the two existing ones. Without it the app shows no download button and removes downloads it already has. `canDownloadTracks`, `/api/offline` and Subsonic keep their present behaviour. To be honest about its strength: unlike the two existing permissions, this one cannot be enforced by the server alone, because any client that may stream can keep the bytes. It is a rule the app follows, and [user-permissions.md](../user-permissions.md) will say so when it is built.
- **Administrators.** A key made by hand in Settings can administer when its account can. A key an installed app obtained for itself cannot, whoever it belongs to (S14, built in phase 4), with one exception that is an administrator's explicit choice each time (S27): when approving the link of a desktop app, an administrator can give that computer administrator rights, with a switch that is off by default. The server honours it only when the approver's account is an administrator at that moment and again when the key is made, the approval is not signed in with an app's key, the waiting device said it is the desktop app, and the approval names the device by its pairing number. The Android app never calls an administrator route and its key never administers. The account's role is still checked on every request, so a key with the rights stops administering when its account does. A computer that was given the rights can administer until its key is removed in Settings → Native Apps, where it carries the mark "Administrator rights".

### 5.6 Privacy

Kima has no telemetry ([PRIVACY.md](../../PRIVACY.md)), and the apps keep that: no analytics, no crash reporting service, no advertising id, no Google Play Services, no Firebase. The apps contact the user's server and nothing else, with two exceptions. Both apps ask GitHub Releases whether a newer version exists, at most once a day, without the device key or anything about the user or the server; each has a switch to turn it off (the Android app since `0.6.0-beta.1`). And a cover of a podcast, an episode or a Release Radar entry that the server gives as an address at its publisher is fetched from there by the Android app, as a browser showing the web app does, without the device key. `PRIVACY.md` gains a section about the apps in the phase that ships them.

---

## 6. Repository, CI, signing and releases

### 6.1 One repository

```text
apps/
  android/     Gradle project: Kotlin, Compose, Media3
  desktop/     Electron shell: TypeScript
  shared/
    contract/  JSON Schemas and golden fixtures, generated by the backend tests
    i18n/      Strings that exist only in the apps, and the key map
    design/    Design tokens taken from the web app
  testing/     Compose file and seed script for a disposable Kima with synthetic music
backend/src/contracts/   Response schemas of the contract endpoints
docs/apps/               This document; later the user guides
```

Why not separate repositories: the contract and its two sides change together and should be reviewed and tested in one pull request; the translation and design sources live here; and one developer gains nothing from coordinating three repositories. The costs are real and are handled as follows:

- **The Docker image must not change.** `apps` is added to `.dockerignore` (it already lists `android` and `ios`).
- **Server CI must not run for app-only changes, and the reverse.** The app workflows are filtered on `apps/**`, `backend/src/contracts/**` and their own files; the heavy image workflows get the matching exclusions.
- **Server releases must not be disturbed.** Image publishing reacts to tags that start with `v`. App tags are `android-v1.0.0` and `desktop-v1.0.0`, and app releases are never marked as the repository's latest release. Phase 0 verifies this against the release tooling under `.github/ci/` before any tag is pushed.

### 6.2 Sharing between web and apps

Code is not shared: the languages differ and the web app has no package boundary. Three sources are:

- **The contract** ([4.3](#43-keeping-the-contract-honest)).
- **Translations.** The web catalogue (`frontend/lib/i18n/english-catalog.ts` and the four language tables) holds about 2,700 flat entries keyed by the English sentence, with `{name}` placeholders and no plural forms. A small generator builds Android's `strings.xml` for the five languages from a key map (Android resource name → web key), converting placeholders and escaping. So "Add to playlist" reads the same in both places and is translated once. Strings that only the app needs, and all plurals, live in `apps/shared/i18n/` in the same format with Dutch as the reference, as [internationalization.md](../internationalization.md) describes for the web. Android's lint treats a missing translation as an error. The app's language follows the account's language (`PUT /api/settings/language`) and can be overridden on the device.
- **Design.** The tokens in `frontend/app/globals.css` (amber brand `#fca200`, the near-black backgrounds, the text greys, the 12/20/24 pixel radii, Montserrat) go into `apps/shared/design/` and generate the Compose theme. The app is dark only, as the web app is, does not use Material You's wallpaper colours by default, and applies the instance's accent colour from `/api/branding` at runtime as the web app does. Montserrat is under the Open Font License and is bundled.

### 6.3 Android build

- Kotlin, Compose with Material 3 components restyled by the Kima theme, Media3, OkHttp with Retrofit and `kotlinx.serialization`, Room, WorkManager, Coil, Hilt. All Apache-2.0.
- A few Gradle modules, not dozens: `app` (screens), `core` (network, data, models, theme), `player` (the media service).
- Minimum: Android 8.0 (API 26). Target: the current release.
- The app has no Google-only dependencies, so the same build serves GitHub, F-Droid and Play.

### 6.4 CI

| Workflow | Trigger | Does |
| --- | --- | --- |
| PR Checks (existing) | Every pull request | The backend tests now include the contract tests, which fail when an answer or a fixture is out of date; a new step keeps the apps apart from the image and its releases |
| Apps checks | Pull requests touching `apps/`, the web stylesheet or the web translations | Unit tests of the shared sources and generators; design tokens match the stylesheet |
| Apps test server | Pull requests touching `apps/testing`, and on request | Builds the image, starts the throwaway Kima with generated tones, prepares it through its API |
| Android checks | Pull requests touching `apps/android` or the shared sources | Generated strings and theme are current; lint with warnings as errors; unit tests; debug and release builds. The debug APK and a picture of every screen are kept as artifacts |
| Android integration | Pull requests touching `apps/android` or `apps/testing`, or started by hand | Builds the server image, starts a disposable Kima with generated tones, and runs the app's linking, browsing, streaming and playback code against it on the JVM, and since phase 2 two devices sharing one queue, likes against Subsonic and playlist editing. A second job runs on emulators with Android 15 and Android 17: the Keystore, the playback service, and the app's own screens against that service (an album opened and "Play all" pressed, a track tapped) |
| Desktop checks | Pull requests touching `apps/desktop` or the shared sources | Generated strings are current; types; unit tests; on Windows, macOS and Linux runners an unsigned build, and a Playwright test that starts the shell from its sources and again as packaged, with a stand-in for the server. The builds are kept as artifacts |
| Desktop integration | Pull requests touching `apps/desktop` or `apps/testing`, or started by hand | Builds the server image, starts the disposable Kima, and lets the real shell choose it, sign in, play, try to leave the server and meet a home-made certificate |
| Android release | Tag `android-v*` | The checks again, then a signed APK with its checksum on a GitHub Release that is never marked as latest. No AAB: that format is for the Play Store, which is not a channel (decision 2) |
| Desktop release | Tag `desktop-v*`, or by hand from `main` | The checks again on all three systems, then a Windows installer, macOS disk images for both architectures and a Linux AppImage, each started once as packaged, with update metadata and checksums on a GitHub Release that is never marked as latest. No `.deb` yet ([7.4](#74-what-phase-3-delivered)) |

Third-party actions are pinned and the workflows get no more permissions than they need, as the existing ones do.

### 6.5 Signing

Signing keys are the one thing only the maintainer can provide. Decided: the maintainer creates the Android keystore at the start of phase 1, and desktop builds start unsigned, labelled as previews.

- **Android.** One release keystore, created once, kept offline in two places and in the repository's Actions secrets. **Losing it means no existing installation can ever be updated**, so the backup matters more than anything else in this section. On Play, Play App Signing holds the app key and this becomes the upload key.
- **Windows.** Without a code-signing certificate the installer triggers a SmartScreen warning. Options: accept the warning for now, apply to a signing programme for open-source projects, or pay for a certificate.
- **macOS.** Without an Apple Developer ID (a yearly fee) the app is not notarised, and recent macOS versions make opening it a multi-step chore. Automatic updates on macOS also require signing.
- **Linux.** No signing needed. Checksums are published for every file.

### 6.6 Updates and distribution

- **Android.** GitHub Releases is the channel, with stable file names so Obtainium can follow it. Since `0.6.0-beta.1` the app looks for a newer release at most once a day, when it is opened, with a switch under Settings → Updates that is on by default; a line in Settings and a bar on Home that can be closed say what it found. Since `0.7.0-beta.1` (the maintainer's request of 10 December 2026) **Update** there downloads that release's APK and `.sha256` from the fixed GitHub download address (https, redirects only to GitHub's own hosts), checks the SHA-256, the package name, that the version is not older and that the signing key is the app's own, and hands it to Android's package installer, which asks the person to confirm. Nothing happens without that tap; it needs `REQUEST_INSTALL_PACKAGES`, which Android asks the person to allow once. A tool such as Obtainium still works. The Play Store and F-Droid are not planned. One consequence to explain in the user guide: Android Auto shows media apps from the Play Store without ceremony, but hides sideloaded ones until the user enables "Unknown sources" in Android Auto's hidden developer settings.
- **Desktop.** The shell updates itself from GitHub Releases, on Windows and Linux AppImage from the start, on macOS once signed. It also follows Electron releases: a dependency bot proposes each one and CI's smoke test gates it.
- **Versions.** Each app has its own version, independent of the server's. What ties them together is `apiLevel`, not the number.

---

## 7. Phased build plan

Each phase ends in something installable that can be judged on a real device. A phase is finished when its tests pass in CI **and** the maintainer's checklist passes; the next one does not start earlier. Sizes are relative (S, M, L), not dates.

Three kinds of test recur:

- **Unit:** on the JVM or in Node, no network.
- **Integration:** against a real Kima from `apps/testing/`, a compose file that starts the image built from the same commit, a tiny library of generated tones with proper tags (no copyrighted audio), one administrator and one restricted user.
- **By hand:** a checklist for the maintainer's phone, car and computers, kept in `docs/apps/` and updated every phase.

### Phase 0: foundations (S)

*Result: the server says what it is and what it supports; the repository is ready; no app exists yet.*

- Server changes S1 to S7.
- `apps/` scaffolding, `.dockerignore`, CI filters, the disposable test server, the translation and theme generators.
- Verify that app tags and releases cannot trigger or confuse the server release pipeline.

Tests: backend unit and contract tests; the existing web end-to-end and Subsonic tests unchanged and green; the image's contents compared before and after.
By hand: on your own server, open **Settings → Native Apps**, find the link page, see a code and a QR code; confirm an existing Subsonic client still plays.

#### 7.1 What phase 0 delivered

Built on 6 December 2026, on the server at v1.42.0. No version number was changed and no changelog entry written: both belong to the release the maintainer cuts.

| Item | Delivered | How it was tested |
| --- | --- | --- |
| S1, S2 | `GET /api/client/info` and `GET /api/client/bootstrap`. Bootstrap carries the user, `permissions` (`admin`, `requestAlbums`, `downloadTracks`), the key the request was signed with, the language and playback quality, capability flags and the queue limit | Route tests on a real database |
| S3, S4 | The new key's `id` in the answers of `verify` and `POST /api/api-keys`; `GET` and `DELETE /api/api-keys/current` | Route tests, among them that a device can never reach another device's key |
| S5 | 25 answers under contract in `backend/src/contracts/`, each with a schema, a real example in `apps/shared/contract/fixtures/` and a JSON Schema | A test that signs in as an app does and calls the real routes; proven to fail on a dropped field, a withdrawn promise and a changed example |
| S6 | The optional pairing number | Route tests |
| S7 | The row in **Settings → Native Apps**, the pairing number at approval, "Open in the app" on Android, five new sentences in five languages | Unit tests, and a run in a real browser on a desktop and an Android profile, in Dutch |
| Repository | `apps/` with its guides, `apps` in `.dockerignore`, a rule that keeps app source folders named `data` tracked | The isolation check below |
| Generators | Design tokens from the web stylesheet and the Kotlin theme file from those; Android `strings.xml` in five languages from the web translations | 20 unit tests in Node, no dependencies |
| Test server | A generated library of tones, a compose file and a seed script | The library and the seed were run against a real server process started empty; the compose file itself could not be run where this was built (no Docker) and gets its first run from the "Apps test server" workflow |
| Release safety | `.github/ci/check-apps-isolation.py`, run on every pull request | Its self-test rejects ten weakened inputs |

Two deviations from the plan as approved:

1. **No limit on wrong link codes** (half of S6). The reason is in [5.1](#51-linking-a-device). One existing test gained one line, because it pinned the exact answer of `verify` and that answer has the new `apiKeyId` field.
2. **"Open in the app" shows on Android only.** The desktop app signs in like a browser first (decision 8), so a desktop has nothing that takes the link yet. The button comes to desktops with the keychain-held key in phase 7.

One thing learned for phase 1: a track's `mime` field holds the format as the scanner names it ("FLAC", "MPEG 1 Layer 3"), not a media type. The app shows it and takes the real type from the stream's `Content-Type`. The contract says so.

Whole-suite results at the end of the phase: backend 342 test files with 2,958 tests, all green; frontend unit tests 152 files with 1,175 tests, all green; frontend lint without errors; both type checks clean; the repository's own guard scripts (documentation links and references, privacy, naming, release metadata, compose, publisher) pass.

Not done where this was built, and left to CI on the pull request: the web end-to-end (Playwright) suites, and building the image to compare its contents. That `apps/` cannot enter the image is checked statically instead, and the backend was type-checked without its test folders, as the image build sees it.

### Phase 1: Android — link, browse, play (L)

*Result: an APK that links to your server, shows your library and plays it reliably.*

- First start: server address or QR code, connection check, HTTP and certificate handling, device link with the pairing number, password fallback with two-factor, key in the Keystore, sign-out that removes the key.
- Browse: artists, albums, album and artist pages, tracks, playlists (read only). Paged lists, cached so that reopening is instant and a slow network shows the previous state.
- Play: Media3 service with queue, next, previous, seek, shuffle, repeat; gapless; background playback; media notification and lock screen; headset and Bluetooth keys; audio focus and pausing when headphones are pulled; resuming the queue after the app was killed; quality choice (original or a transcode, with prewarming of the next track); volume levelling from the server's loudness values; plays reported to the server.
- Kima look in the five languages, for the screens that exist.

Tests:
- Unit: models against the golden fixtures; repository and paging logic against a mock server; queue logic; the address and certificate rules; the "too old / too new server" matrix.
- Integration: link by code against the real server (approve, deny, expire, wrong code); password and two-factor fallback; every phase 1 endpoint; a range request and a seek; a revoked key leading to the link screen; on an emulator, the service playing three tracks back to back and surviving the activity being destroyed.
- By hand: link by QR and by typing; deny once. Play an album of a live or continuous recording and listen at the track changes. Lock the phone for an hour of playback. Take a call in the middle. Use Bluetooth and headset buttons. Switch from Wi-Fi to mobile data mid-track. Kill the app and reopen it. Remove the device in the web app and watch the app sign out. Try the `http://` LAN address and, if you have one, the `https://` address with your own certificate. Compare battery use over an evening with Symfonium.

#### 7.2 What phase 1 delivered

Built on 6 December 2026 in `apps/android`. No server file changed in this phase: the app uses what phase 0 added and nothing else. Nothing was released; the first release waits for the maintainer's signing key ([apps/android/README.md](../../apps/android/README.md#the-signing-key)) and the check by hand ([android-hand-checklist.md](android-hand-checklist.md)).

| Part | Delivered |
| --- | --- |
| First start | Address typed or taken from the QR code (scanned on the phone itself, no Google service); the connection check with the too-old and too-new answers; a warning before plain `http`, worded differently for a home network and for the internet; a self-made certificate shown with its fingerprint and pinned after an explicit yes, and a changed certificate never accepted silently; linking with the code and the pairing number; the password fallback with two-factor; the key sealed by the Android Keystore; sign-out that removes the key on the server and everything saved on the phone |
| Unlinking | A device removed in the web app is back at the first screen at its next request, with its key, caches and queue gone |
| Browse | Albums, artists, tracks and playlists as paged lists, album, artist and playlist pages, all kept in a local database so that reopening is instant and an unreachable server shows what was saved, with a note |
| Play | A Media3 service with queue, next, previous, seek, shuffle and repeat; gapless as Media3 provides it; background playback; notification and lock screen; headset and Bluetooth keys; audio focus, and pausing when headphones are pulled; the queue restored after the app was killed; four qualities, with the server asked to convert the next track ahead of time; volume levelling from the server's loudness values; plays reported, and kept for a retry when the server cannot be reached |
| Look and languages | The Kima colours and shapes from the generated theme, all texts from the generated string files in English, Dutch, German, French and Spanish, layouts that widen on an unfolded foldable and on tablets |
| Release | A shrunk release build signed from a file git ignores or from the workflow's secrets; the version taken from the tag; three workflows ([6.4](#64-ci)) |

How it was tested:

| Kind | What | Result |
| --- | --- | --- |
| Unit, on the JVM | 184 tests: the models against every golden fixture of the contract; the address, `http` and certificate rules; the version matrix; linking, sign-in and sign-out against a stand-in server; paging and the cache; queue, shuffle, repeat and restore logic; levelling; play reports; the screens' own logic | All pass |
| Screens | 20 pictures of the real screens, drawn against a stand-in server: phone and unfolded foldable, each of the five languages at least once | Looked at one by one; this found titles drawn black on the dark background, fixed in the theme. Repeating these tests dozens of times found a second fault, below. Each test class runs in a process of its own, after work left behind by one class was seen to fail the next |
| Lint | Android lint on all three modules, warnings as errors | Clean; the deliberate exceptions are in `apps/android/lint.xml` and the files they concern, each with its reason |
| Against a real server | 17 tests with the app's own code against a server started from this repository's source, with the generated library: link approved, denied, wrong code, a second device on the same code, nobody answering; password; two-factor with a real authenticator code; every phase 1 route; whole, partial and converted streams; an ordinary user's key refused on an administrator route; no key and a made-up key refused; a device removed in the web app; sign-out. Then real decoding: an album of three tracks played back to back, in original and in converted quality, each play reported, and a seek | All pass |
| On a device | 4 tests: the real Keystore, and the service playing three tracks while the screen is destroyed | **Written and compiled, not yet run**: there was no emulator where this was built. They get their first run from the "Android App Integration" workflow |
| By hand | The checklist | The maintainer's, on the Honor Magic V5 |

One fault found by repetition deserves its own lines, because it would have reached a phone. About once in thirty-five runs a library tab stayed on "Nothing here yet" although the server had answered. The cause is in the paging support of the database library (room-paging 2.8.5): a list that is still busy with its first read ignores the notice that its table changed, so a page stored in exactly that moment never shows. A fast server on a home network makes that moment easy to hit. The app no longer depends on that notice: when a page is stored, the lists on screen are renewed directly. A unit test holds this down; it fails without the fix.

Where this left the plan, and what is not proven yet:

1. **The three Android workflows have not run.** They start on a pull request to `main`. Until then the emulator tests are unproven, as are the workflow files themselves. The same still holds for the "Apps test server" workflow of phase 0.
2. **"Expire" is tested as "nobody answers".** A code lives five minutes on the server and the tests do not wait that long. The server gives an expired and a used code the same answer, and that answer is tested with a used code.
3. **The shrunk release build is built but not exercised by tests**; the tests run the debug variant. That is why the checklist asks for a release build.
4. **The version named in one message is a guess.** Whether a server is new enough is decided by the `apiLevel` of `/api/client/info`, which a server from before phase 0 does not answer at all. Only the sentence shown for such a server names a version, "needs Kima Hub 1.43 or newer", on the assumption that the release containing phase 0 gets that number; the source still says 1.42.0. `FIRST_SERVER_VERSION` in `core/net/Compat.kt` must be set to the real number when that release is cut. (The candidate prepared after phase 2 is v1.43.0, so the guess holds.)
5. **No AAB**, as the table in [6.4](#64-ci) says.
6. **The Gradle wrapper carries no checksum of the Gradle download.** The checksum could not be fetched where this was built. One line in `gradle/wrapper/gradle-wrapper.properties` adds it.
7. **Smaller things left for later phases.** Covers are cached by address, so a replaced cover shows after the cache turns over or after signing out (phase 4 reworks the cache for offline). Play reports that could not be sent are retried while the app lives, not after it was killed. Volume levelling is off until switched on. The language follows the phone, or Android's per-app setting on Android 13 and later; the app has no language switch of its own. An artist's page opens albums but has no "play all".
8. **Tested Android versions.** The JVM tests emulate Android 15. The emulator job ran Android 15 only; since 7 December 2026 it also runs Android 17, the version the app is built for. A real phone with Android 17 is covered by the hand checklist only.
9. **Battery, calls, Bluetooth and an hour with the screen off** cannot be automated and are on the checklist.

### Phase 2: Android — a daily driver (L)

*Result: nobody needs to open the web app or Symfonium to listen.*

- Server changes S8 to S12, S19 and S20.
- Search; likes and a liked-tracks list; playlist create, rename, delete, add, remove, reorder; queue editing; the home screen; radio, mixes and mood mixes; Flow with "more" and "less"; similar tracks; lyrics, synced where available; sleep timer.
- The queue and position follow the account across devices, with compare-and-set and the new event.
- Settings: language, quality on Wi-Fi and on mobile data, about, open the web app.

Tests: fixtures for the new endpoints; conflict handling of the queue (two clients, one loses and merges); a like set in the app visible through Subsonic's starred list and the reverse; event stream reconnects.
By hand: start an album on the computer, continue on the phone at the same second, and back. Like in the app, see it in Symfonium. Edit one playlist on two devices. Use the app as your only player for a week and note every time you reach for something else.

#### 7.3 What phase 2 delivered

Built on 6 and 7 December 2026: first the server changes, then the app in `apps/android`. Nothing was released. A debug build was handed to the maintainer to try; it needs a server that runs this branch, because the app now asks for contract level 2.

The server side:

| Item | Delivered | How it was tested |
| --- | --- | --- |
| S8 | Likes in `/api` on the rows a Subsonic client reads as stars: set, remove, the liked tracks paged with the time of liking, and the ids alone | Route tests on a real database; from the app against a real server, in both directions through Subsonic's `getStarred2`, `star` and `unstar` |
| S9 | `POST /api/playback-state` takes an optional `position` in milliseconds and `changedBy`. A client that sends neither leaves both alone, except when it moves to another item: then they are reset, because they described the previous one | Route tests; two app instances and a browser-style client against a real server |
| S10 | Every change of the saved queue, through `/api` or Subsonic, sends `playback-state:updated` to the account's connected clients. Verified first, as the plan asked: the web app's event handler has no default branch, so it ignores the new type | Route tests; the app's event stream against a real server |
| S11 | A track in the search answer carries its real number, its disc and the album's cover | Route test on a real database |
| S12 | A key remembers the client type and version from `X-Kima-Client`; the device list in the web app shows them | Route tests |
| S19 | A heart for tracks in the web app: in the album rows from tablet width up, in the player bar and in the open player | Component tests |
| S20 | `revokeApiKeys` on the password change, removed in the same transaction as the password changes, and the unticked box in the web form | Route tests; component test |
| Contract | Level 2. 58 answers under contract (25 after phase 0), each with a schema and a real example; the capability flags `likes` and `playbackPosition` | The contract tests call the real routes. Answers that come in a random order or depend on the day are settled before they are kept, so the examples do not change from run to run |

The app:

| Part | Delivered |
| --- | --- |
| Finding music | The app opens on Home: Flow, liked songs, radio, the mixes, the moods, the artists played and added lately. A bar with Home, Search and Library, each keeping its own pile of pages. Search answers while typing, with artists, albums and tracks |
| Every track | A menu, also by pressing and holding the row: like, play next, add to queue, add to playlist, go to the album or the artist, similar tracks, Flow from here. A small heart in the lists |
| Likes | Answer the finger at once and tell the server right after; a like the server refused goes back, with a message |
| Playlists | Made, renamed, deleted, filled from track menus, rearranged and thinned out in an edit mode. A playlist somebody else shared can be played and not changed |
| Queue | Play next, add at the end, move, remove, clear what is coming, while the music goes on. With shuffle on, "play next" really comes next and "add to queue" really comes last |
| Stations | Shuffle all, by genre, by decade, from an artist; the daily mixes and the mood mixes |
| Flow and similar | Flow from Home or from a track, extended by the playback service when six or fewer tracks are left, also with the screen off and after a restart; "more" and "less" in the player. It ends as in the web app: when the queue is changed by hand, shuffled, replaced or taken over by another device. Offered only when the server has analysed the library (the `vibe` flag) |
| Lyrics and sleep | Lyrics in the player, the sung line lit and tappable when they are synced. A sleep timer: after a time, or at the end of the track |
| Across devices | The queue, the track and the second inside it follow the account. A change here is saved a moment later on top of the state this device last saw, a pause at once. A change elsewhere is taken over here, paused: one account plays in one place at a time. When both changed, the save that comes second is refused once and merges: each part this device changed (what plays with its queue; shuffle) wins, the rest comes from the server. A queue longer than the phone holds is taken in part and the rest stays on the server untouched. A podcast or audiobook on another device is left alone. A switch in the settings turns all of this off |
| Settings | Quality on Wi-Fi and on connections paid by use; volume levelling; following the other devices; the language, saved to the account so the web app follows; about; open the web app |

How it was tested:

| Kind | What | Result |
| --- | --- | --- |
| Unit, on the JVM | 287 tests (184 after phase 1): every level 2 example of the contract read by its model, also with fields a newer server might add; likes, playlist changes and their caches; the event stream's reconnecting; queue editing and shuffle order in a real player; the rules of following another device, case by case; Flow; the sleep timer | All pass |
| Screens | 42 pictures (20 after phase 1), every new screen drawn against a stand-in server, on a phone and unfolded, each language at least once | Looked at one by one |
| The whole app | 5 tests that start the real activity with everything wired as on a device, only the Keystore replaced: the three places and their back stacks, Home to a mix, a mood, a station and the settings, a liked track into a playlist, a playlist named and opened, a search | All pass |
| Lint | All three modules, warnings as errors | Clean |
| Against a real server | 25 tests (17 after phase 1). New: two linked devices and a browser-style client on one account, where a device takes over at the same second, the second save loses and merges, the last choice wins, browser and app follow each other, and the event stream tells the other device, also on a new connection. A like set in the app is a star in Subsonic and the reverse. A playlist made, filled, rearranged, renamed and deleted from the app, each step read back as the web app reads it. Search, Home, stations and mixes | All pass |
| Shared sources | 20 tests of the generators and the translations | All pass |
| On a device | The 4 tests of phase 1; none added | **Still not run**, as after phase 1 |
| By hand | The checklist, with a new section for this phase | The maintainer's |

Whole-suite results at the end of the phase: backend 347 test files with 3,021 tests, all green; frontend unit tests 154 files with 1,184 tests, all green; frontend lint without errors; both type checks clean; the repository's guard scripts pass. The web end-to-end suites and the image build are left to CI on the pull request, as after phase 0. That last whole-suite run found one mistake of this phase: a new web test had been put in a folder that an existing guard test reads as a file, which failed the guard. The test was moved next to the others.

Faults found on the way, each held down by a test:

- **Shuffle and a changing queue.** Left to itself the player starts its random order over whenever the queue changes, and puts an added track anywhere in that order, also among the tracks already heard, where it would never play. The engine now keeps the order, places "play next" right after the playing track and everything else that is added last.
- **A change shown at once could be undone by an older answer.** Moving a track in a playlist right after opening its edit mode could be overwritten by the reload that was still on its way. A change now cancels the reload it outdates.
- **A name with two addresses and a certificate of the owner's own.** Found by the first run of the tests on GitHub's machines, where `localhost` has an IPv6 and an IPv4 address and the stand-in server answers on one of them. The app then called a server with a self-made certificate "unreachable" instead of showing the certificate: the address that did not answer was reported, and the certificate problem of the other one travelled along unseen. Any home server whose name has both kinds of address, with one of them not working, would have hit this. Both the judgement and the reading of the certificate now look at every address.
- **No events for an app through the web app's port.** Found by the first run of the real-server tests on GitHub, the first time they ran against the server image instead of the backend alone. The web app's own route in front of `POST /api/events/ticket` only passed a browser's sign-in on, so an app with its key was refused there, took that as "the key is gone" and stopped listening. Following another device would then only have worked when the app was opened, not while it was open. The route now passes the key on as well, with a test; it is part of v1.43.0.
- **The app's own screens could not command the player.** Found by the first run on an emulator, the only test in which a real controller talks to the real playback service. The service built its answer to a connecting controller on what the media library's older connection callback returns by default; in the library version in use that default is a marker without a single command. The screens were let in and then ignored: nothing would have played on a phone. The service now answers through the library's current callback and gives the app itself every command. A unit test holds the rights of the app, of a trusted outside controller and of an unknown app, so this no longer needs a device to be noticed.
- **Tracks without loudness.** Tracks that reach the queue from a station, from Flow or from another device come without their loudness value. They are levelled after asking the server once.

Four deviations from the plan as written:

1. **Edit mode instead of dragging.** Playlists and the queue are rearranged with "up", "down" and "remove" buttons in an edit mode. That works the same with a screen reader and on the narrow outer display, and it could be tested here without a device. Dragging can be added on top.
2. **The app asks for contract level 2.** Level 1 was never part of a server release, so supporting it would mean supporting a server nobody runs.
3. **The language is chosen in the app** and saved to the account, where phase 1 followed the phone only.
4. **App bundles are no longer split by language.** Android would otherwise leave out the languages the phone does not use, and the switch in the app could not show them. It changes nothing for the APK, the only format released.

Where this left the plan, and what is not proven yet:

1. **"At the same second" did not hold with the web app at the end of this phase; it was added afterwards.** The web app saved the queue and the track, never the second, and did not read the second another device saved, so between the computer and the phone a track started at its beginning. Between two devices with the app the second travelled along from the start; that is tested against a real server. The maintainer left the decision to the builder, and the gap was closed on 7 December 2026 in the web player alone, with no server change: the web app saves the place when it stops, every half minute while it plays and when its tab goes to the background, as a small save of its own (no queue) on top of the state it last saw; a page that opens, and a silent page whose account moved elsewhere, continue at the saved place; a page that plays keeps its own. The end of a track is never saved as a place. Checked by 13 unit tests against a stand-in server with the real route's rules, and by a scripted run in a real browser, with real audio, against a server from this source: save after half a minute and on pause, continue after a reload, follow another device in the same track and in another one. What is not tried: a real phone and a real computer together; that is in the hand checklist. It reached servers with v1.44.0, released on 8 December 2026 at the maintainer's request. A known limit: a page that plays less than half a minute and is then closed without a pause saves nothing, and the web app learns of another device's change at its next poll, up to half a minute later.
2. **The Android workflows had their first run on the pull request for v1.43.0**, and failed as first runs do: the unit tests on the certificate fault above and on one test that depended on timing, the real-server job because the step that frees disk space removes the Android SDK, the emulator job on its tests. Once it ran, the real-server job found the event fault above, and showed that the two modules' tests must not use the test account at the same time; the build now lets one module at a time talk to the server. The emulator job, once it printed where the player stood, found the fault of the screens that could not command the player. A screen test that waited for a request without letting the app's main thread move failed once, when the stand-in server's answer came late; it now waits the way the other tests do, with a late answer built in. All of these are repaired, and the emulator job is green: the playback service plays three tracks back to back on an emulated Android 15 and goes on after the screen is destroyed, and the Keystore tests pass there. That is an emulator, not the phone.
3. **Flow and similar tracks were not run against real analysis.** The server used for the real-server tests runs without the analysis service, so it reports no `vibe` and the app hides both, which is tested. What the app does with the answers is tested against the contract's examples and a stand-in server.
4. **The first evening on a phone: linking worked, playing did not.** On 7 December 2026 the maintainer installed the preview on the Honor Magic V5 with Android 17. Linking by QR code worked at once. Pressing "Play all" on an album did nothing. It could not be made to happen on an emulator, with Android 15 or with Android 17. With the build that holds the repairs listed under [After the first evening on a phone](#after-the-first-evening-on-a-phone) it plays on that phone, at home on Wi-Fi and away through the VPN. **Which of the repairs made the difference is not known.** The foldable's two displays, Bluetooth, and a week of daily use are still on the checklist.
5. **Dialogs with a text field in the whole-app tests** are driven frame by frame. The test framework's own idle check keeps such a dialog busy, so the usual waiting never ends. The cause was traced to the framework, not to the app.
6. **Smaller things.** Mood names are translated in the app; mix names arrive as the server made them. A liked track shows on another device after that list is refreshed, not by itself. An artist's page offers a station, still no "play all". The update check of decision 13 is not built: nothing is released yet that could be checked for.

#### After the first evening on a phone

"Play all" did nothing on the maintainer's phone, and the app had no way to say why. This is what the search produced. With these changes it plays on the phone; the cause itself was never seen.

What was ruled out, each on emulators with Android 15 and Android 17, with the real screens, the real playback service and real sound output:

- The account already had a queue from the web app, which the phone takes over paused; then an album is opened and "Play all" pressed. It plays, the old queue does not come back, and the account's saved queue becomes the album.
- The account is in Dutch, so the screens are built again right after linking; the app is away for a moment, so the playback service is stopped and started; the phone is folded open, so the screens are built once more; then "Play all" and a tap on a track. Both play.
- Android 17 itself, for an app built for it: the playback service plays three tracks in a row with the screen gone.

What was wrong or missing, found by reading. None of these is proven to be what happened on the phone:

- **A link between the screens and the player that failed was never made again.** The screens kept showing the last queue, and every press waited for a player that would not come until the app was restarted. Now the link is made again each time the app comes on screen and at each press, and a press that finds no player (play, or play/pause) is carried out as soon as the player answers.
- **A device that was linked while the playback service was already running** was not followed across devices until the service started again.
- **Android 17 and the home network.** An app built for Android 17 needs the person's permission to reach addresses on the local network; without it such a connection simply times out. The app now declares the permission, asks for it when the server's address is one at home, says so when it was refused, and offers it again in the settings. A server on the internet or behind a VPN needs nothing. **This was not tried on a real phone.**
- **Nobody could see what the player did.** Settings → About → Playback diagnosis shows where the phone and the player stand and what the player did lately: what was pressed, what was asked of the server and how it answered, what the system did with the sound. It is kept in memory only and sent nowhere; the person copies or shares it themselves. It names the phone and the app, never the server, the account, a key or a track; a test holds that. The version in the settings now also names the build.
- **The screens had never been pressed against a real playback service.** The whole-app tests on the JVM stop at "the button is there"; the device test drove the service directly. Two tests on the emulators now go from the screens to sound, and print the diagnosis when they fail. The first of them failed once for a reason of its own: an emulator without a device profile has a screen of 320 by 640 points, on which "Play all" lies under the bar of what is playing. The job now uses a phone's screen.
- **A screen test that ended before the app's work was done.** The test of adding a track to a playlist stopped when the server had the request, while the app still threw away its saved copy of the playlist; when the test's database closed first, the test failed. It now waits for that work.
- **A whole-app test that waited without letting the app move.** The test that names a new playlist waited for the request that follows the server's answer, in a way that never lets the app's main thread run; on a slower machine that request was never sent. It is the fault found once before in a test of a single screen, now repaired in the place every such wait goes through.
- **A test that counted the wrong thing.** "Nothing is loaded until someone presses play" was checked by counting every request to the server. Since phase 2 the player looks at the account's saved queue when it starts, which is a request; whether it arrived before or after the count was chance, and on GitHub's machine it once arrived after. The test now counts what it means, the requests for music, and gives the player time to make them.
- **A build that was told a plugin does not exist.** Three times in one afternoon the emulator job for Android 15 failed before any test: the plugin repositories answered that a Kotlin plugin of the build is not there, while the other jobs of the same run fetched it. The cause is not known. The job now builds before the emulator starts, prints the repositories' answers when it happens, and asks again; nothing but the fetch is repeated.

Should it happen again, the diagnosis text from the phone itself, taken right after a press that did nothing, is the place to start.

### Phase 3: desktop shell (M)

*Result: installers for Windows, macOS and Linux that open your server's Kima in its own window.*

- Server chooser with the same connection check and certificate rule as Android; remembered servers.
- A locked-down window: only the chosen server's origin may load; other links open in the system browser; no Node access for pages; a preload bridge that exposes nothing in this version.
- Tray icon with play, pause, next, previous and quit; close to tray; start at login; window state; media keys through the engine's Media Session; the `kimahub://` scheme; a clear page when the server is unreachable, with retry.
- Automatic updates where signing allows.

Tests: unit tests for the address and navigation rules; a Playwright test that launches the packaged shell against the disposable Kima, signs in and plays; an attempt to navigate off-origin that must fail.
By hand, on Windows (the macOS and Linux builds come from CI and stay previews until someone tests them): install, connect, sign in with two-factor, play with the window closed to the tray, use the keyboard's media keys, check the system's media overlay shows title and cover, try Sound Lab and crossfade, sleep and wake the computer, update to a newer build.

#### 7.4 What phase 3 delivered

Built on 8 December 2026 in `apps/desktop`, after the maintainer's go-ahead that followed the Android pre-release and server v1.44.0. Nothing was released; the server was not touched.

| Part | Delivered |
| --- | --- |
| Server chooser | Type an address, with or without scheme. The rules are the Android app's, ported: `https` first, then `http`; `http` is never tried behind an `https` certificate that was refused; a redirect is followed and the server is kept under the address it ended on; a Kima from before the contract is told apart by its health answer ("needs Kima Hub 1.43 or newer"). `http` is asked about once, with the home-network and internet wording. Remembered servers, each removable; removing one also removes what its pages kept (the sign-in) |
| Certificates | What the system trusts, plus exactly one certificate per server that the person accepted after seeing its SHA-256 fingerprint, names and end date. A changed certificate is asked about again, with the "not the one you accepted earlier" wording. The pin has the same form as on Android |
| The window | Only the chosen server's origin (and, behind a reverse proxy, its path) loads. Three layers hold that: the navigation and redirect events, the refusal of every new window, and a request filter that cancels any document from elsewhere, also in a frame. Links to other web addresses and `mailto:` go to the system's browser; everything else goes nowhere. Pages run sandboxed, with context isolation, without Node; they are allowed full screen and clipboard writes and refused every other permission without a question |
| Tray and system | Tray menu: show, play / pause, next, previous, other server, the three switches, the version, quit. Closing the window keeps playing (a notice says so once); a second start brings the window forward; start at login (hidden, into the tray); window size and place remembered and only reused while still on a screen; the browser's shortcuts for reload, zoom, full screen, back and forward; `kimahub://open` brings the window forward and no other link means anything |
| Unreachable server | A page in the chooser's look with the address, "Try again" and "Other server". It looks again by itself once, and then waits for the person |
| Updates | On Windows (installer) and for the Linux AppImage: the shell reads this repository's releases, takes the newest `desktop-v…` (a final version only moves to final versions), downloads it, checks it against the release's metadata and installs it at the next quit, or at once from the tray. A switch turns it off |
| Languages and look | English, Dutch, German, French and Spanish, following the system's language. 27 texts are the Android app's, 8 the web app's, 12 are new. Colours, radii, motion and the typeface come from the shared design tokens and the web app's font file at build time |

**Tests.** 33 unit tests of the rules (addresses, who answered, where a link may lead, permissions, the settings file, window placement, update choice, shortcuts). Six Playwright tests that start the real application with an empty profile: the chooser's messages and the `http` question; sign in, play, the tray's transport, and a second start that is signed in at once; a page that gets nothing from the shell and can reach no other origin by link, new window, frame or a load forced from outside the page; a home-made certificate shown, refused, accepted, remembered and asked about again after it changed; an unreachable server in Dutch; and one with a stand-in server that also runs against the packaged build. Locally all pass on Linux, from the sources and as packaged AppImage contents, against a server running this branch.

Where the work left the plan:

1. **The preload leaves one function behind, and it is not a bridge.** The plan said the bridge exposes nothing in this version. The tray's buttons need the page's play, pause, next and previous. Rather than a message channel between page and shell, the preload remembers the media handlers the page registers for itself (the ones the media keys already use) and leaves one function that calls them. It gives a page nothing it could not already do, and the shell calls it; the page has no way to call the shell.
2. **A judgement the engine remembers.** The engine caches each certificate judgement for the life of the profile's session. A certificate refused first and accepted by the person a moment later would have stayed refused until the next start. Each search for a server therefore runs in a fresh, memoryless session, and the window additionally answers the engine's certificate-error question for the one accepted certificate. The test with the changed certificate is what found this.
3. **Updates do not use the updater's own GitHub support.** That expects a repository whose releases are all the application's, tagged `v…`. Here most releases are the server's. The shell picks its own release from the list and points the updater at that release's files. The update path cannot be tried before two desktop releases exist; it is on the hand checklist.
4. **No `.deb`.** The AppImage is the one Linux file: it updates itself and needs no maintainer contact address in the package. A `.deb` can follow when someone asks for it.
5. **A server behind a separate sign-in portal is not recognised**, in the shell as in the Android app: the portal answers the question meant for Kima. Recorded as a known limit in the READMEs; solving it needs a design of its own.
6. **The integration test is a workflow of its own** (as for Android), so the checks on three systems stay fast and the image is built once.
7. **The dependency bot is not set up.** The plan lets a bot propose each Electron release. The repository has no such bot today, and adding one changes how the whole repository receives pull requests, so it is left as a question in [section 9](#9-decisions-and-remaining-questions).

8. **The web app's service worker is not installed in the shell.** Its one job is a page that says "offline" when the server does not answer. In the shell that page hid what has to show instead: the shell's own page with "Try again", and the question about a certificate that changed. The first run of the integration workflow found this; on a developer's machine the tests were over before the worker had installed. The shell refuses the worker's script and removes one left behind.

Not yet seen on a real computer: everything on [the hand checklist](desktop-hand-checklist.md), on Windows. The macOS and Windows builds have not been made at all before their first CI run.

### Phase 4: Android — offline (L)

*Result: music for a flight or a tunnel.*

- Download tracks, albums and playlists at a chosen quality; a queue of downloads that continues with the app closed; Wi-Fi-only and storage limits per device; a downloads screen with sizes; removing downloads.
- Offline mode: with no connection the app shows what is downloaded and plays it. Likes, plays and playlist edits made offline are kept in an outbox and sent later, each exactly once.
- Downloaded playlists follow their server version when online (S13).
- Offline state lives on the device. The server's `/api/offline` bookkeeping is not used, because it cannot tell two devices apart.
- Server changes S13, S14 (key scope, with its own review) and S18 (the offline permission). Whether to add S15 (Opus) is decided here.

Tests: download interrupted and resumed; storage full; a track deleted on the server; outbox replay with duplicates and conflicts; permission removed while downloads exist.
By hand: download a playlist, enable aeroplane mode for a day, like and skip things, reconnect and check the web app shows the plays and likes. Fill the storage limit. Remove the offline permission from the test user, and unlink a device; both must remove the downloads.

#### The server side of phase 4, as built

Built first, as in phase 2, so that a server release can carry it before the app that needs it. API level 3.

- **S18, the permission to keep music offline.** `User.canKeepOffline`, on for every account. `GET /api/client/bootstrap` gives it as `permissions.keepOffline` (always true for an administrator), `GET /api/auth/me` and the user list as `canKeepOffline`, and `PATCH /api/auth/users/:id/permissions` sets it. User Management in the web app has a third switch. [user-permissions.md](../user-permissions.md) says plainly that the server cannot enforce it.
- **S13, the library revision.** `GET /api/library/revision` answers `{ "revision": "<16 characters>" }`. The token is made of two things: a counter, raised by a scan that added, re-read or lost files and by an administrator's edit or reset of a name or a picture; and the number of artists, albums and tracks, so that anything else that adds or removes one changes the token without having to say so. An equal token means the cached lists still hold. A different one says that something changed, not what. Playlists are not part of it: they are small, and the app reads a downloaded playlist again whenever it is online.
- **S14, app keys without administrator rights.** `ApiKey.scope` is `full` or `app`. A key gets `app` when a device links itself with a code, when the request that asks for a key says it comes from an installed app (`X-Kima-Client`) or asks for `"scope": "app"`, and when the request is itself signed in with an `app` key, so that an app cannot make itself a stronger key. A key made by hand in Settings is `full`, and so is every key that existed before, except those the Android app had already obtained (the ones recorded as `android`). An `app` key of an administrator is refused wherever an administrator is required, with `403` and the code `APP_KEY_NOT_ADMIN`, on `/api` and for a Subsonic client alike; everything the account may do for itself still works, and `bootstrap` reports `permissions.admin: false` for it.
  How it is built, because this is the part that needed care: the account's role is never changed or hidden. One function, `isAdminRequest`, decides whether a request may do what only an administrator may, and `requireAdmin` and the four places that decided it themselves now ask it. Checks that protect an administrator rather than allow one (the last administrator cannot delete their account) still see the real role. A test reads the server's source and fails when a new comparison of the role appears outside the list of files that were checked.
  What it does not cover: during the password fallback the app briefly holds the ordinary sign-in token of the web app, which has the account's full rights for 24 hours. The app uses it once, to ask for its key, and does not keep it.
- **S21, a play reported later (new, found while planning the outbox).** `POST /api/plays` accepts an optional `playedAt`. A play heard without a connection is recorded at the time it was heard, up to a year back; a time in the future is taken for a wrong clock and becomes now. The server already treated a second report of the same listen as a duplicate, within the track's own length around the reported time, so an app that sends a report again after a lost answer does not count the play twice. That is what makes "each exactly once" true for plays; likes and playlist changes were already safe to repeat.
- **S15, an Opus tier: not in phase 4.** Downloads use the existing quality tiers. Opus needs a second transcode cache and an answer for players that cannot seek in it, and nothing in offline listening depends on it. It stays on the list for later.

#### 7.5 What phase 4 delivered

Built on 8 December 2026: the server side first (above), then the app in `apps/android`. Released a day later as `android-v0.3.0-beta.1` and server v1.45.0.

| Part | Delivered |
| --- | --- |
| Downloading | An album, a playlist or a single track is kept with one tap, at the quality chosen under Settings → Offline. Tracks are fetched one at a time, oldest first, by background work the system runs with the app closed and again after a restart of the device. A download can stop at any byte; it goes on from there with a `Range` request, and only when the server's answer starts at that byte and names the same version of the file. Wi-Fi only (on by default) and a limit of 1 to 50 GB or none (10 GB by default) are per device. A notification shows "Downloading N of M", never a title |
| What is kept | Files and covers live in the app's own storage, which no other app can read and which goes when the app is removed. A track that two playlists need is on the device once, and leaves when the last of them does. Offline state lives on the device only; the server's `/api/offline` is not used |
| Playing | A downloaded track is played from the device whatever streaming quality is set, with no request to the server. Without a connection, a queue with other tracks in it goes on with the next downloaded one; when none follows, the player stops where it is and the queue stays |
| Without a connection | A bar says so, with a way to the downloads. Saved albums and playlists open from the device; what is not downloaded is shown dimmed and says why when tapped. Play all, shuffle, play next and add to queue take the downloaded tracks only. What needs the server (stations, Flow, renaming, reordering, deleting) says that it does |
| The outbox | Likes, plays, and tracks added to or removed from a playlist are kept and sent when the server answers again, in the order they were made. A like and an unlike of the same track cancel out, as do an add and a remove. A play is sent with the time it ended (S21), so the history is right and a repeat is not counted twice. An answer of any kind settles an entry; only a server that could not be reached leaves it waiting |
| Following the server | When online, saved playlists are read again and saved albums are compared when the library revision changed (S13). New tracks are fetched, tracks that left are removed, a track deleted on the server is marked as gone. A playlist that was deleted or is no longer shared is no longer kept |
| The permission | Without `keepOffline` the download controls are not shown and Settings says one line about it. When the permission is taken away, the app removes its downloads the next time it hears from the server and says so once. Unlinking or signing out removes them at once |
| Downloads page | What is kept, with covers, "N of M", sizes, the space used against the limit, why something waits (Wi-Fi, room, the server), what failed with "Try again", and removal with a question first |

**Tests.** 476 unit tests in the Android project (core 272, player 88, app 116), none failing; 30 of them run against a real Kima server. For this phase: a download cut off at every stage and resumed, a file that changed between two attempts, the limit and a full device, a track deleted on the server, the outbox replayed with duplicates and with answers lost on the way, the permission removed while downloads exist, playing with the server shut, the workers under the system's test harness, and pictures of every new screen on a phone and unfolded, in English and Dutch. Against the real server: a downloaded album compared byte for byte with the server's file, a cut-off download that the real server continues from the right byte, a play of twenty hours ago that arrives once at that time, and an administrator's linked device that is refused the administration. On the server: 350 suites with 3,061 tests, and the web app's 1,203.

Where the work left the plan:

1. **Playlist edits made offline are adding and removing tracks.** Renaming, reordering, creating and deleting a playlist need the server. Reordering by rank cannot be replayed safely after someone else changed the list, and the other three are rare enough to wait for a connection.
2. **A fourth server change, S21**, was not in the plan: without it a play heard on a flight would be recorded at landing time.
3. **S15 (Opus) was left out**, as proposed above.
4. **"Offline" is decided by what the server does, not only by the system.** A home server on a network the system rates as having no internet is common. The app takes itself to be offline when the system has no network, or when two requests in a row to the linked server got no answer; one answer ends it.
5. **A saved playlist shown from the device alone is read-only** when the app has no cached copy of it, because who owns it is not kept with the download.
6. **The minimum server stays API level 2.** On a server from before this phase the app works as before; a play made offline is then recorded at the time it is sent.

Not yet seen on a real phone: all of [the offline section of the hand checklist](android-hand-checklist.md#offline-phase-4). In particular the system's own behaviour cannot be tested here: the foreground notification and its permission question, the background work after a restart or with the battery saver on, a hotspot that counts as metered, and Android 15's limit of about six hours a day for this kind of foreground work (a very large first download goes on as ordinary background work after that).

### Phase 5: Android — podcasts, audiobooks, more of Kima (M)

*Result: the rest of the listening features.*

- Podcasts: subscriptions, episodes, playback with speed and skip buttons, progress synced, episode downloads.
- Audiobooks: library, chapters, progress synced with the server (and through it with Audiobookshelf), sleep timer at chapter end.
- Notifications as a list in the app, refreshed over the event stream while the app is open and by a periodic background check otherwise. No push service.
- Vibe: text search and similar-track journeys as lists. The 3D map stays on the web.
- Discover Weekly and Release Radar, read-only unless the user may request albums.

Tests: progress round trips, including against a test Audiobookshelf where practical; a long episode with seeking; background check timing.
By hand: listen to half an episode on the phone and finish on the web; the same for a book.

#### The server side of phase 5, as built

Built first, as in phases 2 and 4, so that a server release can carry it before the app that needs it. API level 4. Nothing here is a new feature of the server: the routes existed for the web app, and this phase puts the answers an app will read under the contract, each with a schema, a test against the real route and an example in `apps/shared/contract/fixtures`.

- **Contract level 4.** Thirty-seven answers entered the contract:
  - *Podcasts:* the followed shows with their newest episodes, one show with a page of episodes, further pages by offset, following by feed address, unfollowing, reading a feed again, popular shows from outside catalogues and the preview of one (so that an app has something to offer), an episode's audio whole and by `Range`, saving and clearing the place in an episode, and the pictures of a show and of an episode.
  - *Audiobooks:* the answer of a server without Audiobookshelf, the list, one book with its audio files and chapters, the books of a series, a file's audio whole and by `Range`, saving and clearing the place in a book, and the picture. "Continue listening" and the audiobook search stay outside: they pass on raw rows.
  - *Notifications:* the list, the unread count, reading one or all, dismissing one or all. The description of the event stream now names the events an app may rely on: `notification`, `notification:read` and `notification:cleared`, next to `playback-state:updated`.
  - *By sound:* the text search (`vibe/search`) with its answer when the analyser does not respond (504), and a journey between two tracks (`vibe/path`) with its refusal when one of them has not been analysed (400). A journey's tracks are flat (`albumTitle`, `artistName`, …), unlike the nested tracks of search and similar tracks, and its `length` is held to 5 to 50.
  - *Discover Weekly and Release Radar:* the current Discover Weekly with all three kinds of entry (a track that arrived, an album still on its way, an album that could not be had), the radar, and asking for a release with its refusal for an account that may not request albums.

  What the schemas say that an app would otherwise get wrong: every time is in seconds; a podcast's `coverUrl` in the list is either a path below `/api` that needs the key or a full outside address, and in the detail always the outside address; in Discover Weekly `albumId` is a MusicBrainz id and the `id` of an entry that is not available is not a track id; an audiobook of several files is played one file per request, with `tracks[].startOffset` to find the file for a place in the book; the picture of an audiobook is the one route that answers without a sign-in.
- **S22, the place in a podcast episode is checked before it is saved.** The route took whatever was sent and let the database refuse it, so a place sent as text, or an episode that does not exist, gave a 500. Now `currentTime` must be a finite number of zero or more, `duration` the same when it is sent, and `isFinished` a boolean when it is sent; anything else is a 400 with the details. The episode must belong to the podcast in the address and the account must follow that podcast, otherwise the answer is 404 "Episode not found", the same as the stream gives. The web player sends two finite numbers and a boolean, so its requests pass unchanged. One thing does change for it: a save that arrives after the account unfollowed the show used to write a row and now gets the 404.
- **S23, three capabilities.** `GET /api/client/bootstrap` gains `notifications` and `discover`, both always true on this level, and `releaseRadar`, which is true only while a Lidarr is switched on with an address and a key. Without Lidarr the radar still answers, with empty lists; the flag saves the app from showing an empty page.
- **S24, a name for the version of a cached episode.** An episode whose audio the server holds was streamed without an `ETag` or `Last-Modified`, so an app could not tell whether a download it wants to continue is still of the same file. Both headers are now sent, built as the track stream builds them, on the whole file and on a range. The status codes are as before: this route does not answer 304.

What the server does not give an app, and the app has to live with:

- **The audiobook list is not paged.** Every book arrives in one answer.
- **One Audiobookshelf account for everybody.** Kima reaches Audiobookshelf with one key. The place in a book is kept per Kima account in Kima, but all accounts write it into the same Audiobookshelf account, where the last writer wins.
- **No push.** A notification reaches an app over the event stream while the app has it open, and otherwise when the app asks.
- **An episode the server does not hold yet is passed through from its publisher**, which may ignore `Range`. Seeking and resuming are dependable only once the server has its own copy, which an `ETag` on the answer shows.
- **A cover address in two forms** for podcasts, as above, and a redirect to the publisher when the server holds no copy of a picture.

Seen while doing this and left as it is, for a separate decision: `POST /api/discover/like`, `DELETE /api/discover/unlike`, `DELETE /api/discover/clear` and `GET` and `PATCH /api/discover/config` ask only for a sign-in, not for the permission to request albums; "continue listening" for audiobooks gives a cover value in another form than the list; the audiobook routes answer 200 with `success: false` when Audiobookshelf is off, where a status would say it better.

#### 7.6 What phase 5 delivered

Built on 9 December 2026: the server side first (above), then the core and the player, then the screens, in `apps/android`. Released the same day as `android-v0.4.0-beta.1` and server v1.46.0. Everything new is shown only when the linked server says it has it (API level 4 and the capability); on an older server the app looks and works as in phase 4.

| Part | Delivered |
| --- | --- |
| Podcasts | Under Library: the shows the account follows, and the episodes kept on the device. Find: the popular shows, a preview before following, and following by feed address, with a calm message when the server cannot read or does not allow the feed. A show's page lists episodes 50 at a time, newest or oldest first, with how far each was heard; the big button resumes the episode heard last. Per episode: play, mark as not listened, and download or remove when the account may keep music offline. Checking for new episodes, and unfollowing after a question, which also removes the show's kept episodes |
| Audiobooks | Under Library: "Continue Listening", single books, then series in order. A book's page has the description, the narrator, how much is left, Play / Resume / Listen again, resetting the progress after a question, and the chapters, each of which plays from its start. A server without Audiobookshelf gets a calm page that says so. Books are not downloaded: their stream carries no version, so a cut-off download could not be continued safely |
| Playing spoken audio | An episode or a book replaces what plays and is a second kind of queue entry. 10 s back and 30 s forward instead of previous and next, also from the notification and a headset. A speed from 0.5× to 3×, kept apart for podcasts and books and never applied to music. For a book: the current chapter, previous and next chapter, the position over the whole book, and "When this chapter ends" in the sleep timer. Shuffle, repeat, the queue, likes and lyrics are not offered. No play is reported, nothing is levelled, and the shared queue is left alone while spoken audio plays |
| The place | Saved on the server on pause, on a seek, at the end and every 15 s while playing; a place within a second of the last one is not sent again, and "finished" means the end was reached, as on the web. When the server cannot be reached the place waits in the outbox (database version 2, with a migration test) and the newest of the server's and the device's own wins |
| Notifications | A bell with the unread count on Home and Library. The list: open one (it is marked read and leads to the album, playlist or artist), mark read, dismiss, mark all read, clear all after a question. While the app is open the list follows the server's events. Settings → "Check in the background", off by default: about every 30 minutes, only with a network, the app asks for what is new and posts one system notification in its own channel; the first check is silent. On Android 13 and later the switch asks for the permission and stays off when it is refused. Unlinking or signing out stops the check |
| By sound | Search gains a choice between names and sound when the server has the analysis; a description such as "slow piano at night" finds tracks that sound like it. "Song Path from here" in a track's menu: pick the end by searching, see the path, play it in order |
| Discover Weekly | Read-only: play all, shuffle, play one track. A week that is not yet renewed gets a note; albums still on their way are counted, not listed. Liking and generating stay on the web |
| Release Radar | Upcoming and recent releases. The request button is shown only to an account that may request albums, for a release that can be requested and is not in the library yet, while online; a refusal gets a calm message |
| Downloads page | Kept episodes, with the show's picture; one plays from where the account stopped; removing says the episode stays on the server |

**Tests.** 645 unit tests in the Android project (core 347, player 120, app 178), none failing, run three times in a row; 36 of them run against a real Kima server and passed against a server at API level 4. For this phase: every new contract answer read from its fixture, progress kept and replayed through the outbox, the database migration from version 1, the newest place winning, book arithmetic over several files and chapters, the sleep timer at the end of a chapter, the speeds, an episode downloaded and resumed, notifications with their events, the background check and its worker, and screen tests for every new screen (loading, content, empty, error, offline, capability off). A test also checks that an account on a level 3 server shows nothing new. On the server: 351 suites with 3,126 tests.

Where the work left the plan:

1. **Discover Weekly and Release Radar share one repository in the app**, `Discovery`; they come from the same part of the server.
2. **No audiobook downloads**, as above. An episode the server has not stored yet is passed through from its publisher without a version either; a cut-off download of it starts again from the beginning.
3. **The music queue is not brought back after a book or an episode.** Starting spoken audio also switches shuffle and repeat off. Music played afterwards is shared across devices again as before.
4. **The background check is a poll, not a push**, as decided: no push service is involved.
5. **The Discover routes that only ask for a sign-in** (`like`, `unlike`, `clear`, `config`) were looked at and left: they change only the account's own Discover list and fetch nothing. The app does not use them.

Not covered here: playing a real episode or book against the server (no podcast is seeded, as following one needs the internet, and no Audiobookshelf is set up), and everything in [the phase 5 section of the hand checklist](android-hand-checklist.md#podcasts-audiobooks-and-the-rest-phase-5): the lock screen and headset buttons, the pitch at other speeds, a book of several files played straight through, a real refusal of the notification permission, the background check firing with the app closed, and finishing on the web what was started on the phone.

### Phase 6: Android — the car, the speaker, the home screen (M)

*Result: Kima wherever the phone already reaches.*

- Android Auto: a browse tree (home, recent, playlists, albums, artists, downloads), voice search, artwork. Because the app is not on the Play Store, the user guide explains the "Unknown sources" setting in Android Auto.
- Casting through the server's cast routes: pick a speaker, hand the queue over, control it, take it back.
- Home-screen widget, quick-settings tile, app shortcuts.

Tests: the browse tree in the desktop head unit emulator; cast control against a mocked cast service and one real speaker.
By hand: a real drive, including a tunnel with downloads; start a cast from the phone and stop it from the web.

#### The server side of phase 6, as built

Built first, as in the phases before, so that a server release can carry it before the app that needs it. API level 5. Casting itself is not new: since v1.41.0 the server plays a queue on Google Cast speakers and TVs for the web app, and this phase puts the answers a remote control reads under the contract, each with a schema, a test against the real route and an example in `apps/shared/contract/fixtures`. In the tests the speaker is a stand-in on the test machine and the search for speakers is replaced; no real device is asked anything.

How it works, because an app is built around it: **the server is the player, the phone is a remote.** The server holds the connection to the speaker and hands it the queue; the speaker fetches the audio from the server itself. Nothing passes through the phone, so the music goes on when the phone sleeps or leaves. There is **one cast session per account**, kept under the account and not under the device that started it: what the phone starts, the web app shows and can stop, and the other way round.

- **Contract level 5.** Fourteen answers entered the contract:
  - *The speakers:* `GET /api/cast/devices` with speakers in it (`cast.devices`) and with none (`cast.devices.none`). An entry has `id`, `name`, `source` ("added" by an administrator, or "found") and `model`.
  - *Starting:* `POST /api/cast/play` (`cast.play`) with its four refusals: a body the route does not take (`cast.play.invalid`, 400), a speaker the server does not know any more (`cast.play.device-gone`, 404), no track that can be played (`cast.play.nothing-castable`, 502) and a speaker that does not answer (`cast.play.unreachable`, 502).
  - *Following:* `GET /api/cast/status` while something plays (`cast.status`), with nothing cast (`cast.status.idle`), and after the speaker ended the session itself (`cast.status.ended`).
  - *Controlling:* `POST /api/cast/control` (`cast.control`), a wrong command (`cast.control.invalid`, 400), and a command while nothing is cast (`cast.control.not-casting`, 409, with the status inside).
  - *Stopping:* `POST /api/cast/stop` (`cast.stop`).
  - *Since contract level 6, the queue under the playing song:* `POST /api/cast/queue` (`cast.queue`) takes `{ trackIds?, repeat? }` and changes what follows the playing song, how the queue repeats ("off", "all", "one"), or both, without a break in that song; without a session it answers 409 with the status inside (`cast.queue.not-casting`). `POST /api/cast/play` takes `repeat` too, and every status carries `repeat`. An app on a level 5 server has neither: it sends its queue in the order it wants played and does not offer repeat while casting. The Android app uses it since `0.7.4-beta.1`: shuffle, repeat and a change to its queue go to the speaker while it plays, and its shuffle and repeat buttons stay on the player while casting.

  What the schemas say that an app would otherwise get wrong:
  - **Every time is in seconds**, also `position` in the request. The saved queue (`playback-state`) counts in milliseconds.
  - **`index` is not the index in the list that was sent.** Tracks that are unknown or whose file is gone are left out when the cast starts, and `index` and `queueLength` count what is left. The track is found by `track.id`.
  - **`mediaBase` is the address the speaker fetches the audio from**: the address the app reaches the server at, `http` or `https`, with a path in front of `/api` if there is one, and without a query or a sign-in. The speaker must be able to reach that address by itself, with its own name lookup, and it accepts only a certificate from a public authority. Where that cannot work the administrator sets `CAST_MEDIA_URL`, which then replaces whatever a client sends.
  - **A cast takes 1,000 tracks at most**, far fewer than the account's queue may hold (`limits.maxQueueLength`). An app sends the part of its queue from the current track on, in the order it would play (the shuffled order while shuffle is on). More than 1,000 is a 400.
  - **A device `id` is not for keeping.** One that was found by trying the network is good for six hours after a list that showed it. An app reads the list when the person opens the speaker menu, and after `CAST_DEVICE_NOT_FOUND`.
  - **The list is slow.** The server looks on the network while it answers: a few seconds as a rule, and some twenty seconds when it has to try the usual home networks one after another. `?refresh=1` looks again instead of using what was found in the last half minute. An app on the home network sends its own Wi-Fi address as `?near=<IPv4>`; the server then looks at that network, which is how speakers are found when the server sits behind a proxy or in a container. Starting a cast can take up to half a minute as well (reaching the speaker, starting its player, loading the queue), a command up to ten seconds. The app's time limits for these requests have to allow that.
  - **`state`** is "CONNECTING", "BUFFERING", "PLAYING", "PAUSED", "IDLE" or "ENDED". "IDLE" with `active` true means the queue ran out or a song failed: the session is still there and wants to be stopped or given a new queue. "ENDED" goes with `active` false.
  - **`volume`** runs from 0 to 1 and is null until the speaker has said it. `muted` can be read, not set.
  - **`coverUrl`** in the status is a cover reference as an album carries it, for `GET /api/library/cover-art?url=…`, not an address.
- **No events; the status is asked for.** Nothing about casting is sent on the event stream. A remote asks `GET /api/cast/status` every two seconds while `active` is true, as the web app does, and moves the playhead by its own clock in between while `state` is "PLAYING". With nothing cast it does not poll: it asks once when it comes to the foreground and when the speaker menu opens, because another device of the account may have started something. Every play, control and stop answers with the status after it, so no extra request is needed after a button.
- **The commands.** `{"action": "play" | "pause" | "next" | "previous"}`, `{"action": "seek", "value": <seconds>}` and `{"action": "volume", "value": <0 to 1>}`. `previous` goes to the start of the track when more than three seconds of it have played. There is no command to jump to a track, to change the queue, to shuffle or to repeat: another queue, or another place in it, is a new `POST /api/cast/play` to the same speaker, which replaces the session with a short silence. That is also what the web app does when a song is picked while casting.
- **S25, a code on every refusal.** The cast routes answered a refusal with an English sentence only, and three different reasons were a 502. Each refusal now also has a `code`: `CAST_INVALID_REQUEST` and `CAST_INVALID_MEDIA_ADDRESS` (400), `CAST_DEVICE_NOT_FOUND` (404), `CAST_NOTHING_CASTABLE`, `CAST_SPEAKER_REFUSED` and `CAST_UNREACHABLE` (502), `CAST_NOT_ACTIVE` and `CAST_COMMAND_FAILED` (409). `CAST_SPEAKER_REFUSED` is the one that most often means the speaker cannot fetch from the media address. A 502 without a code is not from Kima but from a proxy in front of it. Statuses and sentences are unchanged, and the web app reads only `error`, so nothing changes for it.
- **S26, a seek without a place is a wrong request.** `seek` without a `value`, or with one below zero, and `volume` without a `value` were answered 409 with the session's status, as if the speaker had failed. They are now a 400 before the speaker hears of them. The web player sends a number with both, always, so its requests are answered as before; a level outside 0 to 1 is still brought back into it.
- **The capability `cast`** has been in `GET /api/client/bootstrap` since level 1 and is always true. The rule, from the code: casting has no switch on the server and no permission on an account, so there is no server on which it is off. Whether a speaker is in reach is not a capability but the answer of the device list. An app offers casting when the server is at level 5 or above and the flag is true; on an older server the routes exist but are not under the contract.
- **Permissions.** Every signed-in account may list the speakers, cast to any of them, and control and stop its own session; an app's key is enough. An account never sees or touches another account's session. Adding a speaker by its address and removing one are for an administrator, and an app's key is refused there like everywhere else an administrator is asked for (S14).
- **Taking playback back to the phone.** The answer to `stop` is the empty status and does not say where the speaker was. So: send `pause`, whose answer holds the track and the exact place (when it is refused with a 409, the status inside that answer); then `stop`; then play that track from that place on the phone. The app keeps its own queue all the while and follows the speaker through `track.id`, so that the saved queue (`playback-state`) stays right for the account's other devices: the server neither reads nor writes it for a cast.
- **When the session ends without the app.** When somebody stops the player on the speaker, or another person casts to it, the status reads `active` false with a sentence in `error`, which stays until the account's next play or stop; an app shows it once and sends `stop` to clear it. When the connection to the speaker is lost (it was switched off, or said nothing for fifteen seconds) the status reads `active` false with no sentence at all. Either way a remote that sees `active` turn false without having stopped the cast itself tells the listener that casting ended, and stops polling.

What the server does not give an app, and the app has to live with:

- **Music only.** Tracks of the library can be cast. Podcasts and audiobooks cannot.
- **No play is recorded for what a speaker plays.** The server counts a play when a client reports one (`POST /api/plays`); the speaker reports nothing. An app that wants the history to be right reports the tracks it sees finish in the status.
- **No queue editing on the speaker**, as above, and no shuffle or repeat: the speaker plays the list once, in the order given.
- **One session per account and one per speaker.** A second cast by the same account replaces the first, wherever it played. A cast to a speaker somebody else is using ends theirs, and they are told "Another person started casting to this speaker".
- **Sentences in English.** `error` in a refusal and in the status is written for a person, in English. The refusals have codes (S25); the sentence in the status has none.
- **The session lives in the server's memory.** After a restart of the server the status is empty, while the speaker plays on what it had been given (at most 25 tracks) with no remote. Stopping it then takes a new cast to that speaker, or the speaker's own controls.

Seen while doing this and left as it is, for a separate decision: the device list also gives every signed-in account each speaker's address and port, which the contract does not name and an app does not need; any account can make the server look for speakers on up to three private networks per request (`near`, `refresh=1`), as [the security notes](../image-security.md) describe; there is no permission for casting, so any account can take over a speaker; "none of these songs can be cast" is a 502 although no speaker was asked (the code says which it is); a failed start leaves the speaker's player open without anything in it; the note "the speaker could not play this song" is never cleared while a session lasts; after the last track the session stays, idle, until the speaker closes its player or somebody stops it; `stop` does not say where playback was; and cast changes are not sent on the event stream, which would spare the polling.

#### 7.7 What phase 6 delivered

Built on 9 December 2026: the server side first (above), then the car, the home screen and the speaker, in `apps/android`, as app version `0.5.0-beta.1`. No dependency was added. The car, the widget, the tile and the shortcuts work with any server the app can link to; the speaker is offered only when the linked server says it has it (API level 5 and the capability `cast`).

| Part | Delivered |
| --- | --- |
| Android Auto | The library as a tree through the playback service that was already there: Home, Recent, Playlists, Albums, Artists and Downloads, with a "Library" folder that groups places for a car that shows four tabs. Search by voice goes through the media session. Without a connection the tree has the same places, each with only what is on the phone. A phone that is not linked shows one calm entry that says to link it. A list holds 500 entries at most |
| Covers in a car | A car draws the tree in another app and cannot fetch a picture from the server, which would need the device's key. An entry names its cover by an address of the app's own; the app fetches the picture itself and hands over the bytes. The name is a keyed digest made with a secret of this installation, so it says nothing about the server and cannot be made up; only names the tree handed out are served. About 400 small copies are kept in the cache folder and go when the device is unlinked |
| Who may browse | The app itself, the system, callers the system vouches for with media, apps signed like the platform, and Android Auto, the Google app, Wear OS and the car assistant, each told by the certificate it is signed with and not by its name. Anyone else gets an empty tree and no cover |
| Widget | Cover, title and artist with previous, play or pause, and next, and a calm "nothing playing". It empties when the device is unlinked. Built with plain RemoteViews, without a new library |
| Tile and shortcuts | A quick-settings tile that plays and pauses. A long press on the icon: Resume, Search, Downloads; they are taken away on a phone that is not linked |
| Playing on a speaker | A button in the full player, for music only. A sheet lists the speakers, with calm states for searching, none found and a list that could not be had, and "search again". The queue is handed over from the current track on, 1,000 tracks at most, in the order it would play. Then "Playing on …" with play and pause, next, previous, seeking and volume, "Play on this device" (the phone goes on at the speaker's place) and "Stop casting". The phone's own player is silent and follows the speaker track by track. Every refusal of the server has its own sentence in five languages |
| When things go wrong | Phone without a connection: "the server cannot be reached, the speaker may still be playing", and the app asks less and less often. Server restarted: the cast is seen as ended, said once, the phone stays paused at the last place it knew. Stopped from the web app or on the speaker: said once, and the server's message is cleared. An episode or a book: no button, and starting one stops the cast |
| Plays | The server records nothing for what a speaker plays, so the app reports the tracks it sees finish, through the outbox when the server is out of reach |

**Tests.** 791 unit tests in the Android project (core 368, player 175, app 248), none failing, run three times in a row; 36 of them run against a real Kima server and passed against a server at API level 5. For this phase: every `cast.*` answer read from its fixture, the remote against a stand-in for the server's cast routes (hand-over, following, each refusal, taking back, the four situations above, a question asked while a cast starts not undoing the answer that it started), the browse tree online, offline and unlinked, search, who may browse, the cover provider (a name that was not handed out, a caller that may not browse, the size limit, clearing), the widget, the tile and the shortcuts under Robolectric, and screen tests for the speaker sheet and the player while casting. On the server: 351 suites with 3,147 tests.

Where the work left the plan:

1. **No desktop head unit run.** The plan asked for the tree in the head unit emulator; that needs a phone and is on the hand checklist. The tree is tested through the Media3 session instead.
2. **The cover provider can be reached from outside the app**, because a car's screen is another app. It checks the caller as above on every open, serves only reading, and lists nothing.
3. **The app is a remote only while it is on screen.** Following the speaker stops when the app goes to the background, so tracks that finish then are not reported as played, and a web tab open at the same time may count one twice.
4. **Nothing is changed on the speaker after the hand-over**: queue edits, shuffle, repeat and the sleep timer stay on the phone; shuffle and repeat are hidden while casting. The phone's volume keys do not reach the speaker.
5. **A cast somebody else started for the account** (the web app, another phone) is taken up as its remote only while this phone is silent; a phone that plays for itself is left alone.
6. **No like button or own layout in the car.**

Found and repaired on the way: a tap on a notification while the app was closed could crash it, because the first page was not there yet; and four tests that failed now and then on timing, one of which now accepts the engine's own one-second "same place" window where it asked for 0.05 s.

Not covered here: everything in [the phase 6 section of the hand checklist](android-hand-checklist.md#the-car-the-speaker-the-home-screen-phase-6). A car or the desktop head unit (the tabs, the covers showing, voice search, the "Unknown sources" setting for a build that did not come from the Play Store), the widget on a real home screen with the app closed, and a real speaker: how long the search takes, the hand-over at the right place, volume, taking back, a cast stopped from the web, a server restart and Wi-Fi going away mid-cast.

### Phase 7: desktop extras and release hardening (M)

- Desktop: the keychain-held device key ([5.2](#52-storing-the-key)); optionally downloads for offline listening on desktop, which requires a small bridge in the web app and is the first desktop feature that changes it; a mini player.
- Both: user guides under `docs/apps/`, the `PRIVACY.md` section, and the README, which today says no separate native app is required, introducing the apps.

#### 7.8 What phase 7 delivered

Built on 10 December 2026: the desktop half in `apps/desktop` as version `0.2.0-beta.1`, and the documents. The server and the web app were not touched and the contract level did not change; the shell uses routes that existed (`POST /api/device-link/verify`, `GET` and `DELETE /api/api-keys/current`).

| Part | Delivered |
| --- | --- |
| A linked computer | A new server asks how to sign in: **Link this computer** or **Sign in in the window** (what the shell did before). Linking is the device-link flow the phone uses: a code from Settings → Native Apps → Link a device, a name for the computer, a four-digit pairing number, and a wait for the approval. The key is sealed by the operating system (Electron `safeStorage`: DPAPI, Keychain, the Secret Service) and kept in its own file; the settings file never holds it. The main process adds the key to requests for that server's `/api/` only; no script of the page ever holds it |
| Without a keychain | On Linux without a keyring the shell says so and offers only the sign-in in the window. Nothing is written. A "keychain" that would store the key with a fixed password counts as none |
| Revoked, signed out | A 401 on a signed request makes the shell ask the server itself whether the key still counts; only a 401 there ends the link: the key is forgotten, the window's storage is cleared, and the question returns with a notice. Sign out from the tray, from the web app's own log-out, or by removing the server: the key is removed on the server and on the computer. When the server cannot be reached the key waits, still sealed, on a list that is retried |
| Servers saved before | Open as before, signed in in the window; the tray offers to link |
| Mini player | A small window that stays on top: cover, title, artist, previous, play or pause, next. From the tray and with Ctrl+Shift+M (Cmd+Shift+M) while a Kima window has the focus. It reads what the page tells the system about what plays; the page cannot call the shell. It loads nothing from a network itself |
| Documents | [android.md](android.md) and [desktop.md](desktop.md) as guides for people who use the apps, an index in [README.md](README.md), a section about the apps in `PRIVACY.md`, and the apps introduced in the project's README |

**Tests.** 83 unit tests in the desktop project (33 before), and three Playwright tests against a stand-in server, also against the packaged build. The link path was run here once with a real keyring under Linux (link, signed requests, the sealed file, restart, revocation, linking again, sign-out through the web app's log-out); in CI the test loader switches the keyring off on Linux, so there the link path runs on Windows and macOS only.

Where the work left the plan:

1. **No change to the web app was needed**, where [5.2](#52-storing-the-key) expected one.
2. **Linking is offered, not forced.** The sign-in in the window stays: it is what works without a keychain, and a device key is an app key, to which the server refuses the administrator routes. An administrator who links sees the administrator settings fail; the choice says so. (Since S27 and desktop `0.3.0-beta.1` an administrator can give a linked computer the rights when approving; see [5.5](#55-user-permissions).)
3. **Offline downloads on desktop are not built.** The plan called them optional; they need a bridge in the web app, which is stable and was left alone.
4. **The shortcut of the mini player is not system-wide**, so that it cannot clash with other programs.
5. **The Android update check of decision 13 was still not built** when phase 7 ended; it followed on the same day in app `0.6.0-beta.1` ([6.6](#66-updates-and-distribution)).

Writing the guides showed where earlier documents were wrong, and these are corrected: the Android app fetches a cover that lives at a publisher from there ([5.6](#56-privacy)); it asks for the notification permission the first time something plays or is downloaded, not only for the background check; signing out keeps the server's address to fill in the first screen; and the published `desktop-v0.1.0-beta.1` has no macOS build for Intel.

Not covered here: the real web app in a linked window (playing, covers, the event stream, log-out), linking on Windows and macOS with the real keychain and its prompts, the tray entries, the mini player above real windows, on several screens and on Wayland, and KWallet. They are in [the desktop hand checklist](desktop-hand-checklist.md).

---

## 8. Risks

| Risk | How it is contained |
| --- | --- |
| The Android app is a second user interface and falls behind the web app. | A written scope (listening only), capability flags so a missing feature is hidden rather than broken, and a link to the web app for the rest. |
| A web change alters an answer the app depends on. | Contract tests fail in the same pull request; fixtures break the Android build; the old-server job catches the reverse. |
| The server change for an app feature destabilises the web app. | Additive only; each server change ships in a normal server release with the existing end-to-end suite, before the app that needs it. |
| The first play of a transcoded track waits for the whole conversion. | Original quality by default on Wi-Fi; prewarm the next track; a visible "preparing" state; S15 later. |
| Gapless depends on the files. MP3 transcodes carry padding information; odd source files may not. | Phase 1's listening test uses continuous albums in several formats. Known limits are documented instead of promised away. |
| Crossfade and the equaliser exist on the web but not in the Android app. | Stated as out of scope for the first phases (decided, [section 9](#9-decisions-and-remaining-questions)). Media3 has no built-in crossfade. |
| Phone makers kill background apps. The maintainer's test phone is an Honor, a make known for strict battery management. | A proper foreground media service is the supported path; the hand checklist includes an hour with the screen off on that phone; a help page for the usual battery settings, Honor's among them. |
| A lost signing key ends updates for every installed copy. | Two offline backups before the first release; Play App Signing if Play is used. |
| Unsigned desktop builds frighten users or are blocked. | Accepted for now: the builds are labelled previews and the install guide shows the warning and how to pass it. Certificates are reconsidered when the desktop app leaves preview. |
| The macOS and Linux builds are not tested by hand. | One bundled engine on all three systems, a CI smoke test that launches each packaged build, and the preview label until someone tests them. |
| A lost or stolen phone holds a working key. | The key is in the Keystore; one click in the web app removes it; S20 lets a password change remove all of them; S14 limits what an administrator's phone can do. |
| A link code is guessed or misused. | Owner approval and the pairing number. A code lives five minutes and is useless without the approval. |
| The shell loads remote pages. | Only the chosen origin, no Node access, an empty bridge at first, and every later bridge function reviewed as an attack surface. |
| Electron falls behind on Chromium security fixes. | Dependency bot plus a smoke test gate; a release cadence for the shell even when nothing else changed. |
| App releases confuse the server's release tooling or the "latest release" pointer. | Checked in phase 0 and kept by `.github/ci/check-apps-isolation.py` on every pull request: the image publisher starts only on `v*` tags and then demands `vMAJOR.MINOR.PATCH`, so `android-v…` and `desktop-v…` cannot start it; an app release workflow must set `make_latest: false` and may not touch the container registry. |
| Upstream Kima later ships its own apps or changes the same routes. | Own names and ids; the contract is this fork's. The existing upstream audit ([upstream-compatibility.md](../upstream-compatibility.md)) gains a check of the contract endpoints. |
| No push notifications without Google or a relay. | Accepted. Notifications arrive when the app is open or at the next background check. UnifiedPush is a possible later addition. |

---

## 9. Decisions and remaining questions

Decided by the maintainer on 6 December 2026:

| # | Topic | Decision |
| --- | --- | --- |
| 1 | Desktop shell | Electron ([3.4](#34-desktop-electron-or-tauri)). |
| 2 | Android distribution | GitHub Releases. No Play Store. The consequence for Android Auto is documented for users ([6.6](#66-updates-and-distribution)). |
| 3 | Signing | The maintainer creates and backs up the Android keystore at the start of phase 1. Desktop builds start unsigned, as previews. |
| 4 | Names | App name "Kima Hub", ids `io.github.oxygengs.kimahub` and `io.github.oxygengs.kimahub.desktop`, scheme `kimahub://`. |
| 5 | Offline and permissions | A separate permission "may keep music offline", on by default (S18). Downloads are removed from a device when it is unlinked. |
| 6 | Scope of the Android app | Listening only. No administrator, Soulseek or import screens, no Sound Lab, crossfade or Auto DJ, no 3D Vibe map in the phases above. |
| 7 | Likes on the web | The web app gets a heart button in phase 2 (S19). |
| 8 | Desktop sign-in | The first version signs in like a browser; the keychain-held key follows in phase 7. |
| 9 | Password change | An unchecked box "also unlink all apps and devices" (S20). |
| 10 | Administrator keys | Keys the app obtains cannot use administrator routes (S14), built in phase 4 with its own review. |
| 11 | Support window | An app supports every server release of the last twelve months. The first supported server is the release that contains phase 0. |
| 12 | Test phone | An Honor Magic V5 on Android 17. It is a foldable, so phase 1 builds its screens to adapt to the narrow outer and the wide inner display from the start. The minimum stays Android 8.0. The Android Auto half of this question is still open, below. |
| 13 | Update check | On by default, with a switch to turn it off, and described in `PRIVACY.md`. |
| 14 | Desktop testing | Windows by hand. macOS and Linux are built and smoke-tested in CI and stay previews. |

Still open:

- **12. Android Auto.** Answered on 7 December 2026: the maintainer uses Android Auto. Phase 6 is therefore tried in a real car as well as in the desktop head unit emulator, and it also brings casting to a speaker through the server's cast routes, which the maintainer asked about.
- **The signing key.** The maintainer made it on 7 December 2026 and stored it as the repository's secrets ([the steps](../../apps/android/README.md#the-signing-key)); it never passed through this repository or a conversation. The first signed release follows from it.
- **The maintainer's check by hand** of phase 1 and phase 2 ([android-hand-checklist.md](android-hand-checklist.md)), and with it the go-ahead for phase 3.
- **The server release.** Done. The server changes of phases 0 to 2 were released as v1.43.0 on 7 December 2026, after the maintainer asked for the pull request, the merge, the preflight and the publication, and accepted the image's remaining scanner findings. The first runs of the app workflows on that pull request found three faults before any phone did (see [7.3](#73-what-phase-2-delivered)). The app on the maintainer's phone told a v1.42.0 server apart correctly ("needs Kima Hub 1.43 or newer"), which is the first thing seen to work on a real device.
- **The second inside a track in the web app.** Decided and built ([7.3](#73-what-phase-2-delivered), point 1).
- **The desktop shell.** Built ([7.4](#74-what-phase-3-delivered)). Open: the maintainer's check by hand on Windows ([desktop-hand-checklist.md](desktop-hand-checklist.md)), which needs a first pre-release `desktop-v0.1.0-beta.1`; and whether a dependency bot may propose Electron updates for `apps/desktop`.
