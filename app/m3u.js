/* Minimal M3U playlist parser. ES5 only (the TV engine is Chromium 56).
   Works as a browser global (window.M3U) and as a Node module (for tests). */
(function (root) {
  'use strict';

  function parse(text) {
    var lines = text.split(/\r?\n/), out = [], cur = null, i, l, m;
    for (i = 0; i < lines.length; i++) {
      l = lines[i].trim();
      if (!l) { continue; }
      if (l.indexOf('#EXTINF') === 0) {
        cur = { name: l.substring(l.lastIndexOf(',') + 1).trim(), group: '', ua: '', url: '' };
        m = /group-title="([^"]*)"/.exec(l);
        if (m) { cur.group = m[1].split(';')[0]; }
        // names can contain commas; prefer the text after the last quoted attribute
        m = /"\s*,(.*)$/.exec(l);
        if (m) { cur.name = m[1].trim(); }
      } else if (l.indexOf('#EXTVLCOPT:http-user-agent=') === 0) {
        if (cur) { cur.ua = l.substring(27); }
      } else if (l.charAt(0) !== '#') {
        if (cur) { cur.url = l; out.push(cur); cur = null; }
      }
    }
    return out;
  }

  var api = { parse: parse };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; } else { root.M3U = api; }
})(this);
