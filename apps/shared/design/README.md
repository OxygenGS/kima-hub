# Design tokens

The apps look like the web app because they read the same values. `frontend/app/globals.css` is
the single source; nothing here is designed separately.

| File | What it is |
| --- | --- |
| `tokens.mjs` | Reads the colours, corner radii and motion values out of the web stylesheet |
| `tokens.json` | The result. Generated: do not edit |
| `compose-theme.mjs` | Turns `tokens.json` into the Kotlin file the Android theme is built on |

After a change to the web stylesheet:

```sh
node apps/shared/design/tokens.mjs
```

and commit `tokens.json`. CI fails when it is out of date, so a change to the web look is never
silently missing from the apps.

To give the apps another value from the stylesheet, add a line to the lists at the top of
`tokens.mjs`. The reader understands hex colours, `rgb()` with an alpha, and lengths in `rem` or
`px`, and refuses anything else rather than guess.

The accent colour and the backgrounds are defaults. An instance owner can change them under
Settings → Branding, and the apps apply the instance's own values at runtime, as the web app does.
