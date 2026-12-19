/* "What's on" helpers for a channel's guide: a list of
   [start, stop, title, extra, description, highlight] rows sorted by start,
   times in seconds since the epoch. ES5 only. */
(function (root) {
  'use strict';

  function indexAt(list, t) {
    for (var i = 0; i < list.length; i++) {
      if (list[i][0] > t) { return -1; }
      if (t < list[i][1]) { return i; }
    }
    return -1;
  }

  /* { now: row|null, next: row|null } - next is the first programme starting at or after t. */
  function nowNext(list, t) {
    var i = indexAt(list, t), now = i >= 0 ? list[i] : null, j;
    for (j = i >= 0 ? i + 1 : 0; j < list.length; j++) {
      if (list[j][0] >= t) { return { now: now, next: list[j] }; }
    }
    return { now: now, next: null };
  }

  /* The running programme (if any) followed by everything after it. */
  function upcoming(list, t) {
    var out = [], i;
    for (i = 0; i < list.length; i++) { if (list[i][1] > t) { out.push(list[i]); } }
    return out;
  }

  function progress(row, t) {
    var span = row[1] - row[0];
    if (span <= 0) { return 0; }
    return Math.max(0, Math.min(100, Math.round((t - row[0]) * 100 / span)));
  }

  function pad(n) { return n < 10 ? '0' + n : String(n); }

  /* Local wall-clock time, 24-hour. */
  function hhmm(t) {
    var d = new Date(t * 1000);
    return pad(d.getHours()) + ':' + pad(d.getMinutes());
  }

  function titleOf(row) { return row[2] + (row[3] ? ' · ' + row[3] : ''); }

  /* Titles airing between now and now + horizon seconds, for searching. */
  function searchText(list, t, horizon) {
    var out = [], i;
    for (i = 0; i < list.length; i++) {
      if (list[i][1] > t && list[i][0] < t + horizon) { out.push(list[i][2] + ' ' + list[i][3]); }
    }
    return out.join(' ');
  }

  /* Keeps only well-formed guide rows, so one bad entry cannot break rendering. */
  function rows(guide) {
    var out = [], i, r;
    if (!(guide instanceof Array)) { return out; }
    for (i = 0; i < guide.length; i++) {
      r = guide[i];
      if (r instanceof Array && typeof r[0] === 'number' && typeof r[1] === 'number' && r[1] > r[0] && typeof r[2] === 'string') {
        out.push([r[0], r[1], r[2], typeof r[3] === 'string' ? r[3] : '', typeof r[4] === 'string' ? r[4] : '', r[5] ? 1 : 0]);
      }
    }
    return out;
  }

  /* Parses the published data file into the app's channel objects; null if unusable. */
  function parse(text) {
    var data, groups = {}, list = [], i, c;
    try { data = JSON.parse(text); } catch (e) { return null; }
    if (!data || !(data.channels instanceof Array)) { return null; }
    var gs = data.groups instanceof Array ? data.groups : [];
    for (i = 0; i < gs.length; i++) { if (gs[i] && gs[i].id) { groups[gs[i].id] = String(gs[i].title || ''); } }
    for (i = 0; i < data.channels.length; i++) {
      c = data.channels[i];
      if (!c || !c.url || !c.name) { continue; }
      list.push({ name: String(c.name), genre: c.group || '', group: groups[c.group] || '', logo: c.logo || '', country: c.country || '', ua: c.ua || '',
                  url: String(c.url), subs: c.subs || '', guide: rows(c.guide) });
    }
    return list;
  }

  function section(list, key, t) {
    return list.filter(function (ch) {
      if (key === 'now') { return indexAt(ch.guide, t) >= 0; }
      if (key === 'reality') { return ['crime', 'trash', 'reality_other'].indexOf(ch.genre) < 0; }
      return ch.genre === key;
    });
  }

  var api = { section: section, parse: parse, indexAt: indexAt, nowNext: nowNext, upcoming: upcoming, progress: progress, hhmm: hhmm, titleOf: titleOf, searchText: searchText };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; } else { root.Guide = api; }
})(this);
