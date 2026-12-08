# Container image security and residual risk

This document describes the **current published OxygenGS Kima Hub release**, the scanner evidence and remaining risks. Passing a release gate **does not mean the container image is vulnerability-free**.

## v1.44.0 — current published release (8 December 2026)

The [exact-main native preflight](https://github.com/OxygenGS/kima-hub/actions/runs/47936225671) passed on source commit `83cb357b88e8bc413e4a127f6c4a294a1ea506cd`. The [explicit security-reviewed stable approval](https://github.com/OxygenGS/kima-hub/actions/runs/48041304843) and [Docker publication](https://github.com/OxygenGS/kima-hub/actions/runs/48041340974) succeeded. Both architectures are native builds.

| Native v1.44.0 preflight | Trivy HIGH | Trivy CRITICAL | HIGH/CRITICAL with scanner-listed fixes |
| :--- | ---: | ---: | ---: |
| linux/amd64 | 90 | 3 | 0 |
| linux/arm64 | 90 | 3 | 0 |

The counts are identical to v1.43.0. The Dockerfile and the server's dependencies are unchanged. The three CRITICAL findings still have no fix: `CVE-2026-6653` in libxml2 and `CVE-2026-115490` and `CVE-2026-116375` in `libmbedcrypto16`.

Security-relevant application changes in this release:

- **The place inside a track.** The web app now writes the optional `position` of the saved queue, through the route that has accepted it since v1.43.0. It acts on the signed-in user's own row only. No route, permission or migration changed.

These are preflight-image measurements and source reviews, not independent scans of a deployed instance.

[Native preflight with scan reports](https://github.com/OxygenGS/kima-hub/actions/runs/47936225671) · [Published release](https://github.com/OxygenGS/kima-hub/releases/tag/v1.44.0)

## Historical: v1.43.0 — published 7 December 2026

The [exact-main native preflight](https://github.com/OxygenGS/kima-hub/actions/runs/47839022917) passed on source commit `4c71aa104014302e423a8cf5bee4bec336aae46d`. The [explicit security-reviewed stable approval](https://github.com/OxygenGS/kima-hub/actions/runs/47842195429) and [Docker publication](https://github.com/OxygenGS/kima-hub/actions/runs/47842231595) succeeded. Both architectures are native builds.

| Native v1.43.0 preflight | Trivy HIGH | Trivy CRITICAL | HIGH/CRITICAL with scanner-listed fixes |
| :--- | ---: | ---: | ---: |
| linux/amd64 | 90 | 3 | 0 |
| linux/arm64 | 90 | 3 | 0 |

The counts are identical to v1.42.0. The Dockerfile and the server's dependencies are unchanged; the `apps/` tree with the Android app's source is excluded from the image. The three CRITICAL findings still have no fix: `CVE-2026-6653` in libxml2 and `CVE-2026-115490` and `CVE-2026-116375` in `libmbedcrypto16`.

Security-relevant application changes in this release:

- **Keys for linked apps.** Linking a device shows the pairing number the app displays before approval. `GET` and `DELETE /api/api-keys/current` let a client read and remove the key it is signed in with, and no other. A key records the client type and version a client reports; the device list shows them.
- **Password change.** `POST /api/auth/change-password` accepts an optional `revokeApiKeys`; only a plain `true` removes the account's keys, in the same transaction as the password.
- **Client information.** `GET /api/client/info` is public and names the product, version, API level and sign-in methods; `GET /api/client/bootstrap` requires sign-in.
- **Event ticket.** The web app's route in front of `POST /api/events/ticket` passes an API key on as well as a browser's sign-in; the backend decides what either is worth, as before.
- **Likes and the saved queue.** The new like routes and the optional `position` and `changedBy` of the saved queue act on the signed-in user's own rows only.

These are preflight-image measurements and source reviews, not independent scans of a deployed instance.

[Native preflight with scan reports](https://github.com/OxygenGS/kima-hub/actions/runs/47839022917) · [Published release](https://github.com/OxygenGS/kima-hub/releases/tag/v1.43.0)

## Historical: v1.42.0 — published 5 December 2026

The [exact-main native preflight](https://github.com/OxygenGS/kima-hub/actions/runs/47579741707) passed on source commit `623d600315a5290fc12d45a340f11a0b7146a800`. The [explicit security-reviewed stable approval](https://github.com/OxygenGS/kima-hub/actions/runs/47580906278) and [Docker publication](https://github.com/OxygenGS/kima-hub/actions/runs/47580929818) succeeded. Both architectures are native builds.

| Native v1.42.0 preflight | Trivy HIGH | Trivy CRITICAL | HIGH/CRITICAL with scanner-listed fixes |
| :--- | ---: | ---: | ---: |
| linux/amd64 | 90 | 3 | 0 |
| linux/arm64 | 90 | 3 | 0 |

The Dockerfile is unchanged from v1.41.2. The fresh build picked up Debian 13.8 packages, after which most earlier findings, including the nine FFmpeg `CVE-2026-135736` entries, are no longer reported (v1.41.2: 495 HIGH / 12 CRITICAL). The three remaining CRITICAL findings have no fix yet: `CVE-2026-6653` in libxml2 and `CVE-2026-115490` and `CVE-2026-116375` in `libmbedcrypto16`.

Security-relevant application changes in this release:

- **Kima Connect removed.** The `/api/connect` routes, device registry and handoff events are gone, which removes their attack surface. Speaker casting is unchanged.
- **Permission checks.** Download retry checks the user's download or request permission; the Spotify import session log is admin-only and capped; podcast stream and refresh require a subscription; recovery codes are single-use under concurrency; first-user registration is serialised so two people cannot both become admin; paging values are clamped; a live-event stream closed early releases its connection slot.
- **Casting.** A `lan:` speaker id is only accepted for an address a network scan found in the last six hours, instead of any private IPv4 address.
- **Subsonic.** `getCoverArt` resolves native covers through the path-checked image resolver, closing a symlink escape; artist image URLs are only sent as http(s).

These are preflight-image measurements and source reviews, not independent scans of a deployed instance.

[Native preflight with scan reports](https://github.com/OxygenGS/kima-hub/actions/runs/47579741707) · [Published release](https://github.com/OxygenGS/kima-hub/releases/tag/v1.42.0)

## Historical: v1.41.2 — published 5 December 2026

The [exact-main native preflight](https://github.com/OxygenGS/kima-hub/actions/runs/47560887507) passed on source commit `0493b7ab2925a2c519532d973a4c39dbd9df9608`. The [explicit security-reviewed stable approval](https://github.com/OxygenGS/kima-hub/actions/runs/47562054208) and [Docker publication](https://github.com/OxygenGS/kima-hub/actions/runs/47562080189) succeeded. Both architectures are native builds.

| Native v1.41.2 preflight | Trivy HIGH | Trivy CRITICAL | HIGH/CRITICAL with scanner-listed fixes |
| :--- | ---: | ---: | ---: |
| linux/amd64 | 495 | 12 | 0 |
| linux/arm64 | 495 | 12 | 0 |

The counts are identical to v1.41.1. This release changes application code only and adds no dependencies or migrations:

- **Speaker search fallback.** When the request gives no home network and nothing else found a speaker, the backend tries the default networks of common home routers, one at a time, on TCP port 8009 only, with a 500 ms timeout per address, and stops at the first network with speakers. All of them are private ranges. Networks where speakers were found are kept in memory and searched first next time; nothing is stored on disk.
- **Playback routing.** While a person is casting, songs they pick are sent to their own cast session through the existing authenticated `/api/cast/play` and `/api/cast/control` routes.
- **Layout.** A stacking-order change for the desktop player dock; no security relevance.

These are preflight-image measurements and source reviews, not independent scans of a deployed instance.

[Native preflight with scan reports](https://github.com/OxygenGS/kima-hub/actions/runs/47560887507) · [Published release](https://github.com/OxygenGS/kima-hub/releases/tag/v1.41.2)

## Historical: v1.41.1 — published 5 December 2026

The [exact-main native preflight](https://github.com/OxygenGS/kima-hub/actions/runs/47552163742) passed on source commit `72ec4626c9c88879d91d4bc42d64a5f0d88ab752`. The [explicit security-reviewed stable approval](https://github.com/OxygenGS/kima-hub/actions/runs/47553550214) and [Docker publication](https://github.com/OxygenGS/kima-hub/actions/runs/47553575122) succeeded. Both architectures are native builds.

| Native v1.41.1 preflight | Trivy HIGH | Trivy CRITICAL | HIGH/CRITICAL with scanner-listed fixes |
| :--- | ---: | ---: | ---: |
| linux/amd64 | 495 | 12 | 0 |
| linux/arm64 | 495 | 12 | 0 |

The counts are identical to v1.41.0. This release changes application code only and adds no dependencies or migrations:

- **Speaker search on the home network.** When a signed-in user opens the cast menu, the backend checks TCP port 8009 on the /24 networks derived from the request address, forwarded addresses and the address Kima was opened on.
  - Only private home ranges are searched (10/8, 192.168/16, 100.64/10). Docker's 172.16/12, loopback and public addresses are skipped, and at most three networks are searched.
  - Results are cached for 60 seconds per network, so repeated menu opens do not repeat the search.
  - The device name is read from the speaker's local `eureka_info` endpoint; on HTTPS port 8443 the self-signed certificate is not verified, as with the Cast connection itself.
  - Found speakers are addressed as `lan:<ip>`, which only accepts private IPv4 addresses.

These are preflight-image measurements and source reviews, not independent scans of a deployed instance.

[Native preflight with scan reports](https://github.com/OxygenGS/kima-hub/actions/runs/47552163742) · [Published release](https://github.com/OxygenGS/kima-hub/releases/tag/v1.41.1)

## Historical: v1.41.0 — published 5 December 2026

The [exact-main native preflight](https://github.com/OxygenGS/kima-hub/actions/runs/47544268762) passed on source commit `56994e3cba5ece0482f41a6ee43c8105bdb7b156`. The [explicit security-reviewed stable approval](https://github.com/OxygenGS/kima-hub/actions/runs/47545493212) and [Docker publication](https://github.com/OxygenGS/kima-hub/actions/runs/47545513381) succeeded. Both architectures are native builds.

| Native v1.41.0 preflight | Trivy HIGH | Trivy CRITICAL | HIGH/CRITICAL with scanner-listed fixes |
| :--- | ---: | ---: | ---: |
| linux/amd64 | 495 | 12 | 0 |
| linux/arm64 | 495 | 12 | 0 |

The counts are identical to v1.40.0. This release changes application code and adds no dependencies:

- **Server-side casting.** The backend now opens outbound TLS connections to Google Cast devices on port 8009, and sends an mDNS query on the local network.
  - Cast devices present self-signed certificates, so these connections are not certificate-verified.
  - Only private-network addresses are accepted. Loopback and public addresses are refused.
  - Adding a device by address is admin-only.
  - The speaker receives per-track stream tickets.
- **Subsonic request limit.** The per-IP limit rises to 5000 a minute, and cover art no longer counts. Per-user password-guess limits are unchanged.
- **Removed.** The browser Cast SDK and its `www.gstatic.com` CSP entry are gone.
- **Migration.** One additive migration adds the `CastDevice` table.

These are preflight-image measurements and source reviews, not independent scans of a deployed instance.

[Native preflight with scan reports](https://github.com/OxygenGS/kima-hub/actions/runs/47544268762) · [Published release](https://github.com/OxygenGS/kima-hub/releases/tag/v1.41.0)

## Historical: v1.40.0 — published 5 December 2026

The [exact-main native preflight](https://github.com/OxygenGS/kima-hub/actions/runs/47519726755) passed on source commit `0b941f3975c61748f9780a0a6b75572b02adb878`. The [explicit security-reviewed stable approval](https://github.com/OxygenGS/kima-hub/actions/runs/47524239632) and [Docker publication](https://github.com/OxygenGS/kima-hub/actions/runs/47524261488) succeeded. Both architectures are native builds.

| Native v1.40.0 preflight | Trivy HIGH | Trivy CRITICAL | HIGH/CRITICAL with scanner-listed fixes |
| :--- | ---: | ---: | ---: |
| linux/amd64 | 495 | 12 | 0 |
| linux/arm64 | 495 | 12 | 0 |

HIGH is unchanged from v1.39.1; CRITICAL rises from 10 to 12. The image's package set is unchanged: the two added CRITICAL findings are newly published advisories, `CVE-2026-115490` and `CVE-2026-116375`, in Debian's Mbed TLS crypto library `libmbedcrypto16` (status affected, no fix reported), so they also apply to the v1.39.1 image. Because the count rose, publication was explicitly approved by the maintainer rather than by the equal-or-lower rule. Nine CRITICAL findings remain `CVE-2026-135736` in the FFmpeg 7.1 packages (Debian: fix deferred) and one is `CVE-2026-6653` in libxml2 (no fix yet).

This release changes application code: Chromecast casting in the web player, Subsonic media requests exempt from the per-IP request limit (per-user password-guess limits unchanged), aborting a stream on a mid-file read error, and the stream-scoped ticket now also accepted on GET/HEAD `/api/library/cover-art`. It adds no migrations or dependencies.

These are preflight-image measurements and source reviews, not independent scans of a deployed instance.

[Native preflight with scan reports](https://github.com/OxygenGS/kima-hub/actions/runs/47519726755) · [Published release](https://github.com/OxygenGS/kima-hub/releases/tag/v1.40.0)

## Historical: v1.39.1 — published 4 December 2026

The [exact-main native preflight](https://github.com/OxygenGS/kima-hub/actions/runs/47435428824) passed on source commit `3edea6e05205d552fb0d25d6bf4e1ccbd42def5a`. The [explicit security-reviewed stable approval](https://github.com/OxygenGS/kima-hub/actions/runs/47437424788) and [Docker publication](https://github.com/OxygenGS/kima-hub/actions/runs/47437477506) succeeded. Both architectures are native builds.

| Native v1.39.1 preflight | Trivy HIGH | Trivy CRITICAL | HIGH/CRITICAL with scanner-listed fixes |
| :--- | ---: | ---: | ---: |
| linux/amd64 | 495 | 10 | 0 |
| linux/arm64 | 495 | 10 | 0 |

The counts are identical to v1.39.0. This release changes only frontend code (the player shows a song preview); it adds no server endpoints, migrations or dependencies.

These are preflight-image measurements and source reviews, not independent scans of a deployed instance.

[Native preflight with scan reports](https://github.com/OxygenGS/kima-hub/actions/runs/47435428824) · [Published release](https://github.com/OxygenGS/kima-hub/releases/tag/v1.39.1)

## Historical: v1.39.0 — published 4 December 2026

The [exact-main native preflight](https://github.com/OxygenGS/kima-hub/actions/runs/47424014472) passed on source commit `c80d58b66523d730545598e12e91fd8910a130b3`. The [explicit security-reviewed stable approval](https://github.com/OxygenGS/kima-hub/actions/runs/47426668478) and [Docker publication](https://github.com/OxygenGS/kima-hub/actions/runs/47426710016) succeeded. Both architectures are native builds.

| Native v1.39.0 preflight | Trivy HIGH | Trivy CRITICAL | HIGH/CRITICAL with scanner-listed fixes |
| :--- | ---: | ---: | ---: |
| linux/amd64 | 495 | 10 | 0 |
| linux/arm64 | 495 | 10 | 0 |

21 HIGH findings fewer than v1.38.0. This release removes Debian's Python 3.13, which was only pulled in by the Debian `supervisor` and `lsb-release` packages: Supervisor 4.3.0 is now installed hash-pinned from PyPI on the image's own Python 3.11, and the PostgreSQL repository codename comes from `/etc/os-release`. Application code, Node.js, PostgreSQL and the analyzer are unchanged. 414 of the 505 remaining HIGH/CRITICAL findings are the same 46 FFmpeg 7.1 advisories counted once in each of the nine Debian FFmpeg packages. Nine of the ten CRITICAL findings remain `CVE-2026-135736` in those packages (Debian: fix deferred); the tenth is `CVE-2026-6653` in libxml2 (no fix yet).

These are preflight-image measurements and source reviews, not independent scans of a deployed instance.

[Native preflight with scan reports](https://github.com/OxygenGS/kima-hub/actions/runs/47424014472) · [Published release](https://github.com/OxygenGS/kima-hub/releases/tag/v1.39.0)

## Historical: v1.38.0 — published 4 December 2026

The [exact-main native preflight](https://github.com/OxygenGS/kima-hub/actions/runs/47405956927) passed on source commit `5986d279d44e1ef01f6e72a5c9d19f2567b4a965`. The [explicit security-reviewed stable approval](https://github.com/OxygenGS/kima-hub/actions/runs/47408702666) and [Docker publication](https://github.com/OxygenGS/kima-hub/actions/runs/47408731496) succeeded. Both architectures are native builds.

| Native v1.38.0 preflight | Trivy HIGH | Trivy CRITICAL | HIGH/CRITICAL with scanner-listed fixes |
| :--- | ---: | ---: | ---: |
| linux/amd64 | 516 | 10 | 0 |
| linux/arm64 | 516 | 10 | 0 |

The counts are identical to v1.37.0. This release changes application code only: one authenticated settings route (`PUT /api/settings/language`, own user only, validated against the five interface languages) and one additive migration; the OS layer, Node.js, PostgreSQL and the analyzer are unchanged. The scan summary now lists findings by package: 414 of the 526 HIGH/CRITICAL findings are the same 46 FFmpeg 7.1 advisories counted once in each of the nine Debian FFmpeg packages. Nine of the ten CRITICAL findings remain `CVE-2026-135736` in those packages (Debian: fix deferred); the tenth is `CVE-2026-6653` in libxml2 (no fix yet).

These are preflight-image measurements and source reviews, not independent scans of a deployed instance.

[Native preflight with scan reports](https://github.com/OxygenGS/kima-hub/actions/runs/47405956927) · [Published release](https://github.com/OxygenGS/kima-hub/releases/tag/v1.38.0)

## Historical: v1.37.0 — published 4 December 2026

The [exact-main native preflight](https://github.com/OxygenGS/kima-hub/actions/runs/47393035157) passed on source commit `dd33397aab49ba2e83c5b6f0552cc015004038c0`. The [explicit security-reviewed stable approval](https://github.com/OxygenGS/kima-hub/actions/runs/47395667763) and [Docker publication](https://github.com/OxygenGS/kima-hub/actions/runs/47395711667) succeeded. Both architectures are native builds.

| Native v1.37.0 preflight | Trivy HIGH | Trivy CRITICAL | HIGH/CRITICAL with scanner-listed fixes |
| :--- | ---: | ---: | ---: |
| linux/amd64 | 516 | 10 | 0 |
| linux/arm64 | 516 | 10 | 0 |

The counts are identical to v1.36.0. This release changes only frontend code (server-rendered interface language and browser-language detection); the OS layer, Node.js, PostgreSQL and the analyzer are unchanged, and it adds no server endpoints or Prisma migrations. Nine of the ten CRITICAL findings remain `CVE-2026-135736` in the FFmpeg 7.1 packages (Debian: fix deferred); the tenth is `CVE-2026-6653` in libxml2 (no fix yet).

These are preflight-image measurements and source reviews, not independent scans of a deployed instance.

[Native preflight with scan reports](https://github.com/OxygenGS/kima-hub/actions/runs/47393035157) · [Published release](https://github.com/OxygenGS/kima-hub/releases/tag/v1.37.0)

## Historical: v1.36.0 — published 4 December 2026

The [exact-main native preflight](https://github.com/OxygenGS/kima-hub/actions/runs/47353402826) passed on source commit `2feee744270e4ff6ccd4ce6d14f140c6e27cbc73`. The [explicit security-reviewed stable approval](https://github.com/OxygenGS/kima-hub/actions/runs/47356169513) and [Docker publication](https://github.com/OxygenGS/kima-hub/actions/runs/47356223286) succeeded. Both architectures are native builds.

| Native v1.36.0 preflight | Trivy HIGH | Trivy CRITICAL | HIGH/CRITICAL with scanner-listed fixes |
| :--- | ---: | ---: | ---: |
| linux/amd64 | 516 | 10 | 0 |
| linux/arm64 | 516 | 10 | 0 |

The counts are identical to v1.35.0. This release changes only frontend and test code (German, French and Spanish interface tables and on-demand language loading); the OS layer, Node.js, PostgreSQL and the analyzer are unchanged, and it adds no server endpoints or Prisma migrations. Nine of the ten CRITICAL findings remain `CVE-2026-135736` in the FFmpeg 7.1 packages (Debian: fix deferred); the tenth is `CVE-2026-6653` in libxml2 (no fix yet).

These are preflight-image measurements and source reviews, not independent scans of a deployed instance.

[Native preflight with scan reports](https://github.com/OxygenGS/kima-hub/actions/runs/47353402826) · [Published release](https://github.com/OxygenGS/kima-hub/releases/tag/v1.36.0)

## Historical: v1.35.0 — published 4 December 2026

The [exact-main native preflight](https://github.com/OxygenGS/kima-hub/actions/runs/47333656972) passed on source commit `851e5ce7a5ae9f18b4ceb9c185604959bd618fd2`. The [explicit security-reviewed stable approval](https://github.com/OxygenGS/kima-hub/actions/runs/47336230955) and [Docker publication](https://github.com/OxygenGS/kima-hub/actions/runs/47336279127) succeeded. Both architectures are native builds.

| Native v1.35.0 preflight | Trivy HIGH | Trivy CRITICAL | HIGH/CRITICAL with scanner-listed fixes |
| :--- | ---: | ---: | ---: |
| linux/amd64 | 516 | 10 | 0 |
| linux/arm64 | 516 | 10 | 0 |

v1.35.0 moves the OS layer from Debian 12 to Debian 13 (`python:3.11-slim-trixie`, Node.js 24 from `node:24-trixie-slim`, PostgreSQL 16 from PGDG). Compared with v1.34.1 (553/552 HIGH, 17 CRITICAL), HIGH drops by 37/36 and CRITICAL by 7. Nine of the ten CRITICAL findings are `CVE-2026-135736` in the FFmpeg 7.1 packages (Debian: fix deferred); the tenth is `CVE-2026-6653` in libxml2 (no fix yet). The base image's `setuptools` and `wheel` (CVE-2026-23949, CVE-2026-24049) are removed from the runtime image. No server endpoints or Prisma migrations are added.

These are preflight-image measurements and source reviews, not independent scans of a deployed instance.

[Native preflight with scan reports](https://github.com/OxygenGS/kima-hub/actions/runs/47333656972) · [Published release](https://github.com/OxygenGS/kima-hub/releases/tag/v1.35.0)

## Historical: v1.34.1 — published 4 December 2026

The [exact-main native preflight](https://github.com/OxygenGS/kima-hub/actions/runs/47296294664) passed on source commit `d199249f4abac1679b809fc2c89ad28aa371b384`. The [explicit security-reviewed stable approval](https://github.com/OxygenGS/kima-hub/actions/runs/47298283205) and [Docker publication](https://github.com/OxygenGS/kima-hub/actions/runs/47298314442) succeeded. Both architectures are native builds.

| Native v1.34.1 preflight | Trivy HIGH | Trivy CRITICAL | HIGH/CRITICAL with scanner-listed fixes |
| :--- | ---: | ---: | ---: |
| linux/amd64 | 553 | 17 | 0 |
| linux/arm64 | 552 | 17 | 0 |

The counts are identical to v1.34.0. The release candidate's dependency scan found CVE-2026-144292 (HIGH) in the frontend dependency DOMPurify 3.4.17; v1.34.1 ships 3.5.0, which fixes it. Otherwise this release changes only frontend and test code; it adds no server endpoints or migrations.

These are preflight-image measurements and source reviews, not independent scans of a deployed instance.

[Native preflight with scan reports](https://github.com/OxygenGS/kima-hub/actions/runs/47296294664) · [Published release](https://github.com/OxygenGS/kima-hub/releases/tag/v1.34.1)

## Historical: v1.34.0 — published 3 December 2026

The [exact-main native preflight](https://github.com/OxygenGS/kima-hub/actions/runs/47187075631) passed on source commit `490bc350f790775b89552a648aeb48be7a21dba7`. The [explicit security-reviewed stable approval](https://github.com/OxygenGS/kima-hub/actions/runs/47189735946) and [Docker publication](https://github.com/OxygenGS/kima-hub/actions/runs/47189780474) succeeded. Both architectures are native builds.

| Native v1.34.0 preflight | Trivy HIGH | Trivy CRITICAL | HIGH/CRITICAL with scanner-listed fixes |
| :--- | ---: | ---: | ---: |
| linux/amd64 | 553 | 17 | 0 |
| linux/arm64 | 552 | 17 | 0 |

The counts are identical to v1.33.0. This release changes only frontend code; it adds no server endpoints, migrations or dependencies.

These are preflight-image measurements and source reviews, not independent scans of a deployed instance.

[Native preflight with scan reports](https://github.com/OxygenGS/kima-hub/actions/runs/47187075631) · [Published release](https://github.com/OxygenGS/kima-hub/releases/tag/v1.34.0)

## Historical: v1.33.0 — published 3 December 2026

The [exact-main native preflight](https://github.com/OxygenGS/kima-hub/actions/runs/47134711116) passed on source commit `a7b19990dfadb33a5b0ac073c40755d939e89310`. The [explicit security-reviewed stable approval](https://github.com/OxygenGS/kima-hub/actions/runs/47138720340) and [Docker publication](https://github.com/OxygenGS/kima-hub/actions/runs/47138794110) succeeded. Both architectures are native builds.

| Native v1.33.0 preflight | Trivy HIGH | Trivy CRITICAL | HIGH/CRITICAL with scanner-listed fixes |
| :--- | ---: | ---: | ---: |
| linux/amd64 | 553 | 17 | 0 |
| linux/arm64 | 552 | 17 | 0 |

The counts are identical to v1.32.0. This release changes only frontend code; it adds no server endpoints, migrations or dependencies.

These are preflight-image measurements and source reviews, not independent scans of a deployed instance.

[Native preflight with scan reports](https://github.com/OxygenGS/kima-hub/actions/runs/47134711116) · [Published release](https://github.com/OxygenGS/kima-hub/releases/tag/v1.33.0)

## Historical: v1.32.0 — published 3 December 2026

The [exact-main native preflight](https://github.com/OxygenGS/kima-hub/actions/runs/47083881551) passed on source commit `928d8b72a518ef61548aec323a7ba7dc04a04db6`. The [explicit security-reviewed stable approval](https://github.com/OxygenGS/kima-hub/actions/runs/47112647030) and [Docker publication](https://github.com/OxygenGS/kima-hub/actions/runs/47112683548) succeeded. Both architectures are native builds.

| Native v1.32.0 preflight | Trivy HIGH | Trivy CRITICAL | HIGH/CRITICAL with scanner-listed fixes |
| :--- | ---: | ---: | ---: |
| linux/amd64 | 553 | 17 | 0 |
| linux/arm64 | 552 | 17 | 0 |

The image contents are unchanged from v1.31.0: the same Debian 12.15 base with 377 OS packages, the same base image and identical lockfiles apart from the version number. v1.31.0 was scanned at 472/471 HIGH the evening before with an older Trivy vulnerability database; the 81 additional HIGH findings come from the updated database, not from this release, and apply equally to v1.31.0. The CRITICAL advisory list is unchanged. This release changes only frontend code; it adds no server endpoints, migrations or dependencies.

These are preflight-image measurements and source reviews, not independent scans of a deployed instance.

[Native preflight with scan reports](https://github.com/OxygenGS/kima-hub/actions/runs/47083881551) · [Published release](https://github.com/OxygenGS/kima-hub/releases/tag/v1.32.0)

## Historical: v1.31.0 — published 3 December 2026

The [exact-main native preflight](https://github.com/OxygenGS/kima-hub/actions/runs/46969232388) passed on source commit `76cd4ccd0532b1429e448fbb8b9216c249509ac5`. The [explicit security-reviewed stable approval](https://github.com/OxygenGS/kima-hub/actions/runs/47054431372) and [Docker publication](https://github.com/OxygenGS/kima-hub/actions/runs/47054486613) succeeded. Both architectures are native builds.

| Native v1.31.0 preflight | Trivy HIGH | Trivy CRITICAL | HIGH/CRITICAL with scanner-listed fixes |
| :--- | ---: | ---: | ---: |
| linux/amd64 | 472 | 17 | 0 |
| linux/arm64 | 471 | 17 | 0 |

There is one HIGH finding more than v1.30.0 on each architecture. Dependencies, lockfiles and the base image are unchanged apart from the version number, so this is an advisory published after v1.30.0 against an existing package, with no fix listed. The CRITICAL advisory list is identical to v1.30.0. This release changes only the frontend; it adds no server endpoints, migrations or dependencies.

These are preflight-image measurements and source reviews, not independent scans of a deployed instance.

[Native preflight with scan reports](https://github.com/OxygenGS/kima-hub/actions/runs/46969232388) · [Published release](https://github.com/OxygenGS/kima-hub/releases/tag/v1.31.0)

## Historical: v1.30.0 — published 2 December 2026

The [exact-main native preflight](https://github.com/OxygenGS/kima-hub/actions/runs/46931157194) passed on source commit `b6d2e5539e68d15e19504b23b097067ce294474f`. The [explicit security-reviewed stable approval](https://github.com/OxygenGS/kima-hub/actions/runs/46932912426) and [Docker publication](https://github.com/OxygenGS/kima-hub/actions/runs/46932934748) succeeded. Both architectures are present in `ghcr.io/oxygengs/kima-hub:v1.30.0`.

| Native v1.30.0 preflight | Trivy HIGH | Trivy CRITICAL | HIGH/CRITICAL with scanner-listed fixes |
| :--- | ---: | ---: | ---: |
| linux/amd64 | 471 | 17 | 0 |
| linux/arm64 | 470 | 17 | 0 |

Image findings and the CRITICAL advisory list are identical to v1.29.1. Application-level hardening in this release:

- **Server-side fetches:** the cover-art proxy, cover colors, audiobook covers, stored artwork downloads and podcast feeds, streams and downloads now validate every redirect hop against private and special-purpose address ranges, with deadlines and byte caps. Previously only the first URL was checked and redirects were followed, so an authenticated user could reach internal addresses through the cover proxy or a podcast enclosure. DNS rebinding between validation and connection remains a residual risk.
- **Authorization:** Soulseek connect/disconnect, enrichment POSTs, Audiobookshelf sync and image-backfill/scan status now require an administrator.
- **Dependencies:** Next.js 16.4.6 resolves four moderate advisories; no HIGH/CRITICAL advisories remain in either npm lockfile.
- **OpenSubsonic credentials:** verified password checks are cached in memory for at most 5 minutes under a process-random HMAC key, are never logged, are dropped on password or token-version changes, and cannot bypass an exhausted guess limit.

These are preflight-image measurements and source reviews, not independent scans of a deployed instance.

[Native preflight with scan reports](https://github.com/OxygenGS/kima-hub/actions/runs/46931157194) · [Published release](https://github.com/OxygenGS/kima-hub/releases/tag/v1.30.0)

## Historical: v1.29.1 — published 2 December 2026

The [exact-main native preflight](https://github.com/OxygenGS/kima-hub/actions/runs/46901037497) passed on source commit `42b80ee7d9285d1b145a35317ee4a47c8ae5edde`. The [explicit security-reviewed stable approval](https://github.com/OxygenGS/kima-hub/actions/runs/46904296243) and [Docker publication](https://github.com/OxygenGS/kima-hub/actions/runs/46904365770) succeeded. Both architectures are present in `ghcr.io/oxygengs/kima-hub:v1.29.1`.

| Native v1.29.1 preflight | Trivy HIGH | Trivy CRITICAL | HIGH/CRITICAL with scanner-listed fixes |
| :--- | ---: | ---: | ---: |
| linux/amd64 | 471 | 17 | 0 |
| linux/arm64 | 470 | 17 | 0 |

v1.29.1 changes only frontend controls; findings and the CRITICAL advisory list are identical to v1.29.0, and the v1.29.0 review of party mode and Artwork Studio below still applies.

[Native preflight with scan reports](https://github.com/OxygenGS/kima-hub/actions/runs/46901037497) · [Published release](https://github.com/OxygenGS/kima-hub/releases/tag/v1.29.1)

## Historical: v1.29.0 — published 2 December 2026

The [exact-main native preflight](https://github.com/OxygenGS/kima-hub/actions/runs/46883739338) passed on source commit `c025ba4b391db46b8fe10b0fa90e0981deb739c4`. The [explicit security-reviewed stable approval](https://github.com/OxygenGS/kima-hub/actions/runs/46885924865) and [Docker publication](https://github.com/OxygenGS/kima-hub/actions/runs/46885959196) succeeded. Both architectures are present in `ghcr.io/oxygengs/kima-hub:v1.29.0`.

| Native v1.29.0 preflight | Trivy HIGH | Trivy CRITICAL | HIGH/CRITICAL with scanner-listed fixes |
| :--- | ---: | ---: | ---: |
| linux/amd64 | 471 | 17 | 0 |
| linux/arm64 | 470 | 17 | 0 |

The counts and the CRITICAL advisory list are identical to v1.28.2; the new features add no system packages. v1.29.0 introduces two new network-facing surfaces, reviewed in source and covered by route tests:

- **Party mode guest endpoints** (`/api/party/join/:token`, no account): tokens are 24 random bytes stored only as SHA-256 hashes; unknown tokens are rate-limited per address; guests get an httpOnly cookie, per-guest, per-address and per-party limits, playable-library-only search and explicit allow-listed responses without file paths or user ids. The join link is in the URL and can appear in proxy logs; rotate it or end the party when done.
- **Artwork Studio** (administrators only): uploads are validated and re-encoded with sharp within size and pixel limits; remote candidates are fetched server-side only, with SSRF validation of every resolved address and of every redirect hop, an 8 s deadline and a 15 MB cap. DNS rebinding between validation and connection remains a residual risk.

These are preflight-image measurements and source reviews, not independent scans of a deployed instance.

[Native preflight with scan reports](https://github.com/OxygenGS/kima-hub/actions/runs/46883739338) · [Published release](https://github.com/OxygenGS/kima-hub/releases/tag/v1.29.0)

## Historical: v1.28.2 — published 2 December 2026

The [exact-main native preflight](https://github.com/OxygenGS/kima-hub/actions/runs/46863212515) passed on source commit `35b902634c63216c7518706ace953f15952cf5c8`. The [explicit security-reviewed stable approval](https://github.com/OxygenGS/kima-hub/actions/runs/46865534137) and [Docker publication](https://github.com/OxygenGS/kima-hub/actions/runs/46865774277) succeeded. Both architectures are present in `ghcr.io/oxygengs/kima-hub:v1.28.2`.

| Native v1.28.2 preflight | Trivy HIGH | Trivy CRITICAL | HIGH/CRITICAL with scanner-listed fixes |
| :--- | ---: | ---: | ---: |
| linux/amd64 | 471 | 17 | 0 |
| linux/arm64 | 470 | 17 | 0 |

v1.28.2 resolves the fixable python-semver finding `CVE-2026-140095` (ReDoS in version parsing). Every Python BullMQ release pins semver 3.1.0, so the image installs semver 3.1.3 after BullMQ, asserts the version at build time and verifies it in the real-Redis BullMQ Worker test. The CRITICAL advisory list is unchanged from v1.28.0, including `CVE-2026-135736` in Debian FFmpeg; the reachability review below still applies. These are preflight-image measurements, not independent scans of a deployed instance.

[Native preflight with scan reports](https://github.com/OxygenGS/kima-hub/actions/runs/46863212515) · [Published release](https://github.com/OxygenGS/kima-hub/releases/tag/v1.28.2)

## Historical: v1.28.1 — published 2 December 2026

The [exact-main native preflight](https://github.com/OxygenGS/kima-hub/actions/runs/46765051805) passed on source commit `649352b076b6414310b110d3424989d530fdc049`. The [explicit security-reviewed stable approval](https://github.com/OxygenGS/kima-hub/actions/runs/46767937244) and [Docker publication](https://github.com/OxygenGS/kima-hub/actions/runs/46767989964) succeeded. Both architectures are present in `ghcr.io/oxygengs/kima-hub:v1.28.1`.

| Native v1.28.1 preflight | Trivy HIGH | Trivy CRITICAL | HIGH/CRITICAL with scanner-listed fixes |
| :--- | ---: | ---: | ---: |
| linux/amd64 | 472 | 17 | 0 |
| linux/arm64 | 471 | 17 | 0 |

The findings and the CRITICAL advisory list are identical to v1.28.0, including `CVE-2026-135736` in Debian FFmpeg; the reachability review below still applies. v1.28.1 changes only the Release Radar request and documentation; it adds no system packages. These are preflight-image measurements, not independent scans of a deployed instance.

[Native preflight with scan reports](https://github.com/OxygenGS/kima-hub/actions/runs/46765051805) · [Published release](https://github.com/OxygenGS/kima-hub/releases/tag/v1.28.1)

## Historical: v1.28.0 — published 1 December 2026

The [exact-main native preflight](https://github.com/OxygenGS/kima-hub/actions/runs/46746301939) passed on source commit `4b4c342195cba4a05758d3a24d4e1d3d891244c8`, including native AMD64/ARM64 builds, version/architecture checks, vulnerability policy and secret scans. The [explicit security-reviewed stable approval](https://github.com/OxygenGS/kima-hub/actions/runs/46749557028) and [Docker publication](https://github.com/OxygenGS/kima-hub/actions/runs/46749715826) succeeded. Both architectures are present in the versioned stable image `ghcr.io/oxygengs/kima-hub:v1.28.0`.

| Native v1.28.0 preflight | Trivy HIGH | Trivy CRITICAL | HIGH/CRITICAL with scanner-listed fixes |
| :--- | ---: | ---: | ---: |
| linux/amd64 | 472 | 17 | 0 |
| linux/arm64 | 471 | 17 | 0 |

The image's package set is unchanged from v1.27.0: the only image-level source change copies the DJ cue analyzer module, and the Debian FFmpeg package is `7:5.1.9-0+deb12u1` in both releases. The increase comes from newly published scanner advisories. The eight CRITICAL advisories listed for v1.27.0 remain. The nine new CRITICAL findings are one advisory, `CVE-2026-135736`, reported against `ffmpeg`, `libavcodec59`, `libavdevice59`, `libavfilter8`, `libavformat59`, `libavutil57`, `libpostproc56`, `libswresample4` and `libswscale6` (status `affected`, no fix reported). The same advisories also apply to the earlier v1.27.0 image.

**CVE-2026-135736 reachability review.** Public advisories describe a heap out-of-bounds write in FFmpeg's `deband` *video* filter (`vf_deband.c`), triggered when a `deband` filter instance receives a `coupling` command through `sendcmd` or `zmq`. It is fixed upstream in FFmpeg 9.1; Debian bookworm has not shipped that version. Kima runs FFmpeg in three places: the streaming transcode (`backend/src/services/audioStreaming.ts`), the waveform decoder (`backend/src/routes/library/waveform.ts`) and the audio analyzer (`services/audio-analyzer/analyzer.py`). Each uses a fixed, audio-only argument list without `-vf`, `-af`, `-filter_complex`, `sendcmd`, `zmq` or user-supplied filter options. A media file alone does not insert a `deband` filter, so this review found no path through which Kima instantiates or commands that filter. This is a source review, not proof of image safety: the vulnerable library remains installed, and other FFmpeg advisories are separate. Kima will move to a fixed FFmpeg when the base distribution provides one, rather than replacing the distribution package with an unreviewed build.

The repository dependency scan also blocked a fixable `cross-spawn` advisory (`CVE-2026-137199`) in development lockfiles; v1.28.0 resolves it with cross-spawn 7.1.2.

Neither a missing scanner-listed fix nor publication approval establishes safety or non-reachability. These are preflight-image measurements, not independent scans of a deployed instance.

[Native preflight with scan reports](https://github.com/OxygenGS/kima-hub/actions/runs/46746301939) · [Published release](https://github.com/OxygenGS/kima-hub/releases/tag/v1.28.0)

## Historical: v1.27.0 — published 24 November 2026

The [exact-main native preflight](https://github.com/OxygenGS/kima-hub/actions/runs/45379839167) passed on source commit `0a9d732726f3f4b66d83cdf16c6577e7e7dfe9a7`, including native AMD64/ARM64 builds, version/architecture checks, vulnerability policy and secret scans. The [explicit stable approval](https://github.com/OxygenGS/kima-hub/actions/runs/45384258511) and [Docker publication](https://github.com/OxygenGS/kima-hub/actions/runs/45384297510) succeeded. Both architectures are present in the versioned stable image `ghcr.io/oxygengs/kima-hub:v1.27.0`.

| Native v1.27.0 preflight | Trivy HIGH | Trivy CRITICAL | HIGH/CRITICAL with scanner-listed fixes |
| :--- | ---: | ---: | ---: |
| linux/amd64 | 391 | 8 | 0 |
| linux/arm64 | 390 | 8 | 0 |

The same eight critical advisories as v1.26.0 remain unresolved. Neither a missing scanner-listed fix nor publication approval establishes safety or non-reachability. Review untrusted media/network exposure, keep host/proxy components updated and maintain a verified cold backup. These are preflight-image measurements, not independent scans of a deployed instance.

[AMD64 scan report](https://github.com/OxygenGS/kima-hub/actions/runs/45379839167/artifacts/14913493463) · [ARM64 scan report](https://github.com/OxygenGS/kima-hub/actions/runs/45379839167/artifacts/14914562245) · [Recorded review](https://github.com/OxygenGS/kima-hub/pull/277#issuecomment-7129981510) · [Published release](https://github.com/OxygenGS/kima-hub/releases/tag/v1.27.0)

## Historical: v1.26.0 — published 18 November 2026

The [v1.26.0 exact-main native preflight](https://github.com/OxygenGS/kima-hub/actions/runs/44255014369) verified commit `3a1e0d84c12ed1e0e429bba4e7bb4bc3f4c0f4a7`, built native AMD64/ARM64 images and passed the configured architecture, source, vulnerability-policy and secret checks. [Explicit release approval](https://github.com/OxygenGS/kima-hub/actions/runs/44257548201) and [Docker publication](https://github.com/OxygenGS/kima-hub/actions/runs/44257591587) succeeded. The published image is `ghcr.io/oxygengs/kima-hub:v1.26.0`.

| Native v1.26.0 preflight | Trivy HIGH | Trivy CRITICAL | HIGH/CRITICAL with scanner-listed patched versions |
| :--- | ---: | ---: | ---: |
| linux/amd64 | **393** | **8** | **0** |
| linux/arm64 | **392** | **8** | **0** |

These are the same counts and eight CRITICAL advisory identifiers as v1.25.0. **They remain unresolved**: neither a missing scanner-listed patch nor a green release workflow proves a risk is not exploitable. Kima processes media and can be exposed to untrusted inputs; review network/media exposure and maintain a separately restorable cold `/data` backup before upgrading.

- [AMD64 Trivy evidence](https://github.com/OxygenGS/kima-hub/actions/runs/44255014369/artifacts/14405189464)
- [ARM64 Trivy evidence](https://github.com/OxygenGS/kima-hub/actions/runs/44255014369/artifacts/14405993333)
- [Recorded residual findings](https://github.com/OxygenGS/kima-hub/pull/269#issuecomment-6971795290) (not an acceptance statement)
- [Published v1.26.0 release](https://github.com/OxygenGS/kima-hub/releases/tag/v1.26.0)

These values reflect the *preflight build and its scanner database*, not an independently scanned live deployment.

## Historical: v1.25.0 — published 16 November 2026

The [exact-main v1.25.0 native preflight](https://github.com/OxygenGS/kima-hub/actions/runs/43942681293) verified `main` source `0bda03e90ac12260b0f9307c799f2fc3a96a44a2`, built separate AMD64/ARM64 images, confirmed their architecture and revision labels, and passed configured secret and fixable-vulnerability checks without publishing. [Explicit approved stable publication](https://github.com/OxygenGS/kima-hub/actions/runs/43945776519) preceded the [successful native multi-architecture Docker publication](https://github.com/OxygenGS/kima-hub/actions/runs/43945829307). The previously published v1.25.0 image is `ghcr.io/oxygengs/kima-hub:v1.25.0`.

| Native v1.25.0 preflight image | Trivy HIGH | Trivy CRITICAL | HIGH/CRITICAL with scanner-listed patched versions |
| :--- | ---: | ---: | ---: |
| linux/amd64 | **393** | **8** | **0** |
| linux/arm64 | **392** | **8** | **0** |

Relative to the v1.24.1 preflight, the HIGH count increased by 62 per architecture while CRITICAL remained at eight. The change is dominated by seven newly listed FFmpeg vulnerabilities distributed over nine FFmpeg packages; the affected installed FFmpeg version did not change between these builds. This is not a declaration of exploitability or safety: media-processing code may handle untrusted input, so the vulnerabilities require exposure-aware review.

**Eight CRITICAL advisories remain unresolved:** `CVE-2023-45853`, `CVE-2023-6879`, `CVE-2025-47917`, `CVE-2025-7458`, `CVE-2026-34873`, `CVE-2026-34875`, `CVE-2026-58016` and `CVE-2026-6653`. No fixed package version was explicitly listed in the Trivy output. Do not assume these vulnerabilities cannot be exploited just because an automated gate passed.

- [AMD64 Trivy evidence](https://github.com/OxygenGS/kima-hub/actions/runs/43942681293/artifacts/14265201415)
- [ARM64 Trivy evidence](https://github.com/OxygenGS/kima-hub/actions/runs/43942681293/artifacts/14263234002)
- [Recorded residual-risk review](https://github.com/OxygenGS/kima-hub/pull/261#issuecomment-6927678235)
- [Published GitHub Release v1.25.0](https://github.com/OxygenGS/kima-hub/releases/tag/v1.25.0)

These figures are from the *build-only preflight images* and that scanner database snapshot, not independent post-publication registry or live-host scans. Apply host/proxy updates, restrict public exposure, protect secrets and maintain a separately restorable cold backup of `/data`.

## Historical: v1.24.1 — published 14 November 2026

The [v1.24.1 native preflight](https://github.com/OxygenGS/kima-hub/actions/runs/43631175191) validated exact `main` source SHA `94999192731eda338c6eb9c154982a6f1a9c8b68`. Native AMD64 and ARM64 builds passed the configured architecture, revision-label, secrets and fixable-vulnerability gates **without publishing an image**. [Explicit stable approval](https://github.com/OxygenGS/kima-hub/actions/runs/43634518503) preceded the [successful native multi-architecture publication](https://github.com/OxygenGS/kima-hub/actions/runs/43634534788). The current published image is `ghcr.io/oxygengs/kima-hub:v1.24.1`.

| Native v1.24.1 preflight image | Trivy HIGH | Trivy CRITICAL | HIGH/CRITICAL with scanner-listed patched versions |
| :--- | ---: | ---: | ---: |
| linux/amd64 | 331 | 8 | 0 |
| linux/arm64 | 330 | 8 | 0 |

**Remaining security risk:** The same eight CRITICAL advisories listed below for v1.24.0 remain present, and no fixed versions were listed by this scanner database. No assertion about code-path reachability, image safety or exploitability follows from a green workflow. In comparison with v1.24.0, the four extra HIGH findings per architecture are four packages of the **same additional advisory `CVE-2025-6020`** in the PAM family (`libpam-modules`, `libpam-modules-bin`, `libpam-runtime`, `libpam0g`), all reported at `1.5.2-6+deb12u2` with no scanner-listed fix. Package versions were unchanged across the compared preflight images. The advisory concerns potential local privilege escalation through `pam_namespace`; actual applicability to Kima's runtime has not been demonstrated and must not be assumed safe.

- [AMD64 preflight evidence](https://github.com/OxygenGS/kima-hub/actions/runs/43631175191/artifacts/14129125573)
- [ARM64 preflight evidence](https://github.com/OxygenGS/kima-hub/actions/runs/43631175191/artifacts/14128816349)
- [Documented residual-risk review](https://github.com/OxygenGS/kima-hub/pull/254#issuecomment-6883258321)
- [Published GitHub Release v1.24.1](https://github.com/OxygenGS/kima-hub/releases/tag/v1.24.1)

Preflight values are snapshots of **build-only images**, not post-publication registry scans or proof of safety on a particular user's Docker host. Keep network access restricted, patch the host and proxy, protect credentials and verify independently restorable `/data` backups. Reassess base image and potentially unused PAM/legacy dependencies in future releases.

## Historical: v1.24.0 — published 13 November 2026

The [v1.24.0 native preflight](https://github.com/OxygenGS/kima-hub/actions/runs/43513883835) verified exact `main` source SHA `8f4402d0c1c25adbbc6edfe4afb8d97f9d75aa67`. Native AMD64 and ARM64 AIO images built successfully and passed configured architecture, source revision, secret and fixable-vulnerability gates. The [explicit release approval](https://github.com/OxygenGS/kima-hub/actions/runs/43517341212) preceded the [successful native multi-architecture Docker publication](https://github.com/OxygenGS/kima-hub/actions/runs/43517365837). The published stable tag is `ghcr.io/oxygengs/kima-hub:v1.24.0`.

| Native v1.24.0 preflight image | Trivy HIGH | Trivy CRITICAL | HIGH/CRITICAL with scanner-listed patched versions |
| :--- | ---: | ---: | ---: |
| linux/amd64 | 327 | 8 | 0 |
| linux/arm64 | 326 | 8 | 0 |

**Unresolved security risk:** These results do **not** mean the published image is free of vulnerabilities or that the affected code is unreachable. The Trivy reports list no patched versions for the HIGH/CRITICAL issues; scanner availability is not proof that no remediation or upstream fix exists. The following eight CRITICAL advisory identifiers remain present on both architectures (same as the v1.23.0 preflight):

| Advisory | Reported package | Trivy status |
| :--- | :--- | :--- |
| CVE-2023-45853 | `zlib1g` | will_not_fix |
| CVE-2023-6879 | `libaom3` | affected |
| CVE-2025-47917 | `libmbedcrypto7` | end_of_life |
| CVE-2025-7458 | `libsqlite3-0` | affected |
| CVE-2026-34873 | `libmbedcrypto7` | affected |
| CVE-2026-34875 | `libmbedcrypto7` | affected |
| CVE-2026-58016 | `libglib2.0-0` | fix_deferred |
| CVE-2026-6653 | `libxml2` | fix_deferred |

- [AMD64 vulnerability evidence](https://github.com/OxygenGS/kima-hub/actions/runs/43513883835/artifacts/14080463333)
- [ARM64 vulnerability evidence](https://github.com/OxygenGS/kima-hub/actions/runs/43513883835/artifacts/14079963241)
- [Recorded advisory and exposure review](https://github.com/OxygenGS/kima-hub/pull/250#issuecomment-6866100706)
- [Published GitHub Release v1.24.0](https://github.com/OxygenGS/kima-hub/releases/tag/v1.24.0)

These counts describe the preflight images and that scanner database snapshot, not an independent re-scan of every deployed registry digest. Restrict network access, protect application secrets, patch the host and reverse proxy, and maintain a verified separately restorable `/data` backup.

## Historical: v1.23.0 — published 13 November 2026

The [v1.23.0 native preflight](https://github.com/OxygenGS/kima-hub/actions/runs/43441027590) verified the exact `main` source commit `7357993d70bfe4c51eca4e5f54cb813a31c17f8a`, native AMD64/ARM64 image architecture and revision labels, the configured secret scan and the vulnerability gate. [Explicit release approval](https://github.com/OxygenGS/kima-hub/actions/runs/43444147613) preceded the [successful multi-architecture Docker publication](https://github.com/OxygenGS/kima-hub/actions/runs/43444182159). The stable image is `ghcr.io/oxygengs/kima-hub:v1.23.0`.

| Native v1.23.0 preflight image | Trivy HIGH | Trivy CRITICAL | HIGH/CRITICAL with scanner-listed patched versions |
| :--- | ---: | ---: | ---: |
| linux/amd64 | 327 | 8 | 0 |
| linux/arm64 | 326 | 8 | 0 |

**Known residual risk:** These are unresolved scanner findings, not a declaration of safety. The preflight found no explicitly listed patched versions for the HIGH/CRITICAL advisories. That does not establish that a vulnerable package cannot be exploited or that a fix is unavailable elsewhere. The same eight CRITICAL advisories observed in v1.22.0 remain:

| Advisory | Package | Trivy status |
| :--- | :--- | :--- |
| CVE-2023-45853 | `zlib1g` | will_not_fix |
| CVE-2023-6879 | `libaom3` | affected |
| CVE-2025-47917 | `libmbedcrypto7` | end_of_life |
| CVE-2025-7458 | `libsqlite3-0` | affected |
| CVE-2026-34873 | `libmbedcrypto7` | affected |
| CVE-2026-34875 | `libmbedcrypto7` | affected |
| CVE-2026-58016 | `libglib2.0-0` | fix_deferred |
| CVE-2026-6653 | `libxml2` | fix_deferred |

- [AMD64 exact-source scan artifact](https://github.com/OxygenGS/kima-hub/actions/runs/43441027590/artifacts/14047546020)
- [ARM64 exact-source scan artifact](https://github.com/OxygenGS/kima-hub/actions/runs/43441027590/artifacts/14046810977)
- [Published v1.23.0 release](https://github.com/OxygenGS/kima-hub/releases/tag/v1.23.0)

The counts above describe the native *preflight images*, not an independent post-publication registry digest scan or an operator's runtime exposure. Kima includes media processing and network-facing components; restrict remote exposure, patch the host and proxy, protect credentials, and maintain a separately restorable `/data` backup. Future releases should revisit the vendor advisories.

## Historical: v1.22.0 — published 13 November 2026

The [v1.22.0 native preflight](https://github.com/OxygenGS/kima-hub/actions/runs/43379684353)
verified source commit `64b7fbfa4839bcec89f160dc43103fe2887bc979`.
The exact-source native AMD64/ARM64 builds, architecture labels, image
vulnerability scans and configured secret scans all passed. The
[explicit security approval](https://github.com/OxygenGS/kima-hub/actions/runs/43391025604)
and [stable Docker publication](https://github.com/OxygenGS/kima-hub/actions/runs/43391050043)
also succeeded, with both architectures verified in the final OCI index.

| Native v1.22.0 preflight image | Trivy HIGH | Trivy CRITICAL | HIGH/CRITICAL with scanner-listed patched versions |
| :--- | ---: | ---: | ---: |
| linux/amd64 | 327 | 8 | 0 |
| linux/arm64 | 326 | 8 | 0 |

**These are unresolved findings, not a declaration of safety.** Trivy reported
no explicit patched versions for these HIGH/CRITICAL findings. This is not
proof that mitigations are impossible, that the issues are unexploitable,
or that affected libraries are unreachable. Both images passed the configured
secret scan and the automatic fixable-vulnerability gate. Media decoders,
system libraries and services processing untrusted input require exposure-aware
review.

The eight CRITICAL advisories on both architectures are:

| Advisory | Package | Scanner status |
| :--- | :--- | :--- |
| CVE-2023-45853 | `zlib1g` | will_not_fix |
| CVE-2023-6879 | `libaom3` | affected |
| CVE-2025-47917 | `libmbedcrypto7` | end_of_life |
| CVE-2025-7458 | `libsqlite3-0` | affected |
| CVE-2026-34873 | `libmbedcrypto7` | affected |
| CVE-2026-34875 | `libmbedcrypto7` | affected |
| CVE-2026-58016 | `libglib2.0-0` | fix_deferred |
| CVE-2026-6653 | `libxml2` | fix_deferred |

- [AMD64 preflight scan artifact](https://github.com/OxygenGS/kima-hub/actions/runs/43379684353/artifacts/14016721925)
- [ARM64 preflight scan artifact](https://github.com/OxygenGS/kima-hub/actions/runs/43379684353/artifacts/14016114315)
- [Published v1.22.0 release](https://github.com/OxygenGS/kima-hub/releases/tag/v1.22.0): `ghcr.io/oxygengs/kima-hub:v1.22.0`.

These counts describe preflight images and one scanner database snapshot,
not a separate, refreshed post-publication registry scan or a guarantee for
a deployed host. The retired external importer code remains absent in v1.22.0;
existing music and historical database records are preserved. Operators must
verify a complete `/data` backup, preserve the correct `/music` mount and
review network exposure before updating.

## Historical: v1.21.0 — published 12 November 2026

The prior [v1.21.0 native preflight](https://github.com/OxygenGS/kima-hub/actions/runs/43303576669)
and [stable publisher](https://github.com/OxygenGS/kima-hub/actions/runs/43306092748)
passed. It reported the same 327/326 HIGH and 8 CRITICAL advisory counts
with no scanner-listed patched versions. See [v1.21.0](https://github.com/OxygenGS/kima-hub/releases/tag/v1.21.0)
and the retained GitHub Action evidence for the historical snapshot.

## Historical: v1.20.0 — published 12 November 2026

This release introduced experimental Downtify importing and optional Lidarr
handoff; those application features were retired in v1.21.0. Historical
database migrations and already imported music are preserved.
[Release archive](https://github.com/OxygenGS/kima-hub/releases/tag/v1.20.0).

## Historical: v1.19.0 — published 7 November 2026

The [v1.19.0 native preflight](https://github.com/OxygenGS/kima-hub/actions/runs/42394711879)
passed on the **exact published source commit**
`c99605cbb4946a0aee38ea153263732b29eb72cb`, using independent
native AMD64 and ARM64 builds. It verified architecture and revision,
scanned for known vulnerabilities and embedded secrets, and retained
architecture-specific scan evidence. The preflight did **not** push any image.
The separate [stable approval](https://github.com/OxygenGS/kima-hub/actions/runs/42397547487)
and [Docker publication](https://github.com/OxygenGS/kima-hub/actions/runs/42397561696)
both succeeded, publishing [v1.19.0](https://github.com/OxygenGS/kima-hub/releases/tag/v1.19.0)
with both native architectures.

| v1.19.0 native preflight image | Trivy HIGH | Trivy CRITICAL | HIGH/CRITICAL with scanner-listed patched versions |
| :--- | ---: | ---: | ---: |
| linux/amd64 | 266 | 8 | 0 |
| linux/arm64 | 265 | 8 | 0 |

**Eight CRITICAL advisories remain unresolved in the scanner report on each
architecture**, with **no listed patched version**. They match the advisories
reported for v1.18.0 and are reproduced in the table below. An identical
advisory count is **not** a security clearance: severity and exploitability
depend on the reachable components, vendor backports, deployed configuration
and new upstream information.

- [AMD64 retained scan evidence](https://github.com/OxygenGS/kima-hub/actions/runs/42394711879/artifacts/13583039330)
- [ARM64 retained scan evidence](https://github.com/OxygenGS/kima-hub/actions/runs/42394711879/artifacts/13583208284)
- The native release jobs also ran checks for secrets embedded in the assembled images and verified that both architectures were present in the published manifest.
- Package advisories with no reported fix are **not presumed safe**; Kima bundles media decoders, PostgreSQL, Redis and audio analysis libraries that need exposure-aware assessment.
- The numbers above describe the **preflight images and one Trivy database snapshot**, not an independently refreshed scan of every production installation or the later registry digest. Review the actual deployed image and network boundaries.

### Known critical advisories in the v1.19.0 preflight

| Advisory | Package | Trivy status | Patched version reported |
| :--- | :--- | :--- | :--- |
| CVE-2023-45853 | `zlib1g` | will_not_fix | No |
| CVE-2023-6879 | `libaom3` | affected | No |
| CVE-2025-47917 | `libmbedcrypto7` | end_of_life | No |
| CVE-2025-7458 | `libsqlite3-0` | affected | No |
| CVE-2026-34873 | `libmbedcrypto7` | affected | No |
| CVE-2026-34875 | `libmbedcrypto7` | affected | No |
| CVE-2026-58016 | `libglib2.0-0` | fix_deferred | No |
| CVE-2026-6653 | `libxml2` | fix_deferred | No |

The published image is `ghcr.io/oxygengs/kima-hub:v1.19.0`.
Publication does not remotely update running containers. Review host security
and take a complete independently restorable pre-upgrade `/data` backup,
particularly because the release adds an additive Downtify pairing migration.

## Historical: v1.18.0 — published November 6, 2026

The [v1.18.0 native release preflight](https://github.com/OxygenGS/kima-hub/actions/runs/42180411701)
completed successfully on the **exact released source commit**
`26eaa57b0eb284590b6f7d24d7cd9a622c7bff07`. It built the All-in-One
image independently on AMD64 and ARM64, checked image architecture and revision,
and ran Trivy vulnerability and secret scans. The preflight itself **did not
publish**. A separate [stable approval](https://github.com/OxygenGS/kima-hub/actions/runs/42182732220)
and [Docker publication](https://github.com/OxygenGS/kima-hub/actions/runs/42182749230)
then completed successfully for
[the v1.18.0 GitHub release](https://github.com/OxygenGS/kima-hub/releases/tag/v1.18.0).

| Scanned native AIO preflight image | Trivy HIGH | Trivy CRITICAL | HIGH/CRITICAL with scanner-listed patched versions |
| :--- | ---: | ---: | ---: |
| linux/amd64 | 266 | 8 | 0 |
| linux/arm64 | 265 | 8 | 0 |

The eight CRITICAL advisories are the same ones recorded in the historical
v1.16.0 report below:

| Advisory | Package | Scanner-reported status |
| :--- | :--- | :--- |
| CVE-2023-45853 | `zlib1g` | will_not_fix |
| CVE-2023-6879 | `libaom3` | affected |
| CVE-2025-47917 | `libmbedcrypto7` | end_of_life |
| CVE-2025-7458 | `libsqlite3-0` | affected |
| CVE-2026-34873 | `libmbedcrypto7` | affected |
| CVE-2026-34875 | `libmbedcrypto7` | affected |
| CVE-2026-58016 | `libglib2.0-0` | fix_deferred |
| CVE-2026-6653 | `libxml2` | fix_deferred |

**No scanner-listed patched version does not mean these findings are safe,
unreachable or unimportant.** Counts reflect the release preflight images
and a specific Trivy database snapshot; registry publication rebuilt and
separately verified both native image variants. The packaged source may
still include vulnerable media, database or other dependencies. Operators
must assess exposure for their own installations and keep the host and proxy
secured.

- [AMD64 preflight artifacts](https://github.com/OxygenGS/kima-hub/actions/runs/42180411701/artifacts/13486045578)
- [ARM64 preflight artifacts](https://github.com/OxygenGS/kima-hub/actions/runs/42180411701/artifacts/13485597438)
- Published multi-arch image: `ghcr.io/oxygengs/kima-hub:v1.18.0`. The
  [Docker publication workflow](https://github.com/OxygenGS/kima-hub/actions/runs/42182749230)
  verified both native architectures and reported the registry manifest
  `sha256:9a39cbd61db7709f4bd5ab629ec88728e3f91aa9c0013ac31e973c3a4ba5fa33`.
- The preflight's configured image secret scan passed. It is not a guarantee
  that all paths, future data or externally provided credentials are safe.

## Historical: v1.16.0 — native image preflight

The [v1.16.0 native preflight](https://github.com/OxygenGS/kima-hub/actions/runs/41067045144) completed on **October 30, 2026** using the exact merged `main` commit `46b0dba68a28d5ebc47e8085d617e431b86723cb`. It built the application independently on AMD64 and ARM64, ran vulnerability and secret checks, and **did not publish an image**.

| Scanned native AIO image | Trivy HIGH | Trivy CRITICAL | HIGH/CRITICAL with scanner-listed patched versions |
| :--- | ---: | ---: | ---: |
| linux/amd64 | 270 | 8 | 0 |
| linux/arm64 | 269 | 8 | 0 |

The eight CRITICAL advisories reported on each architecture were:

| Advisory | Reported package | Scanner-reported status |
| :--- | :--- | :--- |
| CVE-2023-45853 | `zlib1g` | will_not_fix |
| CVE-2023-6879 | `libaom3` | affected |
| CVE-2025-47917 | `libmbedcrypto7` | end_of_life |
| CVE-2025-7458 | `libsqlite3-0` | affected |
| CVE-2026-34873 | `libmbedcrypto7` | affected |
| CVE-2026-34875 | `libmbedcrypto7` | affected |
| CVE-2026-58016 | `libglib2.0-0` | fix_deferred |
| CVE-2026-6653 | `libxml2` | fix_deferred |

The preflight reports **no explicitly scanner-listed fixed version** for these advisories. This does **not** establish that they are harmless, unreachable, resolved or impossible to patch. Some affected packages are used by bundled media processing, database or other system software. Removing packages without examining runtime dependencies can break playback, indexing or startup.

Trivy's image secret scan found no findings under its configured rules and exclusions. That result is limited to the scan scope and does not replace protecting application-generated secrets in `/data`.

### Source validation and publication

The release was published only after an explicit security-reviewed approval:

- [Native AMD64/ARM64 preflight and retained scan artifacts](https://github.com/OxygenGS/kima-hub/actions/runs/41067045144)
- [Approved stable-release gate](https://github.com/OxygenGS/kima-hub/actions/runs/41072247107)
- [Docker publication workflow](https://github.com/OxygenGS/kima-hub/actions/runs/41072280580)
- [v1.16.0 GitHub Release](https://github.com/OxygenGS/kima-hub/releases/tag/v1.16.0)

The published multi-architecture registry image is a **separate build artifact**. The figures above describe the native **preflight** images, not an independent post-publication vulnerability audit of every registry digest. Verify the exact released tag/digest when assessing your deployment.

## Runtime and deployment boundaries

The application backend and bundled audio analysis services run under separate non-root identities with reduced capabilities. Bootstrap and supervisor operations still require elevated privileges; these controls are not a replacement for host hardening. CI does not validate the particular ACLs, network exposure, storage permissions or GPU setup of your installation.

Before exposing an instance:

- Keep the Docker host, operating system and reverse proxy patched; restrict access to the web/API port `3030` and use HTTPS for remote connections.
- Use explicit version tags or immutable image digests instead of an implicitly moving `:latest` reference.
- Protect API keys and all application data in `/data`, including secrets. Create a complete pre-upgrade backup and verify a separate restore.
- Review scanner advisories against the actual packages and functions in use; track fixes and reassess residual risk before subsequent upgrades.

Earlier release preflight reports and security evidence remain available in [GitHub Actions history](https://github.com/OxygenGS/kima-hub/actions/workflows/v112-native-preflight.yml) and the [release history](../CHANGELOG.md). Previous snapshot counts are not treated as current-release findings here.

[General security guidance](security.md) · [Safe updates](safe-aio-updates.md) · [Configuration](configuration.md) · [Responsible disclosure](../SECURITY.md)
