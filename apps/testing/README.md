# A throwaway Kima for app tests

App tests need a real server: one that starts empty, holds a small known library, and can be
thrown away. This folder makes one. Its music is generated tones; there is no real music in it.

| File | What it does |
| --- | --- |
| `library.mjs` | Generates the library: 2 artists, 3 albums, 8 tracks, FLAC and MP3, with tags and covers. Needs `ffmpeg` |
| `compose.yml` | Starts the server image with that library, reachable only from this machine, on port 3140 |
| `seed.mjs` | Prepares the empty server through its own API: an administrator, a second account, a library scan |

```sh
node apps/testing/library.mjs apps/testing/.library
docker compose -f apps/testing/compose.yml up -d --wait
node apps/testing/seed.mjs
# ... run tests against http://127.0.0.1:3140 ...
docker compose -f apps/testing/compose.yml down -v
```

`KIMA_IMAGE` chooses the server under test. Without it the latest published image is used; CI
builds the image from the same commit and passes that.

The two accounts are `test-admin` and `test-listener`. Their passwords are in `seed.mjs`: they are
public test values, which is why the server only listens on the loopback address and why the seed
refuses a server that already has accounts. Never point any of this at a real server or a real
music folder.
