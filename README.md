# World TV

A small, remote-friendly live TV channel browser for older Samsung Tizen TVs.
Pick a country, pick a channel, watch. It reads the public
[iptv-org](https://github.com/iptv-org/iptv) playlists and plays streams with the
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
| Lists   | Green           | Switch the left list: Countries ↔ Categories     |
| Lists   | Yellow          | Search the current channel list by name          |
| Lists   | BACK            | Clear the search, go left, then exit             |
| Playing | ▲ ▼ or CH ▲ ▼   | Previous / next channel                          |
| Playing | OK              | Show the channel banner                          |
| Playing | Red             | Add or remove the channel as favourite           |
| Playing | BACK            | Return to the list                               |

The left list always starts with **★ Favourites** and **All channels**. "All
channels" (about 11,500 entries) loads only when you press OK on it; combine it
with Yellow to search every channel by name. The last list, and the last channel
per list, are remembered. Favourites are stored on the TV.

## Requirements

- Tizen Studio CLI tools (`tizen`, `sdb`), by default in `~/tizen-studio`
- Node.js 22+ (lint and tests only; the app itself has no dependencies)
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
  favorites.js  favourites store           (unit tested)
  search.js     channel name filter        (unit tested)
  app.js        lists, key handling, player
tests/          Node tests for the three modules above
scripts/cdp.js  run JavaScript in the app on the TV
Makefile        build / deploy / debug
```

## Design constraints

- **ES5 only in `app/`.** The TV engine is Chromium 56. ESLint is configured to
  reject newer syntax, so `make check` catches it before the TV does. Also avoid
  newer platform features such as CSS grid and `fetch` options added after 2017.
- **Stay light.** One playlist is loaded at a time, only the 12 visible rows are
  in the DOM, and logos load only after the selection rests. The package is
  about 15 KB.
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

## Content

This app ships no channels. It only reads publicly available playlists from
iptv-org and plays the stream URLs they list. Availability and legality of
individual streams vary by country.
