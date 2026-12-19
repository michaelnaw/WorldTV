/* Favourite channels, kept as a JSON array in a storage object
   (localStorage on the TV, a stub in tests). ES5 only. */
(function (root) {
  'use strict';

  function create(storage, key) {
    var items = [];
    try { items = JSON.parse(storage.getItem(key) || '[]'); } catch (e) { items = []; }
    if (!(items instanceof Array)) { items = []; }

    function indexOf(url) {
      for (var i = 0; i < items.length; i++) { if (items[i].url === url) { return i; } }
      return -1;
    }
    function save() { try { storage.setItem(key, JSON.stringify(items)); } catch (e) { /* storage full or unavailable */ } }

    function snapshot(ch) {
      var item = { name: ch.name, group: ch.group || '', logo: ch.logo || '', country: ch.country || '', ua: ch.ua || '', url: ch.url };
      if (ch.guide || ch.curated) { item.curated = true; }     // comes from the curated list: guide data exists for it
      if (ch.alternatives) { item.alternatives = ch.alternatives; }
      return item;
    }

    return {
      remember: function (ch) {
        var i = indexOf(ch.url);
        if (i >= 0) { items.splice(i, 1); }
        items.unshift(snapshot(ch));
        items.length = Math.min(items.length, 20);
        save();
      },
      list: function () { return items.slice(); },
      has: function (url) { return indexOf(url) >= 0; },
      /* Adds or removes the channel; returns true when it is now a favourite. */
      toggle: function (ch) {
        var i = indexOf(ch.url);
        if (i >= 0) { items.splice(i, 1); save(); return false; }
        var item = snapshot(ch);
        items.push(item);
        save();
        return true;
      }
    };
  }

  var api = { create: create };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; } else { root.Favorites = api; }
})(this);
