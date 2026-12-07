# The client contract

What the installed apps (Android, desktop) may rely on in the answers of a Kima Hub server.

The apps are released separately from the server and stay installed for a long time. A server update must
never break an app that is already on someone's phone, and an app update must keep working with a server
that has not been updated yet. This folder is how both sides check that, by machine, on every change.

## What is here

| Path | What it is |
| --- | --- |
| `contract.json` | The list of answers in the contract, with the server's API level. |
| `fixtures/` | One real example per answer: the request, the status and the body (or, for audio and pictures, the headers). |
| `schemas/` | The same answers as JSON Schema, for readers and tools. |

Everything in this folder is **generated**. Do not edit it by hand. The source is the set of schemas in
`backend/src/contracts/`, and the backend test in `backend/src/contracts/__tests__/` that calls the real
routes on a real database with a small fixed library.

## How it guards the apps

1. The backend test calls each route and holds the answer against its schema. If the server stops sending
   a field the contract names, or changes its type, the test fails.
2. The test compares each answer with the example in `fixtures/`. Any difference fails, so a change to
   the contract is always visible as a changed file in the pull request.
3. The Android unit tests parse the files in `fixtures/` with the app's own models. A change the app
   cannot read fails the Android build in the same pull request.

## Rules

- **A schema lists only what an app may use.** The server sends more fields than the contract names.
  Apps ignore fields they do not know, and never fail on one.
- **The contract only grows.** A field in the contract keeps its name, type and meaning. New fields may be
  added at any time. A field is never removed, renamed, made optional, or given a wider type.
- **New abilities raise the API level.** `apiLevel` in `GET /api/client/info` is a whole number that goes
  up by one whenever an app could want to ask "can this server do X yet?". Every answer records the
  level that introduced it (`since`). Apps compare levels, never version numbers.
- **Open values stay open.** Where a text field has a known set of values today (an album's
  `primaryType`, the `reason` a play was not counted), an app treats a value it does not know as the
  documented fallback. Fields that are a closed set say so in their schema (`enum`).
- **Dates** are ISO 8601 in UTC. In the fixtures every date reads `2026-01-01T12:00:00.000Z`, and keys,
  tokens and generated ids are replaced by placeholders, so the files are the same on every run.

## Changing the contract

Adding a field or an answer:

1. Add it to the schema in `backend/src/contracts/` (and, for a new answer, an entry in the list there
   and a test next to the others).
2. In `backend/`, run `npm run contract:update`. It needs the same test database as the other backend
   tests.
3. Commit the changed files in this folder together with the server change.

The update refuses to drop or change something the contract already promises. That is on purpose: the
fix is nearly always to add a new field next to the old one. Only when every supported app version is
known not to read the old field may it go, by running the update once with `ALLOW_CONTRACT_BREAK=1`, and
saying so in the pull request.
