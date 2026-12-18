/* Channel name filter: every word of the query must appear in the name,
   case-insensitively. ES5 only. */
(function (root) {
  'use strict';

  function filter(list, query) {
    var terms = String(query || '').toLowerCase().split(/\s+/).filter(function (t) { return t; });
    if (!terms.length) { return list; }
    return list.filter(function (ch) {
      var name = ch.name.toLowerCase(), i;
      for (i = 0; i < terms.length; i++) { if (name.indexOf(terms[i]) < 0) { return false; } }
      return true;
    });
  }

  var api = { filter: filter };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; } else { root.Search = api; }
})(this);
