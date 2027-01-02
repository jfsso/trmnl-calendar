# Multi-column Calendar plugin for TRMNL

Shows the coming events of one or more ICS calendars (Google, iCloud, Outlook, Nextcloud, ...) as days in columns, on every TRMNL layout and screen size.

<table>
  <tr>
    <td width="50%"><img src="docs/full-medium-compact.png" alt="Full, medium text, compact spacing (the defaults)"><br><sub>Full, medium text, compact spacing (the defaults)</sub></td>
    <td width="50%"><img src="docs/full-small-compact.png" alt="Full, small text, compact spacing"><br><sub>Full, small text, compact spacing</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/full-large-normal.png" alt="Full, large text, normal spacing"><br><sub>Full, large text, normal spacing</sub></td>
    <td width="50%"><img src="docs/full-medium-relaxed.png" alt="Full, medium text, relaxed spacing"><br><sub>Full, medium text, relaxed spacing</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/half-horizontal.png" alt="Half horizontal: medium compact, and small normal"><br><sub>Half horizontal: medium compact, and small normal</sub></td>
    <td width="50%"><img src="docs/half-vertical-quadrants.png" alt="Half vertical, medium normal; quadrants, small compact and medium compact"><br><sub>Half vertical, medium normal; quadrants, small compact and medium compact</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/full-japanese.png" alt="Japanese, medium text, normal spacing"><br><sub>Japanese, medium text, normal spacing</sub></td>
    <td width="50%"><img src="docs/full-dark.png" alt="Dark mode, small text, normal spacing"><br><sub>Dark mode, small text, normal spacing</sub></td>
  </tr>
</table>

## AI warning

The code, the tests and the documentation, this README included, are almost completely written by Claude (Opus 5.6). I decide what it does, review the changes and use it on my own TRMNL, but you've been warned. If projects using AI make you scared, please skip this one.

## Pick a strategy

All three draw the same screens.

| | Who downloads the calendar | You run |
|---|---|---|
| [**Serverless**](#serverless) (recommended) | TRMNL | nothing |
| [**Polling**](#polling) | your server; TRMNL asks it for the events | a small web server TRMNL can reach |
| [**Webhook**](#webhook) | your computer, which posts the events to TRMNL | a scheduled command |

Use Polling or Webhook when TRMNL cannot reach the calendar, or should not be given its secret link. Webhook needs no address of your own on the internet.

## Deploy

You need:

- [Docker](https://docs.docker.com/get-docker/), Git, Bash and Make. On Windows, use WSL.
- A TRMNL device with the [Developer edition](https://help.trmnl.com/en/articles/12410549-developer-edition), or a BYOD license, for private plugins and the API key.
- [trmnlp](https://github.com/usetrmnl/trmnlp), TRMNL's tool for uploading plugins. If it is not on your `PATH`, `make setup` puts a copy in `bin/`, which runs through Docker. A copy in `bin/` is used first.
- The ICS link of your calendar. In Google Calendar: the calendar's settings, *Integrate calendar*, *Secret address in iCal format*. Anyone with this link can read the calendar.

### 1. Upload the plugin

```sh
git clone https://github.com/jfsso/trmnl-calendar.git
cd trmnl-calendar
make setup
make deploy STRATEGY=serverless PLUGIN_ID=new     # or polling, or webhook
```

The first time, it asks for an API key. Create one in [your TRMNL account](https://trmnl.com/account), under *Account API keys*, and allow it `read`, `content` and `profile`.

`PLUGIN_ID=new` makes a new plugin and prints its address, `https://trmnl.com/plugin_settings/<number>/edit`. Open it for the next step. To upload to a plugin you already have, give its number instead: `PLUGIN_ID=<number>`.

The new number is saved in `.env.dev`, so you can leave `PLUGIN_ID` out from then on. You can also fill in that file yourself: `cp .env.dev.sample .env.dev`.

### 2. Set up your strategy

#### Serverless

In the plugin's settings on TRMNL, paste the ICS link into **Calendar ICS URLs** (one per line for several calendars) and save. The other fields are optional.

#### Polling

1. Fill in `.env`; see [Settings in `.env`](#settings-in-env). This strategy needs `TRMNL_ICS_URL`, `TRMNL_TZ` and `AUTH_KEY`.

2. Start the server. It listens on this computer only; `PORT=` picks another port than 5000.

   ```sh
   make server
   ```

3. Check it. This prints the events as JSON:

   ```sh
   curl -H "Authorization: Bearer <your AUTH_KEY>" http://localhost:5000/calendar
   ```

4. Give it a public HTTPS address, with a reverse proxy (such as Caddy or nginx) or a tunnel to it. TRMNL has to reach it from the internet.

5. In the plugin's settings on TRMNL, set **Server URL** to that address with `/calendar` at the end, and **Auth Key** to your `AUTH_KEY`. Save.

After a change to `.env`, run `make server` again. `make server-stop` stops it.

#### Webhook

1. In the plugin's settings on TRMNL, copy the **Webhook URL**.

2. Fill in `.env`; see [Settings in `.env`](#settings-in-env). This strategy needs `TRMNL_ICS_URL`, `TRMNL_TZ` and `TRMNL_WEBHOOK_URL`.

3. Look at the data first, then post it:

   ```sh
   make webhook DRY=1     # only prints it
   make webhook
   ```

4. Post it regularly. For every 15 minutes, add this line with `crontab -e`, with the full path of your folder:

   ```
   */15 * * * * docker run --rm -v "/path/to/trmnl-calendar/.env:/env:ro" trmnl-calendar-server node --env-file=/env server/index.js webhook
   ```

TRMNL takes 12 posts an hour, or 30 with TRMNL+.

### 3. Show it on your device

Add the plugin to your device's [playlist](https://trmnl.com/playlists). For Serverless and Polling, **Force Refresh** in the plugin's settings draws it right away. For Webhook, run `make webhook` again.

### Settings in `.env`

For Polling and Webhook only; the serverless plugin has these as fields on TRMNL.

```sh
cp .env.sample .env
```

Replace every `REPLACE_ME` your strategy needs; it does not start until then. The sample explains each setting and lists the optional ones, such as the title, language, text size and spacing.

### Update

```sh
git pull
make deploy STRATEGY=serverless     # or polling, or webhook; PLUGIN_ID=<number> if it is not in .env.dev
make server                         # Polling only
make webhook                        # Webhook only
```

An upload keeps the values in the plugin's fields, but sets its name and refresh interval back to those in the files. For a name of your own, add `PLUGIN_NAME="My calendar"`, or set `TRMNL_NAME_...` in `.env.dev`.

## How it works

All three draw the same screens from the same code in `core/`.

- **Serverless:** `src/transform.js` runs on TRMNL, within 5 seconds and 128 MB. A 670 kB calendar with 1,900 events takes about 0.5 seconds and 109 MB.
- **Polling:** the server answers `GET /calendar` with `Authorization: Bearer <AUTH_KEY>`. If one calendar cannot be reached, a notice says so and the others are shown; if none can, it sends the last good events with the notice.
- **Webhook:** TRMNL takes 5 kB, or 10 kB with TRMNL+, and says which only when it refuses a post. So 10 kB is tried first, then again at the limit TRMNL names. That limit is stored with the data and checked again after a week, so an upgrade to TRMNL+ is noticed by itself. The furthest events are left out to fit.

**Why not JavaScript on the page (strategy "None")?** The browser that draws the screen may only read another site's file if that site allows it (CORS), and Google Calendar does not. A TRMNL serverless transform has no such rule. TRMNL runs transforms for Polling and Webhook plugins only, so the serverless plugin is a Polling plugin with an empty URL.

**Why not put the calendar link in "Polling URL(s)"?** TRMNL would have 10 seconds for the download, outside the transform's 5. But its polling reads JSON, XML, CSV and plain text, not calendar files. Tested on TRMNL on January 1, 2027: links that answer with the type `text/calendar`, as Google Calendar's do, reached the transform empty, with no error in the log, even with the header `Accept: text/plain`. A file sent as `text/plain` arrived whole, so [the demo calendar](demo/family-calendar.ics) on GitHub would have worked and hidden the problem. That is why the serverless plugin keeps **Strategy** on Polling with **Polling URL(s)** blank, and downloads the calendars itself.

## Development

Only Docker and Make are needed. Everything stays in this folder. `make` lists all the commands; these are for working on the plugin:

```sh
make lint                          # TRMNL's guidelines for plugins
make test                          # calendar rules, JSON, server and webhook
make screenshots                   # draws every test calendar; look at report/*.png
make screenshots GROUP=layouts     # one group only
make preview ICS="https://..."     # live preview on http://localhost:4567
make report                        # the last screenshots on one page, report/test-report.html
make readme-images                 # redraws this page's pictures in docs/
```

GitHub Actions runs the same checks on every pull request and on `main`, and attaches that page to the run. On a pull request, a comment shows the results and links to it.

The commands are thin layers over `scripts/`, and `scripts/node.sh` runs anything else in the project's Node.

- `core/`: reads ICS and builds the data. `make build` bundles it into `src/transform.js`; commit the result.
- `src/`: the markup, on TRMNL Framework 3.x with its TRMNL font bundle, and the serverless plugin's settings.
- `core/names.js`: day and month names and date patterns from Unicode CLDR, the locale database inside Node. TRMNL's Node knows English only, so the build puts the listed languages into the bundle. Add one to `BUNDLED_LOCALES`.
- `plugins/`: settings of the polling and webhook plugins.
- `test/scenarios.js`: the generated calendars. A new one is drawn by the screenshot tests as well.

## License

MIT; see [LICENSE](LICENSE).

The built `src/transform.js` also contains two works under their own licenses, which apply to copies of that file but not to the rest of this project:

- [ical.js](https://github.com/kewisch/ical.js), unmodified: [Mozilla Public License 2.0](https://mozilla.org/MPL/2.0/).
- Day and month names from [Unicode CLDR](https://cldr.unicode.org), Copyright © 1991-2026 Unicode, Inc.: [Unicode License v3](https://www.unicode.org/license.txt).
