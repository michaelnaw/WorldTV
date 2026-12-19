'use strict';

// Only offer languages that iptv-org actually publishes streams for.
function availableLanguages(languages, playlist) {
  const names = new Set();
  for (const [, group] of playlist.matchAll(/group-title="([^"]+)"/g)) {
    for (const name of group.split(';')) { names.add(name.trim()); }
  }
  return languages.filter(l => names.has(l.name) && /^[a-z]{3}$/.test(l.code));
}

async function publishLanguages(dir) {
  const fs = require('node:fs');
  const path = require('node:path');
  async function download(file) {
    const r = await fetch('https://iptv-org.github.io/' + file, { signal: AbortSignal.timeout(30000) });
    if (!r.ok) { throw new Error('HTTP ' + r.status); }
    return r.text();
  }
  const [raw, playlist] = await Promise.all([download('api/languages.json'), download('iptv/index.language.m3u')]);
  const list = availableLanguages(JSON.parse(raw), playlist);
  if (!list.length) { throw new Error('No matching languages'); }
  fs.writeFileSync(path.join(dir, 'languages.json'), JSON.stringify(list));
  console.log('Published ' + list.length + ' languages');
}

module.exports = { availableLanguages, publishLanguages };
