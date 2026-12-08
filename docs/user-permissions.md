# User music permissions

OxygenGS Kima Hub lets administrators control music acquisition **separately** from ordinary streaming. Controls are enforced in the **backend**, not just by hiding buttons. They are included in the v1.11.0 fork.

## Default access

| Account | Request albums | Download tracks |
| --- | --- | --- |
| Administrator | Allowed | Allowed |
| Standard user (default) | Denied | Denied |
| Standard user (customized) | Per `canRequestAlbums` | Per `canDownloadTracks` |

New permission fields default to `false` for regular accounts. Administrators can edit permissions in **Settings → User Management**. The restricted endpoint is `PATCH /api/auth/users/:id/permissions`, and accepts Boolean `canRequestAlbums` and `canDownloadTracks`.

## Enforced server operations

Album/request authorization is checked on album or artist download requests, Release Radar acquisition, Discover generation/retry and scheduled Discover Weekly jobs. Track-download authorization protects manual Soulseek downloads and pending-playlist retries. The Spotify import routes require both permissions where import actions can acquire albums and tracks.

The main protected routes include:

- `POST /api/downloads`, `POST /api/releases/download/:albumMbid`
- `POST /api/soulseek/download`
- `POST /api/playlists/:id/pending/retry-all`, `POST /api/playlists/:id/pending/:trackId/retry`
- `POST /api/discover/generate`, `POST /api/discover/retry-unavailable`
- `POST /api/spotify/import`, `POST /api/spotify/import/quick`

These backend endpoints fetch current database permissions for the authenticated user. Denied calls must not enqueue a download; button visibility alone never determines access.

## Keeping music offline in the apps

A third permission, `canKeepOffline`, says whether a standard user may keep music on their own device in the Kima Hub apps to listen without a connection. It is **on** for every account unless an administrator turns it off under **Settings → User Management** (the same `PATCH /api/auth/users/:id/permissions` endpoint accepts Boolean `canKeepOffline`). Administrators always have it. It is separate from `canDownloadTracks`, which is about adding new music to the server's library.

Unlike the two permissions above, this one is **a rule the apps follow, not something the server can enforce**. An app that plays a track has to be sent that track, and nothing the server does can stop a program from keeping what it received. The apps read the permission from `GET /api/client/bootstrap` (`permissions.keepOffline`) and from `GET /api/auth/me`; when it is off they offer no downloads, and an app that already holds downloads removes them the next time it reaches the server. Other clients, such as Subsonic apps with their own offline cache, do not know this permission. If a user must not be able to keep copies at all, do not give that user an account.

## Verification and maintenance

The v1.11.0 combined PR passed role/middleware and HTTP authorization tests, database migration tests and native Docker smoke checks. Administrators should still verify configured permissions after upgrading. Keep an untouched backup of the old data before any database migration. See [installation and upgrading](install.md#updating), [administration](administration.md) and [security](security.md).
