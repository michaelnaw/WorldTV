/* Combine playlists in source order. Keep region/feed distinctions, and
   retain the player options of each alternative without copying logos. */
(function (root) {
  'use strict';

  function identity(ch) {
    var id = ch.id || '', name;
    // iptv-org feed names (e.g. @East and @West) can have different schedules.
    if (/\.[a-z]{2}(@|$)/i.test(id)) {
      return 'id:' + id.replace(/@(SD|HD|FHD|UHD|4K)$/i, '').toLowerCase();
    }
    name = ch.name.toLowerCase().replace(/\s+-\s*(plextv|samsung|plutotv|moveonjoy|tvpass)$/, '')
      .replace(/(\s*\[(geo-blocked|not 24\/7)\]|\s*\(\d+[pi]\)|\s*[ⓈⓉ])+$/g, '').trim();
    return 'name:' + ch.country + ':' + name;
  }

  function create() {
    var list = [], byId = Object.create(null), seen = Object.create(null);
    function add(items) {
      var i, ch, key, first;
      for (i = 0; i < items.length; i++) {
        ch = items[i];
        if (!ch.name || !/^https?:\/\//i.test(ch.url) || seen[ch.url]) { continue; }
        seen[ch.url] = true;
        key = identity(ch);
        first = byId[key];
        if (!first) {
          byId[key] = ch;
          list.push(ch);
        } else {
          if (!first.alternatives) { first.alternatives = []; }
          first.alternatives.push({ url: ch.url, ua: ch.ua });
        }
      }
    }
    return { add: add, list: list };
  }

  var api = { create: create };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; } else { root.Catalog = api; }
})(this);
