/* World TV - remote-friendly browser for the public iptv-org channel lists.
   Written in ES5 on purpose: the 2018 Tizen engine is Chromium 56. */
(function () {
  'use strict';

  var BASE = 'https://iptv-org.github.io/';
  var VISIBLE = 12;                 // rows per list
  var KEY = { LEFT: 37, UP: 38, RIGHT: 39, DOWN: 40, ENTER: 13, BACK: 10009, ESC: 27,
              CH_UP: 427, CH_DOWN: 428, STOP: 413, RED: 403, GREEN: 404, YELLOW: 405,
              IME_DONE: 65376, IME_CANCEL: 65385 };

  var safeStorage = {
    getItem: function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    setItem: function (k, v) { try { localStorage.setItem(k, v); } catch (e) { /* ignore */ } }
  };
  var favs = Favorites.create(safeStorage, 'wtv.favs');

  /* Left list = two fixed entries + countries or categories, depending on mode. */
  var FIXED = [
    { type: 'fav', key: 'fav', name: '★ Favourites', sub: '' },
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
  var hasAv = false;

  function $(id) { return document.getElementById(id); }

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

  function windowStart(sel, n) { return Math.max(0, Math.min(sel - Math.floor(VISIBLE / 2), n - VISIBLE)); }

  function renderLeft() {
    var start = windowStart(li, left.length), end = Math.min(left.length, start + VISIBLE), html = '', i;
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

  /* Channel rows are kept and reused between renders (keyed by index into the
     current `channels` array), so a logo that is already on screen is never
     reloaded just because the selection moved. */
  var rowCache = {}, rowsFor = null;

  function makeRow(ch) {
    var row = document.createElement('div');
    row.innerHTML = '<span class="logo">' + (isHttp(ch.logo) ? '<img data-src="' + esc(ch.logo) + '" alt="">' : '') + '</span>' +
                    '<span class="star"></span><span class="name">' + esc(ch.name) + '</span><span class="sub">' + esc(channelSub(ch)) + '</span>';
    return row;
  }

  function renderChannels() {
    var el = $('listChannels'), i, key, row, pos;
    clearTimeout(logoTimer);
    if (channels !== rowsFor || !channels.length) { rowCache = {}; rowsFor = channels; el.innerHTML = ''; }
    if (!channels.length) { el.innerHTML = '<div class="empty">' + esc(channelsEmptyText) + '</div>'; return; }
    var start = windowStart(chi, channels.length), end = Math.min(channels.length, start + VISIBLE);
    for (key in rowCache) {
      if (key < start || key >= end) { el.removeChild(rowCache[key]); delete rowCache[key]; }
    }
    for (i = start; i < end; i++) {
      row = rowCache[i];
      if (!row) { row = rowCache[i] = makeRow(channels[i]); }
      pos = el.children[i - start];
      if (pos !== row) { el.insertBefore(row, pos || null); }
      row.className = 'row' + (i === chi ? ' sel' : '');
      row.children[1].textContent = favs.has(channels[i].url) ? '★' : '';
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
    renderLeft();
    renderChannels();
    var item = left[li], t = item ? item.name : 'Channels';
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

  function applyFilter(keepUrl) {
    var i;
    channels = Search.filter(loaded, query);
    chi = 0;
    if (keepUrl) { for (i = 0; i < channels.length; i++) { if (channels[i].url === keepUrl) { chi = i; break; } } }
    if (!channels.length && loaded.length && query) { channelsEmptyText = 'No channel name matches “' + query + '”'; }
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

  /* force=true means the user pressed OK; the big "All channels" list only loads then. */
  function loadChannels(force) {
    var item = left[li];
    clearTimeout(loadTimer);
    if (!item || item.key === loadedKey) { return; }
    if (item.type === 'retry' || item.type === 'wait') { return; }
    if (item.type === 'fav') {
      channelsReady(item, favs.list(), 'No favourites yet. Press the red button on a channel to add it.');
      return;
    }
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
      loaded = favs.list();
      applyFilter(null);
      chi = Math.max(0, Math.min(keep, channels.length - 1));
      if (!channels.length) { focus = 'left'; channelsEmptyText = 'No favourites yet. Press the red button on a channel to add it.'; }
    }
    render();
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

  /* ---------- player ---------- */

  function showStatus(text, ms) {
    var s = $('status');
    clearTimeout(statusTimer);
    if (!text) { s.style.display = 'none'; return; }
    s.textContent = text; s.style.display = 'block';
    if (ms) { statusTimer = setTimeout(function () { s.style.display = 'none'; }, ms); }
  }

  function showBanner() {
    var ch = channels[chi], logo = $('bannerLogo');
    if (!ch) { return; }
    $('bannerName').textContent = (favs.has(ch.url) ? '★ ' : '') + ch.name;
    $('bannerInfo').textContent = [ch.country, ch.group, (chi + 1) + ' / ' + channels.length].filter(function (s) { return s; }).join(' · ') +
      '   (▲▼ channel · red favourite · BACK list)';
    logo.style.display = 'none';
    if (isHttp(ch.logo)) {
      logo.onload = function () { logo.style.display = 'block'; };
      logo.onerror = hideImg;
      logo.src = ch.logo;
    }
    $('banner').style.display = 'flex';
    clearTimeout(bannerTimer);
    bannerTimer = setTimeout(function () { $('banner').style.display = 'none'; }, 5000);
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
    screensaver(true);
    $('av').className = ''; $('html5video').className = '';
    $('banner').style.display = 'none';
    showStatus('', 0);
    document.body.className = '';
    if (item && item.type === 'fav') {      // favourites may have changed while playing
      loaded = favs.list();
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

  function onKey(e) {
    var k = e.keyCode;
    if (searching) {
      if (k === KEY.IME_DONE || k === KEY.IME_CANCEL || k === KEY.ENTER || k === KEY.BACK) { endSearch(); e.preventDefault(); }
      return;
    }
    if (playing) {
      if (k === KEY.BACK || k === KEY.ESC || k === KEY.STOP) { stop(); }
      else if (k === KEY.UP || k === KEY.CH_UP) { zap(-1); }
      else if (k === KEY.DOWN || k === KEY.CH_DOWN) { zap(1); }
      else if (k === KEY.ENTER) { showBanner(); }
      else if (k === KEY.RED) { toggleFavourite(); showBanner(); }
      e.preventDefault();
      return;
    }
    switch (k) {
      case KEY.UP: move(-1); break;
      case KEY.DOWN: move(1); break;
      case KEY.CH_UP: move(-VISIBLE); break;
      case KEY.CH_DOWN: move(VISIBLE); break;
      case KEY.LEFT: focus = 'left'; render(); break;
      case KEY.RIGHT: if (focus === 'left') { activateLeft(); } break;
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
    ['ChannelUp', 'ChannelDown', 'MediaStop', 'ColorF0Red', 'ColorF1Green', 'ColorF2Yellow'].forEach(function (name) {
      try { tizen.tvinputdevice.registerKey(name); } catch (e) { /* not on a TV */ }
    });
    document.addEventListener('keydown', onKey);
    $('search').addEventListener('input', onSearchInput);
    $('search').addEventListener('blur', endSearch);
    document.addEventListener('visibilitychange', function () { if (document.hidden && playing) { stop(); } });
    loadLeft();
  }

  window.onload = init;
})();
