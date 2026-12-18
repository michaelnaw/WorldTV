/* Channel filter: every word of the query must appear in the channel's name
   (or in the extra text an optional textOf(channel) supplies, e.g. programme
   titles), case-insensitively. ES5 only. */
(function (root) {
  'use strict';

  function filter(list, query, textOf) {
    var terms = String(query || '').toLowerCase().split(/\s+/).filter(function (t) { return t; });
    if (!terms.length) { return list; }
    return list.filter(function (ch) {
      var hay = (ch.name + (textOf ? ' ' + textOf(ch) : '')).toLowerCase(), i;
      for (i = 0; i < terms.length; i++) { if (hay.indexOf(terms[i]) < 0) { return false; } }
      return true;
    });
  }

  var api = { filter: filter };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; } else { root.Search = api; }
})(this);
