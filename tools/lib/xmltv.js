'use strict';
// Just enough XMLTV parsing for guide feeds: pull out the programmes of the
// channels we care about without building a DOM (the feeds are 10-70 MB).

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

function unescapeXml(s) {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, e) => {
    if (e[0] === '#') {
      const n = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : match;
    }
    return Object.hasOwn(ENTITIES, e) ? ENTITIES[e] : match;
  });
}

/** "20261218160000 +0200" -> seconds since the epoch (NaN if malformed). */
function parseTime(s) {
  const m = /^(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)?\s*([+-]\d{4})?/.exec(s || '');
  if (!m) { return NaN; }
  let t = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0)) / 1000;
  if (m[7]) {
    const sign = m[7][0] === '-' ? -1 : 1;
    t -= sign * (+m[7].slice(1, 3) * 3600 + +m[7].slice(3, 5) * 60);
  }
  return t;
}

function attr(attrs, name) {
  const m = new RegExp('\\b' + name + '="([^"]*)"').exec(attrs);
  return m ? unescapeXml(m[1]) : '';
}

function text(block, name, attrFilter) {
  const m = new RegExp('<' + name + '\\b' + (attrFilter || '[^>]*') + '>([\\s\\S]*?)</' + name + '>').exec(block);
  return m ? unescapeXml(m[1]).replace(/\s+/g, ' ').trim() : '';
}

/**
 * Yields { channel, start, stop, title, sub, episode, desc } for every
 * programme whose channel id is in `wanted` (a Set). Malformed entries are skipped.
 */
function* programmes(xml, wanted) {
  const re = /<programme\b([^>]*)>([\s\S]*?)<\/programme>/g;
  let m;
  while ((m = re.exec(xml))) {
    const channel = attr(m[1], 'channel');
    if (!wanted.has(channel)) { continue; }
    const start = parseTime(attr(m[1], 'start'));
    const stop = parseTime(attr(m[1], 'stop'));
    const title = text(m[2], 'title');
    if (!Number.isFinite(start) || !Number.isFinite(stop) || stop <= start || !title) { continue; }
    yield {
      channel, start, stop, title,
      sub: text(m[2], 'sub-title'),
      episode: text(m[2], 'episode-num', '[^>]*system="onscreen"[^>]*'),
      desc: text(m[2], 'desc'),
    };
  }
}

/** Set of channel ids declared in the feed's <channel> list. */
function channelIds(xml) {
  const ids = new Set();
  const re = /<channel\b[^>]*\bid="([^"]*)"/g;
  let m;
  while ((m = re.exec(xml))) { ids.add(unescapeXml(m[1])); }
  return ids;
}

/** When the feed says it was generated (seconds since the epoch), or NaN. */
function generatedAt(xml) {
  const m = /<tv\b[^>]*\bgenerated-ts="(\d+)"/.exec(xml.slice(0, 4000));
  return m ? Number(m[1]) : NaN;
}

module.exports = { unescapeXml, parseTime, programmes, channelIds, generatedAt };
