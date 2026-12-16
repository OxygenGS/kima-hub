# Configuration

Most Kima configuration lives in **Settings Studio** (v1.22.0), organized into Personal, Appearance, Downloads & Services, Music Library, and Administration. Desktop users get grouped sidebar search; on mobile, choose a category and section. Environment variables cover the few values needed before the app starts: database connections, secrets and the Lidarr callback address.

## Settings in the web app

| Section | What it holds | Who sees it |
| --- | --- | --- |
| Account | Password, two-factor authentication | Everyone |
| Language | Switch between English and Dutch | Everyone |
| Native Apps | Subsonic-client tokens and the server address to give a client | Everyone |
| Playback | Streaming quality, track title format, queue limit | Everyone |
| Scrobbling | A ListenBrainz user token, to record your plays there | Everyone |
| Branding | App name, logo and appearance | Admins |
| Download Preferences | Primary download source, Soulseek concurrent downloads | Admins |
| Download Services | Lidarr | Admins |
| Media Servers | Audiobookshelf | Admins |
| P2P Networks | Soulseek | Admins |
| Artwork | Fanart.tv and AcoustID keys, plus missing image repair | Admins |
| Library Doctor | Read-only library health diagnostics and supported corrections | Admins |
| Smart Download Inbox | Import evidence and album association review | Admins |
| Storage | Music and download paths, the server address | Admins |
| Library Enrichment | The five enrichment steps, worker counts, caches, the NVIDIA GPU switches, wipe and re-run | Admins |
| Corrupt Tracks | Files that could not be read | Admins |
| Users | Create and delete accounts, set roles | Admins |

Streaming quality is Original (lossless), 320 kbps, 192 kbps or 128 kbps. Anything below Original is transcoded on the fly, and the transcoded files are cached.

## Environment variables

### Required

| Variable | What it is |
| --- | --- |
| `DATABASE_URL` | Postgres connection string. The all-in-one image sets this itself. |
| `REDIS_URL` | Redis connection string. The all-in-one image sets this itself. |
| `MUSIC_PATH` | Where the library is, inside the container. Always `/music` in Docker. |
| `SESSION_SECRET` | Signs sessions and login tokens. At least 32 characters. |
| `SETTINGS_ENCRYPTION_KEY` | Encrypts the credentials you save in Settings. Set it once and keep it: a new key cannot read what the old one wrote. |

Generate the two secrets with `openssl rand -base64 32`.

In the all-in-one image you set neither. On first start the image creates both and stores them in `/data/secrets/`. Values you pass in as `SESSION_SECRET` or `SETTINGS_ENCRYPTION_KEY` are ignored there. This is why `/data` needs a backup: without `/data/secrets/encryption_key` the stored credentials cannot be decrypted.

With the split stack (`docker-compose.yml`), set both in a `.env` file next to the Compose file.

### Common options

| Variable | Default | What it does |
| --- | --- | --- |
| `KIMA_CALLBACK_URL` | `http://host.docker.internal:3030` (all-in-one), `http://backend:3006` (split stack) | The address Lidarr uses to call Kima. Lidarr resolves it, not Kima. See [integrations.md](integrations.md#lidarr). |
| `ALLOWED_ORIGINS` | unset | Comma-separated list of origins allowed to call the API from a browser. Unset means any origin; login still protects the API. The split stack's Compose file sets it to `http://localhost:3000,http://localhost:3030` unless you override it. |
| `SECURE_COOKIES` | `false` | Set to `true` when Kima is served over HTTPS, so the session cookie is only sent over HTTPS. |
| `LOG_LEVEL` | `warn` in production, `debug` otherwise | One of `debug`, `info`, `warn`, `error`, `silent`. |
| `TRANSCODE_CACHE_MAX_GB` | `10` | Size limit for cached transcoded audio. |
| `MUSICBRAINZ_BASE_URL` | `https://musicbrainz.org/ws/2` | Point Kima at your own MusicBrainz mirror. |
| `ACOUSTID_CLIENT_KEY` | a shared key | Your own AcoustID key, if you want to lift the shared key's rate limit. Also settable in Settings → Artwork. |
| `ACOUSTID_USER_KEY` | empty | Your own AcoustID user key, sent with every lookup. AcoustID requires it from 1 January 2027; it is free and is on your acoustid.org account page. Also settable in Settings → Artwork, which wins when both are set. |
| `DISABLE_CLAP` | unset | Set to `true` to stop the vibe analyzer from starting in the all-in-one image. Without it there are no sound vectors, so the vibe features do not work. |
| `ADMIN_RESET_PASSWORD` | unset | Set it and restart to reset an administrator's password. Remove it afterwards, or the password resets again on every start. The reset signs that account out everywhere. |
| `KIMA_ALLOW_NEWER_DATABASE` | unset | The all-in-one image refuses to start on a database that a newer release has migrated, and changes nothing. Set to `true` only to start it anyway; older code on a newer database can fail in ways that make linked apps drop their link. |

### Docker Compose helpers

`docker-compose.prod.yml` reads these from your shell or a `.env` file:

| Variable | Default | What it does |
| --- | --- | --- |
| `MUSIC_PATH` | **Required; no default** | Absolute path to an existing, mounted music directory. Missing values fail Compose configuration; the example does not auto-create missing host paths. An existing directory still does not prove the correct NAS/DAS is mounted. |
| `PORT` | `3030` | The port on the host. |
| `VERSION` | `v1.22.0` (fixed versioned release) | Production Compose uses this fixed tag by default for new installs, **never** `:latest`. Existing installations must preserve their own pinned version until safely backed up and upgraded. |

### Audio analysis (split stack)

These are read by `docker-compose.yml`. In the all-in-one image the analyzers use the image's own settings, and you change worker counts in Settings under Library Enrichment.

| Variable | Default | What it does |
| --- | --- | --- |
| `AUDIO_ANALYSIS_WORKERS` | `2` | Audio analysis workers, until you set a number in Settings. Each needs about 1 to 1.5 GB of memory, up to 2 to 3 GB at peak. |
| `AUDIO_ANALYSIS_THREADS_PER_WORKER` | `1` | Threads per analysis worker. |
| `AUDIO_BRPOP_TIMEOUT` | `30` | Seconds the analyzer waits for work before checking again. |
| `AUDIO_MODEL_IDLE_TIMEOUT` | `300` | Seconds before an idle analyzer unloads its models. `0` keeps them loaded. |
| `CLAP_WORKERS` | `2` | Vibe embedding workers. |
| `CLAP_THREADS_PER_WORKER` | `1` | Threads per vibe embedding worker. |
| `CLAP_MODEL_IDLE_TIMEOUT` | `300` | Seconds before an idle vibe analyzer unloads its model. |

Audio analysis reads the last 90 seconds of each song, or the whole song when it is shorter. The vibe analyzer takes five 10-second samples spread across the song and averages them into one sound vector.

### Public vibe feed

Off unless you turn it on. When it is on, one user's library map and live listening are served at `/api/public/vibe` to a server you name, and every request must carry a bearer token.

| Variable | What it is |
| --- | --- |
| `KIMA_PUBLIC_VIBE` | `true` turns the feed on. |
| `KIMA_PUBLIC_VIBE_TOKEN` | The bearer token. At least 32 characters; `openssl rand -hex 32` makes one. |
| `KIMA_PUBLIC_VIBE_USER` | The username whose library and listening are shared. |

If the token or the user is missing, the routes stay off and the log says why.

## Reaching Kima from outside your network

Put a reverse proxy with HTTPS in front of port 3030, and set `SECURE_COOKIES=true`. The browser talks to the web app on 3030, which passes `/api` requests to the API server, so one address is enough.

If you restrict origins, list every address people use to open Kima:

```env
ALLOWED_ORIGINS=http://localhost:3030,https://kima.example.com
```

With the split stack you can also build the web app with `NEXT_PUBLIC_API_URL` set, so the browser calls an API address directly. Leave it empty unless you need that. It is fixed when the web app is built.

## Ports

| Port | What | Where |
| --- | --- | --- |
| 3030 | Web app. The only port you publish. | All setups |
| 3006 | API server | Inside the all-in-one image; published by the split stack |
| 5432 | Postgres | Inside the all-in-one image; the split stack publishes it on `127.0.0.1` only |
| 6379 | Redis | Inside the all-in-one image; the split stack publishes it on `127.0.0.1` only |
| 5455, 6390 | Postgres and Redis for development | `docker-compose.dev.yml` |

## Storage paths

| Path in the image | What it holds |
| --- | --- |
| `/music` | Your library |
| `/data/postgres` | The database |
| `/data/redis` | Redis data |
| `/data/secrets` | The generated session secret and encryption key |
| `/data/cache` | Cover art and transcoded audio |
