# Calendar plugin for TRMNL

Shows the coming events of one or more ICS calendars (Google, iCloud, Outlook, Nextcloud, ...) as days in columns, on every TRMNL layout and screen size.

![screenshot](sample.jpg)

## Pick a strategy

All three draw the same screens from the same code in `core/`.

| | Who downloads the calendar | You run | Upload |
|---|---|---|---|
| **Serverless** (recommended) | TRMNL, in `src/transform.js` | nothing | `dist/serverless` |
| **Polling** | your server; TRMNL asks it for JSON | a small web server TRMNL can reach | `dist/polling` |
| **Webhook** | your computer, which posts to TRMNL | a scheduled command | `dist/webhook` |

Use Polling or Webhook when TRMNL cannot reach the calendar, or should not be given its secret link.

**Why not JavaScript on the page (strategy "None")?** The browser that draws the screen may only read another site's file if that site allows it (CORS), and Google Calendar does not. A TRMNL serverless transform has no such rule. TRMNL runs transforms for Polling and Webhook plugins only, so the serverless plugin is a Polling plugin with an empty URL.

### Serverless

Upload it, then paste the ICS link into the plugin's settings. TRMNL allows 5 seconds and 128 MB: a 670 kB calendar with 1,900 events takes about 0.5 seconds and 109 MB.

### Polling

```sh
docker build -f server/Dockerfile -t trmnl-calendar-server .
docker run -p 5000:5000 -v "$PWD/.env:/env:ro" trmnl-calendar-server node --env-file=/env server/index.js server
```

It answers `GET /calendar` with `Authorization: Bearer <AUTH_KEY>`. Enter the address and the key in the plugin's settings.

### Webhook

```sh
docker run --rm -v "$PWD/.env:/env:ro" trmnl-calendar-server node --env-file=/env server/index.js webhook
```

Add `--dry-run` to print the data without posting. TRMNL takes 5 kB, or 10 kB with TRMNL+, and says which only when it refuses a post. So 10 kB is tried first, then again at the limit TRMNL names. That limit is stored with the data and checked again after a week, so an upgrade to TRMNL+ is noticed by itself. The furthest events are left out to fit. It takes 12 posts an hour (30 with TRMNL+), so every 15 minutes is often enough.

### `.env` for the server and the webhook

```sh
cp .env.sample .env
```

Replace every `REPLACE_ME`; neither one starts until the settings it needs are filled in. The sample explains each setting and lists the optional ones.

## Development

Only Docker is needed. Everything stays in this folder.

```sh
scripts/setup.sh              # bin/trmnlp and the JS packages
scripts/node.sh npm test      # calendar rules, JSON, server and webhook
scripts/screenshots.sh        # draws every test calendar; look at report/*.png
scripts/screenshots.sh layouts     # one group only
TRMNL_ICS_URL=https://... scripts/serve.sh   # live preview on http://localhost:4567
```

- `core/`: reads ICS and builds the data. `npm run build` bundles it into `src/transform.js`; commit the result.
- `src/`: the markup, on TRMNL Framework 3.x with its TRMNL font bundle, and the serverless plugin's settings.
- `core/names.js`: day and month names and date patterns from Unicode CLDR, the locale database inside Node. TRMNL's Node knows English only, so the build puts the listed languages into the bundle. Add one to `BUNDLED_LOCALES`.
- `plugins/`: settings of the polling and webhook plugins.
- `test/scenarios.js`: the generated calendars. A new one is drawn by the screenshot tests as well.

To upload, run `scripts/node.sh npm run build`, then in `dist/<strategy>`: `../../bin/trmnlp login` once, and `../../bin/trmnlp push`. That creates a new plugin.

To update plugins you already have, give their ids before building:

```sh
cp .env.dev.sample .env.dev
```
