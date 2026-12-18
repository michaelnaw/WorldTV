/* World TV - remote-friendly browser for the public iptv-org channel lists,
   plus a curated section with a programme guide.
   Written in ES5 on purpose: the 2018 Tizen engine is Chromium 56. */
(function () {
  'use strict';

  var BASE = 'https://iptv-org.github.io/';
  /* Curated channels + guide, rebuilt every few hours by .github/workflows/data.yml */
  var GUIDE_URL = 'https://michaelnaw.github.io/WorldTV/reality.json';
  var GUIDE_MAX_AGE = 20 * 60 * 1000;     // refetch the curated data after 20 minutes
  var GUIDE_RETRY = 2 * 60 * 1000;        // after a failed refresh, wait this long
  var SEARCH_HORIZON = 6 * 3600;          // search also matches programmes in the next 6 hours
  var ROWS = 12, GUIDE_ROWS = 8, SCHED_ROWS = 6;
  var KEY = { LEFT: 37, UP: 38, RIGHT: 39, DOWN: 40, ENTER: 13, BACK: 10009, ESC: 27,
              CH_UP: 427, CH_DOWN: 428, STOP: 413, RED: 403, GREEN: 404, YELLOW: 405, INFO: 457,
              IME_DONE: 65376, IME_CANCEL: 65385 };

  var safeStorage = {
    getItem: function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    setItem: function (k, v) { try { localStorage.setItem(k, v); } catch (e) { /* ignore */ } }
  };
  var favs = Favorites.create(safeStorage, 'wtv.favs');

  /* Left list = fixed entries + countries or categories, depending on mode. */
  var FIXED = [
    { type: 'fav', key: 'fav', name: '★ Favourites', sub: '' },
    { type: 'guide', key: 'reality', name: '♥ Reality TV', sub: 'guide' },
    { type: 'all', key: 'all', name: 'All channels', sub: '', path: 'iptv/index.m3u' }
  ];
  var MODES = {
    countries: { title: 'Countries', other: 'Categories', api: 'api/countries.json',
      item: function (c) { return { type: 'country', key: 'country:' + c.code, name: c.name, sub: c.code, path: 'iptv/countries/' + c.code.toLowerCase() + '.m3u' }; } },
    categories: { title: 'Categories', other: 'Countries', api: 'api/categories.json',
      item: function (c) { return { type: 'category', key: 'category:' + c.id, name: c.name, sub: '', path: 'iptv/categories/' + c.id + '.m3u' }; } }
  };
  var mode = safeStorage.getItem('wtv.mode') === 'categories' ? 'categories' : 'countries';
  var lists = { countries: null, categories: null };
  var left = FIXED.slice(), li = 0;

  var loaded = [], channels = [], chi = 0;   // loaded = whole source, channels = after search filter
  var loadedKey = null, query = '', channelsEmptyText = '';
  var focus = 'left';                         // 'left' | 'channels'
  var searching = false, wantFocus = false;
  var playing = false, playToken = 0, prepTimer = null, bannerTimer = null, statusTimer = null;
  var loadToken = 0, loadTimer = null, logoTimer = null, leftToken = 0;
  var guideCache = null, guideWaiters = [];   // guideCache = { at: ms, list: [], byUrl: {} }
  var favGuideOf = null;                      // which guide list the favourites were last merged with
  var schedOpen = false, sched = [], si = 0;
  var hasAv = false;

  function $(id) { return document.getElementById(id); }
  function nowSec() { return Math.floor(Date.now() / 1000); }
  function guideMode() { return loadedKey === 'reality'; }
  function visible() { return guideMode() ? GUIDE_ROWS : ROWS; }
  var GAP = '\u00a0\u00a0';                    // ordinary spaces collapse in the one-line fields

  function get(url, ok, fail) {
    var x = new XMLHttpRequest();
    x.open('GET', url, true);
    x.timeout = 30000;
    x.onload = function () { if (x.status >= 200 && x.status < 300) { ok(x.responseText); } else { fail(x.status); } };
    x.onerror = x.ontimeout = function () { fail(0); };
    x.send();
  }

  /* ---------- rendering ---------- */

  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function isHttp(u) { return /^https?:\/\//i.test(u || ''); }
  function setText(el, s) { if (el.textContent !== s) { el.textContent = s; } }

  function windowStart(sel, n, rows) { return Math.max(0, Math.min(sel - Math.floor(rows / 2), n - rows)); }

  function renderLeft() {
    var start = windowStart(li, left.length, ROWS), end = Math.min(left.length, start + ROWS), html = '', i;
    for (i = start; i < end; i++) {
      html += '<div class="row' + (i === li ? ' sel' : '') + '"><span class="name">' + esc(left[i].name) +
              '</span><span class="sub">' + esc(left[i].sub) + '</span></div>';
    }
    $('listLeft').innerHTML = html;
  }

  function channelSub(ch) {
    var item = left[li];
    if (item && item.type === 'country') { return ch.group; }
    return (ch.country ? ch.country + (ch.group ? ' · ' : '') : '') + ch.group;
  }

  /* Channel rows are kept and reused between renders, keyed by list, position
     and stream, so a logo that is already on screen is never reloaded just
     because the selection moved or fresher guide data arrived. */
  var rowCache = {};

  function rowKey(i) { return loadedKey + '\n' + i + '\n' + channels[i].url; }

  function makeRow(ch) {
    var row = document.createElement('div');
    var head = '<span class="logo">' + (isHttp(ch.logo) ? '<img data-src="' + esc(ch.logo) + '" alt="">' : '') + '</span><span class="star"></span>';
    if (guideMode() && ch.guide) {     // two-line row: name, what's on now with a progress bar, and what's next
      row.isGuide = true;
      row.innerHTML = head + '<span class="gmain"><span class="name">' + esc(ch.name) +
                      (ch.subs ? '<small>' + esc(ch.subs) + ' subtitles</small>' : '') +
                      '</span><span class="now"></span><span class="bar"><i></i></span></span><span class="gnext"></span>';
    } else {
      row.innerHTML = head + '<span class="name">' + esc(ch.name) + '</span><span class="sub">' + esc(channelSub(ch)) + '</span>';
    }
    return row;
  }

  function updateGuideRow(row, ch, t) {
    var nn = Guide.nowNext(ch.guide, t), main = row.children[2], now = main.children[1], next = row.children[3];
    setText(now, nn.now ? Guide.titleOf(nn.now) : 'No guide information');
    now.className = 'now' + (nn.now && nn.now[5] ? ' hl' : '');
    main.children[2].firstChild.style.width = (nn.now ? Guide.progress(nn.now, t) : 0) + '%';
    setText(next, nn.next ? Guide.hhmm(nn.next[0]) + GAP + Guide.titleOf(nn.next) : '');
    next.className = 'gnext' + (nn.next && nn.next[5] ? ' hl' : '');
  }

  /* One-line rows (favourites) still say what is on when guide data is known. */
  function plainSub(ch, t) {
    var now = ch.guide ? Guide.nowNext(ch.guide, t).now : null;
    return now ? 'Now: ' + Guide.titleOf(now) : channelSub(ch);
  }

  function renderChannels() {
    var el = $('listChannels'), rows = visible(), t = nowSec(), wanted = {}, i, key, row, pos;
    clearTimeout(logoTimer);
    if (!channels.length) { rowCache = {}; el.innerHTML = '<div class="empty">' + esc(channelsEmptyText) + '</div>'; return; }
    var start = windowStart(chi, channels.length, rows), end = Math.min(channels.length, start + rows);
    for (i = start; i < end; i++) { wanted[rowKey(i)] = true; }
    for (key in rowCache) {
      if (!wanted[key]) { el.removeChild(rowCache[key]); delete rowCache[key]; }
    }
    if (el.firstChild && el.firstChild.className === 'empty') { el.innerHTML = ''; }
    for (i = start; i < end; i++) {
      key = rowKey(i);
      row = rowCache[key];
      if (!row) { row = rowCache[key] = makeRow(channels[i]); }
      pos = el.children[i - start];
      if (pos !== row) { el.insertBefore(row, pos || null); }
      row.className = 'row' + (row.isGuide ? ' g' : '') + (i === chi ? ' sel' : '');
      setText(row.children[1], favs.has(channels[i].url) ? '★' : '');
      if (row.isGuide) { updateGuideRow(row, channels[i], t); }
      else if (channels[i].guide) { setText(row.children[3], plainSub(channels[i], t)); }
    }
    // New logos load only once the selection has rested, so fast scrolling stays cheap.
    logoTimer = setTimeout(loadLogos, 350);
  }

  function hideImg() { this.style.display = 'none'; }

  function loadLogos() {
    var imgs = $('listChannels').getElementsByTagName('img'), i, src;
    for (i = 0; i < imgs.length; i++) {
      src = imgs[i].getAttribute('data-src');
      if (!src) { continue; }
      imgs[i].removeAttribute('data-src');
      imgs[i].onerror = hideImg;
      imgs[i].src = src;
    }
  }

  function render() {
    $('colLeft').className = 'col' + (focus === 'left' ? ' active' : '');
    $('colChannels').className = 'col' + (focus === 'channels' ? ' active' : '');
    $('leftTitle').textContent = MODES[mode].title;
    $('modeHint').textContent = MODES[mode].other;
    $('guideHint').style.display = guideMode() ? 'inline' : 'none';
    renderLeft();
    renderChannels();
    var item = left[li], t = item ? item.name : 'Channels';
    if (guideMode() && channels[chi] && channels[chi].group) { t += ' · ' + channels[chi].group; }
    if (query) { t += ' · “' + query + '”'; }
    if (channels.length) { t += ' · ' + (chi + 1) + ' / ' + channels.length; }
    $('channelsTitle').textContent = t;
  }

  /* ---------- left list ---------- */

  function indexOfKey(key) {
    for (var i = 0; i < left.length; i++) { if (left[i].key === key) { return i; } }
    return -1;
  }

  function buildLeft(selectKey) {
    left = FIXED.concat(lists[mode] || [{ type: 'retry', key: 'retry', name: 'Could not load – OK to retry', sub: '' }]);
    var i = selectKey ? indexOfKey(selectKey) : -1;
    li = i >= 0 ? i : Math.min(FIXED.length, left.length - 1);
  }

  function defaultKey() {
    var saved = safeStorage.getItem('wtv.left.' + mode);
    if (saved) { return saved; }
    if (mode !== 'countries') { return null; }
    var m = /[-_]([A-Za-z]{2})$/.exec(navigator.language || '');
    return m ? 'country:' + m[1].toUpperCase() : null;
  }

  function resetChannels(text) {
    clearTimeout(loadTimer);
    loadToken++;
    loaded = []; channels = []; chi = 0; loadedKey = null; query = '';
    channelsEmptyText = text || '';
  }

  function loadLeft() {
    var token = ++leftToken, m = mode;
    resetChannels('');
    function done() {
      if (token !== leftToken) { return; }
      buildLeft(defaultKey());
      render();
      loadChannels(false);
    }
    if (lists[m]) { done(); return; }
    left = FIXED.concat([{ type: 'wait', key: 'wait', name: 'Loading…', sub: '' }]);
    li = FIXED.length;
    render();
    get(BASE + MODES[m].api, function (text) {
      var raw, out = [], i;
      try { raw = JSON.parse(text); } catch (e) { raw = []; }
      for (i = 0; i < raw.length; i++) { out.push(MODES[m].item(raw[i])); }
      out.sort(function (a, b) { return a.name < b.name ? -1 : a.name > b.name ? 1 : 0; });
      if (out.length) { lists[m] = out; }
      done();
    }, done);
  }

  function switchMode() {
    mode = mode === 'countries' ? 'categories' : 'countries';
    safeStorage.setItem('wtv.mode', mode);
    focus = 'left';
    loadLeft();
  }

  /* ---------- channels ---------- */

  function guideText(ch) { return ch.guide ? Guide.searchText(ch.guide, nowSec(), SEARCH_HORIZON) : ''; }

  function applyFilter(keepUrl) {
    var i;
    channels = Search.filter(loaded, query, guideText);
    chi = 0;
    if (keepUrl) { for (i = 0; i < channels.length; i++) { if (channels[i].url === keepUrl) { chi = i; break; } } }
    if (!channels.length && loaded.length && query) { channelsEmptyText = 'Nothing matches “' + query + '”'; }
  }

  function channelsReady(item, list, emptyText) {
    loaded = list;
    loadedKey = item.key;
    channelsEmptyText = emptyText;
    applyFilter(safeStorage.getItem('wtv.channel.' + item.key));
    if (wantFocus && channels.length) { focus = 'channels'; }
    wantFocus = false;
    render();
  }

  /* Downloads the curated list + guide. Concurrent callers share one request;
     each gets the parsed list, or null when the download or the data is bad. */
  function fetchGuide(done) {
    guideWaiters.push(done);
    if (guideWaiters.length > 1) { return; }
    function finish(list) {
      var waiters = guideWaiters, i;
      guideWaiters = [];
      var byUrl = {};
      if (list) {
        for (i = 0; i < list.length; i++) { byUrl[list[i].url] = list[i]; }
        guideCache = { at: Date.now(), list: list, byUrl: byUrl };
      } else if (guideCache) { guideCache.at = Date.now() - GUIDE_MAX_AGE + GUIDE_RETRY; }
      for (i = 0; i < waiters.length; i++) { waiters[i](list); }
    }
    // The query string only defeats the TV's own HTTP cache; it changes every five minutes.
    get(GUIDE_URL + '?t=' + Math.floor(Date.now() / 300000), function (text) {
      var list = null;
      try { list = Guide.parse(text); } catch (e) { /* unusable file: treat as a failed download */ }
      finish(list);
    }, function () { finish(null); });
  }

  /* Favourites that are also in the curated list get its guide data. */
  function favList() {
    var list = favs.list(), i;
    favGuideOf = guideCache ? guideCache.list : null;
    if (!guideCache) { return list; }
    for (i = 0; i < list.length; i++) { if (guideCache.byUrl[list[i].url]) { list[i] = guideCache.byUrl[list[i].url]; } }
    return list;
  }

  function favsUseGuide() {
    var list = favs.list(), i;
    for (i = 0; i < list.length; i++) { if (list[i].curated || (guideCache && guideCache.byUrl[list[i].url])) { return true; } }
    return false;
  }

  /* Brings the visible list in line with the newest downloaded guide data.
     Does nothing while an overlay, the search box or the player is active;
     the next tick picks it up. */
  function syncGuide() {
    if (!guideCache || playing || searching || schedOpen) { return; }
    var keep = channels[chi] ? channels[chi].url : null;
    if (guideMode()) {
      if (loaded === guideCache.list) { return; }
      loaded = guideCache.list;
    } else if (loadedKey === 'fav') {
      if (favGuideOf === guideCache.list) { return; }
      loaded = favList();
    } else { return; }
    applyFilter(keep);
    if (!channels.length && focus === 'channels') { focus = 'left'; }
    render();
  }

  function guideFresh() { return !!guideCache && Date.now() - guideCache.at < GUIDE_MAX_AGE; }

  function loadGuide(item) {
    if (guideFresh()) { channelsReady(item, guideCache.list, 'This list is empty'); return; }
    var token = ++loadToken;
    channelsEmptyText = 'Loading…';
    render();
    fetchGuide(function (list) {
      if (token !== loadToken) { return; }
      list = list || (guideCache && guideCache.list);     // fall back to the last good copy
      if (!list) {
        wantFocus = false;
        channelsEmptyText = 'Could not load this list (network error). Press OK to retry.';
        render();
        return;
      }
      channelsReady(item, list, 'This list is empty');
    });
  }

  /* force=true means the user pressed OK; the big "All channels" list only loads then. */
  function loadChannels(force) {
    var item = left[li];
    clearTimeout(loadTimer);
    if (!item || item.key === loadedKey) { return; }
    if (item.type === 'retry' || item.type === 'wait') { return; }
    if (item.type === 'fav') {
      channelsReady(item, favList(), 'No favourites yet. Press the red button on a channel to add it.');
      if (favsUseGuide() && !guideFresh()) { fetchGuide(syncGuide); }
      return;
    }
    if (item.type === 'guide') { loadGuide(item); return; }
    if (item.type === 'all' && !force) {
      channelsEmptyText = 'Press OK to load every channel (a large list, takes a few seconds). Then use the yellow button to search it.';
      render();
      return;
    }
    var token = ++loadToken;
    channelsEmptyText = 'Loading…';
    render();
    get(BASE + item.path, function (text) {
      if (token !== loadToken) { return; }
      channelsReady(item, M3U.parse(text), 'No channels listed here');
    }, function (status) {
      if (token !== loadToken) { return; }
      wantFocus = false;
      channelsEmptyText = status === 404 ? 'No channels listed here' : 'Could not load the channel list (network error). Press OK to retry.';
      render();
    });
  }

  function scheduleLoad() {           // debounce while scrolling through the left list
    resetChannels('');
    loadTimer = setTimeout(function () { loadChannels(false); }, 400);
  }

  function toggleFavourite() {
    var ch = channels[chi], item = left[li];
    if (!ch || (!playing && focus !== 'channels')) { return; }
    var added = favs.toggle(ch);
    if (playing) { showStatus(added ? '★ Added to favourites' : 'Removed from favourites', 2000); return; }
    if (item && item.type === 'fav') {
      var keep = chi;
      loaded = favList();
      applyFilter(null);
      chi = Math.max(0, Math.min(keep, channels.length - 1));
      if (!channels.length) { focus = 'left'; channelsEmptyText = 'No favourites yet. Press the red button on a channel to add it.'; }
    }
    render();
  }

  /* Every 30 seconds while the curated list is on screen: move the progress
     bars and "now / next" along, and quietly fetch newer data when it is due. */
  function tick() {
    if (playing || searching || schedOpen) { return; }
    if (!guideMode() && !(loadedKey === 'fav' && favsUseGuide())) { return; }
    if (!guideFresh()) { fetchGuide(syncGuide); }
    syncGuide();          // also applies data that arrived while an overlay was open
    renderChannels();
  }

  /* ---------- search ---------- */

  function startSearch() {
    if (!loaded.length) { return; }
    searching = true;
    document.body.className = 'searching';
    var input = $('search');
    input.value = query;
    input.focus();
  }

  function onSearchInput() {
    query = $('search').value.trim();
    applyFilter(null);
    render();
  }

  function endSearch() {
    if (!searching) { return; }
    searching = false;
    onSearchInput();
    document.body.className = '';
    $('search').blur();
    focus = channels.length ? 'channels' : 'left';
    render();
  }

  function clearSearch() {
    var keep = channels[chi] ? channels[chi].url : null;
    query = '';
    channelsEmptyText = '';
    applyFilter(keep);
    render();
  }

  /* ---------- schedule overlay ---------- */

  function renderSchedule() {
    var start = Math.max(0, Math.min(si - 1, sched.length - SCHED_ROWS)), end = Math.min(sched.length, start + SCHED_ROWS);
    var t = nowSec(), html = '', i, p;
    for (i = start; i < end; i++) {
      p = sched[i];
      html += '<div class="srow' + (i === si ? ' sel' : '') + (p[5] ? ' hl' : '') + '"><span class="stime">' +
              Guide.hhmm(p[0]) + ' – ' + Guide.hhmm(p[1]) + (p[0] <= t && t < p[1] ? '<small>On now</small>' : '') +
              '</span><span class="sbody"><span class="stitle">' + esc(Guide.titleOf(p)) + '</span><span class="sdesc">' + esc(p[4]) + '</span></span></div>';
    }
    $('schedList').innerHTML = html;
  }

  function openSchedule() {
    var ch = channels[chi];
    if (!ch || !ch.guide) { return; }
    sched = Guide.upcoming(ch.guide, nowSec());
    if (!sched.length) {
      // While playing, the status line may be carrying "Buffering" or an error: use the banner instead.
      if (playing) { showBanner(); } else { showStatus('No guide information for this channel', 2000); }
      return;
    }
    si = 0;
    schedOpen = true;
    $('schedTitle').textContent = ch.name;
    $('sched').style.display = 'block';
    renderSchedule();
  }

  function closeSchedule() {
    schedOpen = false;
    $('sched').style.display = 'none';
  }

  /* ---------- player ---------- */

  function showStatus(text, ms) {
    var s = $('status');
    clearTimeout(statusTimer);
    if (!text) { s.style.display = 'none'; return; }
    s.textContent = text; s.style.display = 'block';
    if (ms) { statusTimer = setTimeout(function () { s.style.display = 'none'; }, ms); }
  }

  function showBanner() {
    var ch = channels[chi], logo = $('bannerLogo'), nn;
    if (!ch) { return; }
    $('bannerName').textContent = (favs.has(ch.url) ? '★ ' : '') + ch.name;
    if (ch.guide) {
      nn = Guide.nowNext(ch.guide, nowSec());
      $('bannerInfo').textContent = nn.now ? 'Now' + GAP + Guide.titleOf(nn.now) + GAP + '(until ' + Guide.hhmm(nn.now[1]) + ')' : 'No guide information right now';
      $('bannerNext').textContent = nn.next ? 'Next' + GAP + Guide.hhmm(nn.next[0]) + GAP + Guide.titleOf(nn.next) : '';
      $('bannerHint').textContent = '▲▼ channel · ▶ schedule · red favourite · BACK list';
    } else {
      $('bannerInfo').textContent = [ch.country, ch.group, (chi + 1) + ' / ' + channels.length].filter(function (s) { return s; }).join(' · ');
      $('bannerNext').textContent = '';
      $('bannerHint').textContent = '▲▼ channel · red favourite · BACK list';
    }
    logo.style.display = 'none';
    if (isHttp(ch.logo)) {
      logo.onload = function () { logo.style.display = 'block'; };
      logo.onerror = hideImg;
      logo.src = ch.logo;
    }
    $('banner').style.display = 'flex';
    clearTimeout(bannerTimer);
    bannerTimer = setTimeout(function () { $('banner').style.display = 'none'; }, 6000);
  }

  function screensaver(on) {
    try { webapis.appcommon.setScreenSaver(on ? webapis.appcommon.AppCommonScreenSaverState.SCREEN_SAVER_ON : webapis.appcommon.AppCommonScreenSaverState.SCREEN_SAVER_OFF); } catch (e) { /* not supported */ }
  }

  function closePlayer() {
    clearTimeout(prepTimer);
    if (hasAv) {
      try { webapis.avplay.stop(); } catch (e) { /* not open */ }
      try { webapis.avplay.close(); } catch (e2) { /* not open */ }
    } else {
      var v = $('html5video');
      try { v.pause(); v.removeAttribute('src'); v.load(); } catch (e3) { /* ignore */ }
    }
  }

  function playFailed(token, why) {
    if (token !== playToken) { return; }
    closePlayer();
    showStatus('Stream unavailable' + (why ? ' (' + why + ')' : '') + ' — press ▲▼ for another channel', 0);
  }

  function play() {
    var ch = channels[chi], item = left[li];
    if (!ch) { return; }
    var token = ++playToken;
    playing = true;
    document.body.className = 'playing';
    safeStorage.setItem('wtv.left.' + mode, item.key);
    safeStorage.setItem('wtv.channel.' + item.key, ch.url);
    closePlayer();
    showBanner();
    showStatus('Loading…', 0);
    screensaver(false);
    prepTimer = setTimeout(function () { playFailed(token, 'timed out'); }, 20000);

    if (hasAv) {
      $('av').className = 'on';
      try {
        webapis.avplay.open(ch.url);
        webapis.avplay.setDisplayRect(0, 0, 1920, 1080);
        try { webapis.avplay.setDisplayMethod('PLAYER_DISPLAY_MODE_LETTER_BOX'); } catch (e0) { /* optional */ }
        if (ch.ua) { try { webapis.avplay.setStreamingProperty('USER_AGENT', ch.ua); } catch (e1) { /* optional */ } }
        webapis.avplay.setListener({
          onbufferingstart: function () { if (token === playToken) { showStatus('Buffering…', 0); } },
          onbufferingcomplete: function () { if (token === playToken) { showStatus('', 0); } },
          onerror: function (e) { playFailed(token, String(e).replace('PLAYER_ERROR_', '').toLowerCase()); },
          onstreamcompleted: function () { playFailed(token, 'ended'); }
        });
        webapis.avplay.prepareAsync(function () {
          if (token !== playToken) { return; }
          clearTimeout(prepTimer);
          try { webapis.avplay.play(); showStatus('', 0); } catch (e) { playFailed(token, 'play error'); }
        }, function () { playFailed(token, 'cannot open'); });
      } catch (e) {
        playFailed(token, 'cannot open');
      }
    } else {
      var v = $('html5video');
      v.className = 'on';
      v.onplaying = function () { if (token === playToken) { clearTimeout(prepTimer); showStatus('', 0); } };
      v.onerror = function () { playFailed(token, 'cannot open'); };
      v.src = ch.url;
      v.play();
    }
  }

  function stop() {
    var item = left[li], keep = channels[chi] ? channels[chi].url : null;
    playToken++;
    playing = false;
    closePlayer();
    closeSchedule();
    screensaver(true);
    $('av').className = ''; $('html5video').className = '';
    $('banner').style.display = 'none';
    showStatus('', 0);
    document.body.className = '';
    if (item && item.type === 'fav') {      // favourites may have changed while playing
      loaded = favList();
      applyFilter(keep);
    }
    focus = channels.length ? 'channels' : 'left';
    render();
  }

  function zap(d) {
    if (!channels.length) { return; }
    chi = (chi + d + channels.length) % channels.length;
    play();
  }

  /* ---------- keys ---------- */

  function clamp(v, n) { return Math.max(0, Math.min(n - 1, v)); }

  function move(d) {
    if (focus === 'left') {
      var n = clamp(li + d, left.length);
      if (n !== li) { li = n; scheduleLoad(); }
    } else if (channels.length) {
      chi = clamp(chi + d, channels.length);
    }
    render();
  }

  function activateLeft() {
    var item = left[li];
    if (!item || item.type === 'wait') { return; }
    if (item.type === 'retry') { loadLeft(); return; }
    if (item.key === loadedKey) {
      if (channels.length) { focus = 'channels'; render(); }
      return;
    }
    wantFocus = true;
    loadChannels(true);
  }

  function exitApp() {
    try { tizen.application.getCurrentApplication().exit(); } catch (e) { /* not on a TV */ }
  }

  function onScheduleKey(k) {
    if (k === KEY.UP) { si = clamp(si - 1, sched.length); renderSchedule(); }
    else if (k === KEY.DOWN) { si = clamp(si + 1, sched.length); renderSchedule(); }
    else if (k === KEY.ENTER) { closeSchedule(); if (!playing) { play(); } }
    else if (k === KEY.BACK || k === KEY.ESC || k === KEY.LEFT || k === KEY.INFO) { closeSchedule(); }
  }

  function onKey(e) {
    var k = e.keyCode;
    if (searching) {
      if (k === KEY.IME_DONE || k === KEY.IME_CANCEL || k === KEY.ENTER || k === KEY.BACK) { endSearch(); e.preventDefault(); }
      return;
    }
    if (schedOpen) { onScheduleKey(k); e.preventDefault(); return; }
    if (playing) {
      if (k === KEY.BACK || k === KEY.ESC || k === KEY.STOP) { stop(); }
      else if (k === KEY.UP || k === KEY.CH_UP) { zap(-1); }
      else if (k === KEY.DOWN || k === KEY.CH_DOWN) { zap(1); }
      else if (k === KEY.ENTER) { showBanner(); }
      else if (k === KEY.RIGHT || k === KEY.INFO) { openSchedule(); }
      else if (k === KEY.RED) { toggleFavourite(); showBanner(); }
      e.preventDefault();
      return;
    }
    switch (k) {
      case KEY.UP: move(-1); break;
      case KEY.DOWN: move(1); break;
      case KEY.CH_UP: move(-(focus === 'left' ? ROWS : visible())); break;
      case KEY.CH_DOWN: move(focus === 'left' ? ROWS : visible()); break;
      case KEY.LEFT: focus = 'left'; render(); break;
      case KEY.RIGHT: if (focus === 'left') { activateLeft(); } else { openSchedule(); } break;
      case KEY.INFO: if (focus === 'channels') { openSchedule(); } break;
      case KEY.ENTER: if (focus === 'left') { activateLeft(); } else { play(); } break;
      case KEY.RED: toggleFavourite(); break;
      case KEY.GREEN: switchMode(); break;
      case KEY.YELLOW: startSearch(); break;
      case KEY.BACK: case KEY.ESC:
        if (query) { clearSearch(); }
        else if (focus === 'channels') { focus = 'left'; render(); }
        else { exitApp(); }
        break;
      default: return;
    }
    e.preventDefault();
  }

  function init() {
    hasAv = !!(window.webapis && webapis.avplay);
    ['ChannelUp', 'ChannelDown', 'MediaStop', 'Info', 'ColorF0Red', 'ColorF1Green', 'ColorF2Yellow'].forEach(function (name) {
      try { tizen.tvinputdevice.registerKey(name); } catch (e) { /* not on a TV */ }
    });
    document.addEventListener('keydown', onKey);
    $('search').addEventListener('input', onSearchInput);
    $('search').addEventListener('blur', endSearch);
    document.addEventListener('visibilitychange', function () { if (document.hidden && playing) { stop(); } });
    setInterval(tick, 30000);
    loadLeft();
  }

  window.onload = init;
})();
