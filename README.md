# World TV

A small, remote-friendly live TV channel browser for older Samsung Tizen TVs.
Pick a country, pick a channel, watch. It reads the public
[iptv-org](https://github.com/iptv-org/iptv), [Free-TV](https://github.com/Free-TV/IPTV)
and [4jb FreeTV](https://github.com/4jb/iptv-combo) playlists and plays streams with the
TV's native player.

Built for and tested on a Samsung UE49NU7100 (2018, Tizen 4.0, about 1 GB RAM),
whose built-in browser is too old for modern web-based channel sites.

## Remote control

| Where   | Button          | Action                                           |
|---------|-----------------|--------------------------------------------------|
| Lists   | ▲ ▼             | Move one row                                     |
| Lists   | CH ▲ ▼          | Jump a page                                      |
| Lists   | ◀ ▶             | Switch between the left list and the channels    |
| Lists   | OK              | Open the list / play the selected channel        |
| Lists   | Red             | Add or remove the selected channel as favourite  |
| Lists   | Green           | Switch the left list: Countries → Categories → Languages     |
| Lists   | Yellow          | Search the current channel list by name          |
| Lists   | ▶ or INFO       | On a guide channel: open its schedule            |
| Lists   | BACK            | Clear the search, go left, then exit             |
| Playing | ▲ ▼ or CH ▲ ▼   | Previous / next channel                          |
| Playing | OK              | Show the channel banner                          |
| Playing | ▶ or INFO       | On a guide channel: open its schedule            |
| Playing | Red             | Add or remove the channel as favourite           |
| Playing | BACK            | Return to the list                               |

The top of every menu has **Favourites**, **Recently Watched** (last 20 channels
that started playing, newest first), the guide sections, **All channels** and
the two extra playlists. The TV remembers the last list and channel per list.
Favourites and history stay on the TV.

Press **OK** on **All channels** to load all three playlists, then **Yellow** to
search. A failed source does not block the others. Country, category and
language lists come from iptv-org. The data job publishes a compact
`languages.json` menu using the groups in its language playlist.

Within each loaded list, repeated URLs are skipped. Matching channel IDs
are grouped across quality variants, keeping regional feeds separate. For
provider-specific IDs the app uses the channel name and available country
information, so matches can be imperfect. Rows with alternatives show the
stream count. If playback fails, ends or takes over 20 seconds to start, the
player tries each remaining stream once. BACK or changing channel cancels
retries. Saved channels keep their alternative links.

## Programme guide

**What’s On Now** lists current programmes across **Reality TV**, **True Crime**,
**Talk & Court** and **More Reality**. It refreshes every 30 seconds while
browsing. Yellow searches current titles and channel names here. OK tunes
in and INFO opens the schedule. Channels without current listings remain
available in their own section.

**♥ Reality TV** is a hand-picked list of English-language reality channels with a
programme guide: every row shows what is on now (with a progress bar) and what is
next, ▶ opens the channel's schedule for the coming hours, and the banner shows
now / next while watching. Programmes from the `highlight` list (Love Island,
Temptation Island) are shown in pink, and Yellow search also matches programme
titles airing in the next six hours.

How it works:

```
data/curated.json ──┐
provider guide feeds ├─ tools/build-data.js ─→ reality.json on GitHub Pages ─→ TV app
(i.mjh.nz XMLTV)  ──┘   (GitHub Actions, every 2 hours)
```

- `data/curated.json` is the source of truth: the channels, their genre, and which
  provider guide feed describes them. Set a genre's `enabled` to `true`/`false` to
  show or hide a whole group; edit `highlight` to change the pink programmes.
- `.github/workflows/data.yml` runs `tools/build-data.js` every two hours. It
  downloads the guide feeds, keeps the next 24 hours for the listed channels, drops
  channels the provider has retired, and publishes a small `reality.json`. If a
  feed is down or looks broken, its channels stay listed and keep the guide from
  the previous run; the run page shows a warning.
- The app downloads that file from `GUIDE_URL` in `app/app.js` and refreshes it
  every 20 minutes while the section is open.
- `make data` builds the same file locally into `site/` for inspection.

Good to know: GitHub pauses scheduled workflows in a repository with no activity
for 60 days. If the guide goes blank, open the repository's *Actions* tab and
re-enable the "Guide data" workflow (any push also resets the clock).

Guide data and stream links come from the public [i.mjh.nz](https://i.mjh.nz/)
feeds (maintained by Matt Huisman) for the providers' free, ad-supported channels.
They carry no stated terms of use and could change or disappear; the build reads
each feed once per run. Favourites that come from this list keep their guide. Channels on Nordic feeds
carry English audio with burned-in local subtitles and are labelled as such.

## Requirements

- Tizen Studio CLI tools (`tizen`, `sdb`), by default in `~/tizen-studio`
- Node.js 22+ (lint, tests and the guide builder; the app itself has no dependencies)
- `make`

## One-time setup

1. **TV:** open *Apps*, type `12345` on the remote, switch *Developer mode* on,
   enter this computer's IP address, then cold-restart the TV (hold the power
   button until the logo appears). The setting is only applied after a full restart.
2. **Signing profile:** a plain Tizen certificate is enough on this model; no
   Samsung account is needed.

   ```bash
   tizen certificate -a WorldTV -p '<password>' -c IL -n WorldTV -f worldtv
   tizen security-profiles add -n WorldTV -a ~/tizen-studio-data/keystore/author/worldtv.p12 -p '<password>'
   ```

   Keep the certificate and its password outside this repository.
3. **Local settings:** `cp local.mk.example local.mk` and set `TV_IP`.
4. **Dev tools:** `make deps`

## Everyday commands

```bash
make check    # lint + tests, the same checks CI runs
make build    # package build/WorldTV.wgt
make deploy   # check, build, install and launch on the TV
make debug    # launch with the remote inspector and print its port
```

With the port from `make debug` you can open `http://<tv-ip>:<port>` in Chrome for
the inspector, or evaluate an expression directly:

```bash
node scripts/cdp.js <tv-ip> <port> 'document.title'
```

## Layout

```
app/            the Tizen web app (this is what gets packaged)
  config.xml    app id, privileges, TV profile
  index.html    markup
  style.css     1920x1080 layout
  m3u.js        playlist parser            (unit tested)
  catalog.js    playlist merging and alternative streams
  favorites.js  favourites and recent channels (unit tested)
  search.js     channel name filter        (unit tested)
  guide.js      now / next / schedule      (unit tested)
  app.js        lists, key handling, player
data/curated.json     the Reality TV channel list
tools/build-data.js   builds the published list + guide (run by GitHub Actions)
tools/lib/            XMLTV parsing and build logic (unit tested)
tests/          Node tests for all of the above
scripts/cdp.js  run JavaScript in the app on the TV
Makefile        build / deploy / debug
```

## Design constraints

- **ES5 only in `app/`.** The TV engine is Chromium 56. ESLint is configured to
  reject newer syntax, so `make check` catches it before the TV does. Also avoid
  newer platform features such as CSS grid and `fetch` options added after 2017.
- **Stay light.** Playlists are parsed one at a time, only the 12 visible rows are
  in the DOM, and logos load only after the selection rests.
- **No frameworks, no build step** beyond packaging.

## Troubleshooting

- **"Failed to install Tizen application" with no details:** the `.wgt` filename
  contains a space. The Makefile renames the package to avoid this.
- **`sdb connect` fails:** developer mode is off, the TV was not cold-restarted,
  or the developer IP on the TV does not match this computer's current IP.
- **"Stream unavailable":** the public lists contain dead and geo-blocked
  streams. Streams that require a specific referrer header are not supported.
- **Certificate rejected on another model:** create a Samsung certificate with
  Tizen Studio's Certificate Manager instead (needs a Samsung account).

## Ideas

- Hide or demote streams that failed to play
- Referrer header support for streams that need it
- Fall back to Pluto TV's own per-channel guide endpoint when the feed is stale

## Content

This app ships no channels. It reads publicly available playlists from
iptv-org, Free-TV and 4jb FreeTV and plays the stream URLs they list. Availability and legality of
individual streams vary by country.
