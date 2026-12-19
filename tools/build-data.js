#!/usr/bin/env node
'use strict';
// Builds the small data file the TV app downloads for its curated section:
// the channel list from data/curated.json plus "what's on" from provider guide feeds.
// Usage: node tools/build-data.js [outDir]      (run by .github/workflows/data.yml)

const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const { programmes, channelIds, generatedAt } = require('./lib/xmltv');
const { buildOutput } = require('./lib/build');
const { publishLanguages } = require('./lib/languages');

const FEED_BASE = 'https://i.mjh.nz/';
const UA = 'Mozilla/5.0 (compatible; guide-builder)';
const STALE_HOURS = 12;   // feeds are normally regenerated every 1-3 hours

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function fetchFeedOnce(feed) {
  const res = await fetch(`${FEED_BASE}${feed}.xml.gz`, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(120000) });
  if (!res.ok) { throw new Error(`HTTP ${res.status}`); }
  return zlib.gunzipSync(Buffer.from(await res.arrayBuffer())).toString('utf8');
}

async function fetchFeed(feed, attempts = 3) {
  for (let i = 1; ; i++) {
    try { return await fetchFeedOnce(feed); } catch (e) {
      if (i >= attempts) { throw e; }
      await sleep(5000 * i);
    }
  }
}

/** Guide rows of the file that is live right now, by stream url; empty when unavailable. */
async function previousGuide(url) {
  const byUrl = new Map();
  if (!url) { return byUrl; }
  try {
    const res = await fetch(url, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(30000) });
    if (!res.ok) { return byUrl; }
    const data = await res.json();
    for (const c of Array.isArray(data?.channels) ? data.channels : []) {
      if (c && typeof c.url === 'string' && Array.isArray(c.guide) && c.guide.length) { byUrl.set(c.url, c.guide); }
    }
  } catch { /* first publish, or Pages is unreachable: build without it */ }
  return byUrl;
}

/** true only when a directly linked stream is definitely gone (not merely slow or geo-blocked). */
async function isDead(c) {
  try {
    const headers = { 'user-agent': c.ua || 'Mozilla/5.0' };
    const res = await fetch(c.url, { headers, signal: AbortSignal.timeout(15000) });
    await res.body?.cancel();
    return res.status === 404 || res.status === 410;
  } catch (e) {
    return e?.cause?.code === 'ENOTFOUND';
  }
}

async function main() {
  const outDir = path.resolve(process.argv[2] || 'site');
  const curated = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'curated.json'), 'utf8'));
  const enabled = new Set(curated.genres.filter((g) => g.enabled).map((g) => g.id));
  const wanted = curated.channels.filter((c) => enabled.has(c.genre));
  const now = Math.floor(Date.now() / 1000);

  const idsByFeed = new Map();
  for (const c of wanted) {
    if (!c.guide) { continue; }
    if (!idsByFeed.has(c.guide.feed)) { idsByFeed.set(c.guide.feed, new Set()); }
    idsByFeed.get(c.guide.feed).add(c.guide.id);
  }

  const progsByFeed = new Map();
  const feedChannels = new Map();
  const notes = [];
  const warnings = [];
  for (const [feed, ids] of idsByFeed) {
    try {
      const xml = await fetchFeed(feed);
      const byChannel = new Map();
      for (const p of programmes(xml, ids)) {
        if (!byChannel.has(p.channel)) { byChannel.set(p.channel, []); }
        byChannel.get(p.channel).push(p);
      }
      const declared = channelIds(xml);
      if (!declared.size) { throw new Error('feed lists no channels'); }
      progsByFeed.set(feed, byChannel);
      feedChannels.set(feed, declared);
      const ageHours = (now - generatedAt(xml)) / 3600;
      const stale = ageHours > STALE_HOURS ? ` - STALE, generated ${ageHours.toFixed(0)} h ago` : '';
      if (stale) { warnings.push(`${feed} guide feed is stale (generated ${ageHours.toFixed(0)} h ago)`); }
      notes.push(`${feed}: ${byChannel.size}/${ids.size} channels have programmes${stale}`);
    } catch (e) {
      warnings.push(`${feed} guide feed failed: ${e.message}`);
      notes.push(`${feed}: FAILED (${e.message}) - its channels keep the last published guide`);
    }
  }
  if (idsByFeed.size && !progsByFeed.size) { throw new Error('every guide feed failed; keeping the previous published data'); }
  const previous = await previousGuide(process.env.PREVIOUS_DATA_URL);

  // Channels that are not tied to a provider feed get a cheap liveness check.
  const deadUrls = new Set();
  await Promise.all(wanted.filter((c) => !c.guide).map(async (c) => { if (await isDead(c)) { deadUrls.add(c.url); } }));

  const { data, report } = buildOutput(curated, { progsByFeed, feedChannels, deadUrls, previous, now });
  for (const feed of report.untrusted) { warnings.push(`${feed} guide feed looks incomplete; its channels were kept`); }
  if (!data.channels.length) { throw new Error('no channels left; keeping the previous published data'); }

  fs.mkdirSync(outDir, { recursive: true });
  try { await publishLanguages(outDir); } catch (e) { warnings.push(`Language menu unavailable: ${e.message}`); }
  const json = JSON.stringify(data);
  fs.writeFileSync(path.join(outDir, 'reality.json'), json);
  const when = new Date(now * 1000).toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
  fs.writeFileSync(path.join(outDir, 'index.html'),
    `<!doctype html><meta charset="utf-8"><title>World TV data</title><body style="font:16px sans-serif;margin:2em">` +
    `<h1>World TV data</h1><p>Generated ${when}: ${report.kept} channels, ${report.withGuide} with guide.</p>` +
    `<p><a href="reality.json">reality.json</a></p></body>`);

  const lines = [
    `Generated ${when}: ${report.kept} channels, ${report.withGuide} with guide` +
      (report.reused ? ` (${report.reused} reusing the last published guide)` : '') + `, ${(json.length / 1024).toFixed(0)} KB`,
    ...notes,
    ...report.dropped.map((d) => `dropped - ${d}`),
    report.noGuide.length ? `no guide: ${report.noGuide.join(', ')}` : '',
  ].filter(Boolean);
  console.log(lines.join('\n'));
  for (const w of warnings) { console.log(`::warning::${w}`); }      // shown on the run page in GitHub Actions
  if (process.env.GITHUB_STEP_SUMMARY) { fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, lines.map((l) => `- ${l}`).join('\n') + '\n'); }
}

main().catch((e) => { console.error('build-data failed:', e.message); process.exit(1); });
