'use strict';
// Pure logic for turning the curated channel list plus raw guide programmes
// into the compact file the TV downloads. No I/O here, so it is unit tested.

const DESC_MAX = 110;

function clip(s, max) {
  if (s.length <= max) { return s; }
  const cut = s.slice(0, max - 1);
  const space = cut.lastIndexOf(' ');
  return (space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,;:.-]+$/, '') + '…';
}

/** The second line shown next to a title: episode number and/or episode name. */
function extraOf(p) {
  const sub = p.sub && p.sub.toLowerCase() !== p.title.toLowerCase() ? p.sub : '';
  return [p.episode, sub].filter(Boolean).join(' ');
}

function matcher(words) {
  const list = (words || []).map((w) => w.toLowerCase()).filter(Boolean);
  return (p) => {
    const hay = (p.title + ' ' + (p.sub || '')).toLowerCase();
    return list.some((w) => hay.includes(w));
  };
}

/**
 * Programmes of one channel -> sorted, de-duplicated compact rows
 * [start, stop, title, extra, desc, highlight] limited to the window.
 */
function compact(progs, { from, to, highlight }) {
  const isHl = matcher(highlight);
  const rows = [];
  let lastStop = -Infinity;
  for (const p of [...progs].sort((a, b) => a.start - b.start || b.stop - a.stop)) {
    if (p.stop <= from || p.start >= to) { continue; }
    if (p.start < lastStop) { continue; }          // overlapping or duplicate entry
    rows.push([p.start, p.stop, p.title, extraOf(p), clip(p.desc || '', DESC_MAX), isHl(p) ? 1 : 0]);
    lastStop = p.stop;
  }
  return rows;
}

/**
 * curated: parsed data/curated.json
 * progsByFeed: Map(feedName -> Map(channelId -> programme[])) for feeds that downloaded
 * feedChannels: Map(feedName -> Set(channelId)) declared in each downloaded feed
 * deadUrls: Set of stream urls a liveness check found definitely gone
 */
function buildOutput(curated, { progsByFeed, feedChannels, deadUrls = new Set(), now, hoursBack = 2, hoursAhead = 24 }) {
  const enabled = curated.genres.filter((g) => g.enabled);
  const order = new Map(enabled.map((g, i) => [g.id, i]));
  const report = { kept: 0, withGuide: 0, dropped: [], noGuide: [] };
  const channels = [];
  for (const c of curated.channels) {
    if (!order.has(c.genre)) { continue; }
    if (deadUrls.has(c.url)) { report.dropped.push(`${c.name}: stream is gone`); continue; }
    let guide = [];
    if (c.guide) {
      const declared = feedChannels.get(c.guide.feed);
      // A provider channel that vanished from its own guide feed has been retired.
      if (declared && !declared.has(c.guide.id)) { report.dropped.push(`${c.name}: no longer in ${c.guide.feed}`); continue; }
      const progs = (progsByFeed.get(c.guide.feed) || new Map()).get(c.guide.id) || [];
      guide = compact(progs, { from: now - hoursBack * 3600, to: now + hoursAhead * 3600, highlight: curated.highlight });
    }
    if (guide.length) { report.withGuide++; } else { report.noGuide.push(c.name); }
    const out = { name: c.name, group: c.genre, url: c.url };
    for (const k of ['logo', 'country', 'ua', 'subs']) { if (c[k]) { out[k] = c[k]; } }
    out.guide = guide;
    channels.push(out);
  }
  channels.sort((a, b) => order.get(a.group) - order.get(b.group) || a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }));
  report.kept = channels.length;
  return {
    data: { v: 1, generated: now, title: curated.title, groups: enabled.map((g) => ({ id: g.id, title: g.title })), channels },
    report,
  };
}

module.exports = { clip, extraOf, compact, buildOutput };
