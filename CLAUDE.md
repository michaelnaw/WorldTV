# World TV - notes for Claude

Tizen web app for a 2018 Samsung TV (Tizen 4.0, Chromium 56, ~1 GB RAM). See README.md.

- Code under `app/` must be ES5 syntax and use only pre-2017 web platform features
  (no CSS grid, no optional chaining, no async/await). `make check` enforces syntax.
- Run `make check` before every deploy; `make deploy` does it for you.
- To verify on the TV you cannot see the screen: `make debug` prints a port, then
  `node scripts/cdp.js <tv-ip> <port> '<expr>'` evaluates in the running app
  (e.g. `webapis.avplay.getState()`). Key presses can be simulated by dispatching
  `keydown` events with `keyCode` on `document`.
- The retail TV blocks `sdb shell`; only `sdb shell 0 <vd command>` forms work.
- TV address and tool paths are in `local.mk` (not committed). Signing material
  lives in `~/tizen-studio-data`, never in this repo.
- Keep the app dependency-free and small; new logic that can be tested without
  a TV goes in its own file with Node tests, like `app/m3u.js`, `app/favorites.js`, `app/search.js`.
- The Reality TV section reads `reality.json` from GitHub Pages, built by
  `tools/build-data.js` from `data/curated.json` (see README). Code under `tools/`
  runs in Node 24 on GitHub Actions and may use modern syntax; code under `app/` may not.
- A change to the published data format needs both sides: `tools/lib/build.js`
  (writer) and `Guide.parse` in `app/guide.js` (reader); old app installs keep
  reading the published file, so only add fields, never rename or remove them.
