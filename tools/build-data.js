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

const FEED_BASE = 'https://i.mjh.nz/';
const UA = 'Mozilla/5.0 (compatible; guide-builder)';
const STALE_HOURS = 12;   // feeds are normally regenerated every 1-3 hours

async function fetchFeed(feed) {
  const res = await fetch(`${FEED_BASE}${feed}.xml.gz`, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(120000) });
  if (!res.ok) { throw new Error(`HTTP ${res.status}`); }
  return zlib.gunzipSync(Buffer.from(await res.arrayBuffer())).toString('utf8');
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
  for (const [feed, ids] of idsByFeed) {
    try {
      const xml = await fetchFeed(feed);
      const byChannel = new Map();
      for (const p of programmes(xml, ids)) {
        if (!byChannel.has(p.channel)) { byChannel.set(p.channel, []); }
        byChannel.get(p.channel).push(p);
      }
      progsByFeed.set(feed, byChannel);
      feedChannels.set(feed, channelIds(xml));
      const ageHours = (now - generatedAt(xml)) / 3600;
      const stale = ageHours > STALE_HOURS ? ` - STALE, generated ${ageHours.toFixed(0)} h ago` : '';
      notes.push(`${feed}: ${byChannel.size}/${ids.size} channels have programmes${stale}`);
    } catch (e) {
      notes.push(`${feed}: FAILED (${e.message}) - its channels are kept without guide`);
    }
  }
  if (idsByFeed.size && !progsByFeed.size) { throw new Error('every guide feed failed; keeping the previous published data'); }

  // Channels that are not tied to a provider feed get a cheap liveness check.
  const deadUrls = new Set();
  await Promise.all(wanted.filter((c) => !c.guide).map(async (c) => { if (await isDead(c)) { deadUrls.add(c.url); } }));

  const { data, report } = buildOutput(curated, { progsByFeed, feedChannels, deadUrls, now });
  if (!data.channels.length) { throw new Error('no channels left; keeping the previous published data'); }

  fs.mkdirSync(outDir, { recursive: true });
  const json = JSON.stringify(data);
  fs.writeFileSync(path.join(outDir, 'reality.json'), json);
  const when = new Date(now * 1000).toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
  fs.writeFileSync(path.join(outDir, 'index.html'),
    `<!doctype html><meta charset="utf-8"><title>World TV data</title><body style="font:16px sans-serif;margin:2em">` +
    `<h1>World TV data</h1><p>Generated ${when}: ${report.kept} channels, ${report.withGuide} with guide.</p>` +
    `<p><a href="reality.json">reality.json</a></p></body>`);

  const lines = [
    `Generated ${when}: ${report.kept} channels, ${report.withGuide} with guide, ${(json.length / 1024).toFixed(0)} KB`,
    ...notes,
    ...report.dropped.map((d) => `dropped - ${d}`),
    report.noGuide.length ? `no guide: ${report.noGuide.join(', ')}` : '',
  ].filter(Boolean);
  console.log(lines.join('\n'));
  if (process.env.GITHUB_STEP_SUMMARY) { fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, lines.map((l) => `- ${l}`).join('\n') + '\n'); }
}

main().catch((e) => { console.error('build-data failed:', e.message); process.exit(1); });
