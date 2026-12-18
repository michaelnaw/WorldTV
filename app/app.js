/* World TV - remote-friendly browser for the public iptv-org channel lists.
   Written in ES5 on purpose: the 2018 Tizen engine is Chromium 56. */
(function () {
  'use strict';

  var BASE = 'https://iptv-org.github.io/';
  var VISIBLE = 12;                 // rows per list
  var KEY = { LEFT: 37, UP: 38, RIGHT: 39, DOWN: 40, ENTER: 13, BACK: 10009, ESC: 27,
              CH_UP: 427, CH_DOWN: 428, PLAY: 415, PAUSE: 19, STOP: 413, PLAYPAUSE: 10252 };

  var countries = [], channels = [];
  var ci = 0, chi = 0;              // selected indexes
  var focus = 'countries';          // 'countries' | 'channels'
  var playing = false, playToken = 0, prepTimer = null, bannerTimer = null, statusTimer = null;
  var loadedCode = null, loadToken = 0, loadTimer = null;
  var hasAv = false;

  function $(id) { return document.getElementById(id); }
  function store(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function recall(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }

  function get(url, ok, fail) {
    var x = new XMLHttpRequest();
    x.open('GET', url, true);
    x.timeout = 20000;
    x.onload = function () { if (x.status >= 200 && x.status < 300) { ok(x.responseText); } else { fail(x.status); } };
    x.onerror = x.ontimeout = function () { fail(0); };
    x.send();
  }

  /* ---------- lists ---------- */

  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }

  function renderList(el, items, sel, nameOf, subOf, emptyText) {
    if (!items.length) { el.innerHTML = '<div class="empty">' + esc(emptyText) + '</div>'; return; }
    var start = Math.max(0, Math.min(sel - Math.floor(VISIBLE / 2), items.length - VISIBLE));
    var end = Math.min(items.length, start + VISIBLE), html = '', i;
    for (i = start; i < end; i++) {
      html += '<div class="row' + (i === sel ? ' sel' : '') + '"><span class="name">' + esc(nameOf(items[i])) +
              '</span><span class="sub">' + esc(subOf(items[i])) + '</span></div>';
    }
    el.innerHTML = html;
  }

  function render() {
    $('colCountries').className = 'col' + (focus === 'countries' ? ' active' : '');
    $('colChannels').className = 'col' + (focus === 'channels' ? ' active' : '');
    renderList($('listCountries'), countries, ci, function (c) { return c.name; }, function (c) { return c.code; }, 'Loading countries…');
    renderList($('listChannels'), channels, chi, function (c) { return c.name; }, function (c) { return c.group; }, channelsEmptyText);
    var c = countries[ci];
    $('channelsTitle').textContent = c ? (c.name + (channels.length ? ' · ' + (chi + 1) + ' / ' + channels.length : '')) : 'Channels';
  }
  var channelsEmptyText = '';

  /* ---------- data ---------- */

  function loadChannels() {
    var c = countries[ci];
    if (!c || c.code === loadedCode) { return; }
    var token = ++loadToken, code = c.code;
    channels = []; chi = 0; loadedCode = null;
    channelsEmptyText = 'Loading…';
    render();
    get(BASE + 'iptv/countries/' + code.toLowerCase() + '.m3u', function (text) {
      if (token !== loadToken) { return; }
      channels = M3U.parse(text);
      loadedCode = code;
      channelsEmptyText = 'No channels listed for this country';
      var last = recall('wtv.channel.' + code), i;
      if (last) { for (i = 0; i < channels.length; i++) { if (channels[i].url === last) { chi = i; break; } } }
      render();
    }, function (status) {
      if (token !== loadToken) { return; }
      channelsEmptyText = status === 404 ? 'No channels listed for this country' : 'Could not load the channel list (network error)';
      render();
    });
  }

  function scheduleLoad() {           // debounce while scrolling through countries
    clearTimeout(loadTimer);
    channels = []; chi = 0; loadedCode = null; loadToken++;
    channelsEmptyText = '';
    loadTimer = setTimeout(loadChannels, 400);
  }

  function guessCountry() {
    var saved = recall('wtv.country');
    if (saved) { return saved; }
    var lang = (navigator.language || '');
    var m = /[-_]([A-Za-z]{2})$/.exec(lang);
    return m ? m[1].toUpperCase() : '';
  }

  function loadCountries() {
    get(BASE + 'api/countries.json', function (text) {
      var list;
      try { list = JSON.parse(text); } catch (e) { list = []; }
      list.sort(function (a, b) { return a.name < b.name ? -1 : a.name > b.name ? 1 : 0; });
      countries = list;
      var want = guessCountry(), i;
      for (i = 0; i < countries.length; i++) { if (countries[i].code === want) { ci = i; break; } }
      render();
      loadChannels();
    }, function () {
      $('listCountries').innerHTML = '<div class="empty">Could not load the country list. Check the TV\'s internet connection and press OK to retry.</div>';
    });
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
    var ch = channels[chi], c = countries[ci];
    if (!ch) { return; }
    $('bannerName').textContent = ch.name;
    $('bannerInfo').textContent = (c ? c.name : '') + (ch.group ? ' · ' + ch.group : '') + ' · ' + (chi + 1) + ' / ' + channels.length + '   (▲▼ change channel, BACK list)';
    $('banner').style.display = 'block';
    clearTimeout(bannerTimer);
    bannerTimer = setTimeout(function () { $('banner').style.display = 'none'; }, 5000);
  }

  function screensaver(on) {
    try { webapis.appcommon.setScreenSaver(on ? webapis.appcommon.AppCommonScreenSaverState.SCREEN_SAVER_ON : webapis.appcommon.AppCommonScreenSaverState.SCREEN_SAVER_OFF); } catch (e) {}
  }

  function closePlayer() {
    clearTimeout(prepTimer);
    if (hasAv) {
      try { webapis.avplay.stop(); } catch (e) {}
      try { webapis.avplay.close(); } catch (e2) {}
    } else {
      var v = $('html5video');
      try { v.pause(); v.removeAttribute('src'); v.load(); } catch (e3) {}
    }
  }

  function playFailed(token, why) {
    if (token !== playToken) { return; }
    closePlayer();
    showStatus('Stream unavailable' + (why ? ' (' + why + ')' : '') + ' — press ▲▼ for another channel', 0);
  }

  function play() {
    var ch = channels[chi];
    if (!ch) { return; }
    var token = ++playToken;
    playing = true;
    document.body.className = 'playing';
    store('wtv.country', countries[ci].code);
    store('wtv.channel.' + countries[ci].code, ch.url);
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
        try { webapis.avplay.setDisplayMethod('PLAYER_DISPLAY_MODE_LETTER_BOX'); } catch (e0) {}
        if (ch.ua) { try { webapis.avplay.setStreamingProperty('USER_AGENT', ch.ua); } catch (e1) {} }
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
    playToken++;
    playing = false;
    closePlayer();
    screensaver(true);
    $('av').className = ''; $('html5video').className = '';
    $('banner').style.display = 'none';
    showStatus('', 0);
    document.body.className = '';
    focus = 'channels';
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
    if (focus === 'countries') {
      if (!countries.length) { return; }
      var n = clamp(ci + d, countries.length);
      if (n !== ci) { ci = n; scheduleLoad(); }
    } else if (channels.length) {
      chi = clamp(chi + d, channels.length);
    }
    render();
  }

  function exitApp() {
    try { tizen.application.getCurrentApplication().exit(); } catch (e) {}
  }

  function onKey(e) {
    var k = e.keyCode;
    if (playing) {
      if (k === KEY.BACK || k === KEY.ESC || k === KEY.STOP) { stop(); }
      else if (k === KEY.UP || k === KEY.CH_UP) { zap(-1); }
      else if (k === KEY.DOWN || k === KEY.CH_DOWN) { zap(1); }
      else if (k === KEY.ENTER) { showBanner(); }
      e.preventDefault();
      return;
    }
    switch (k) {
      case KEY.UP: move(-1); break;
      case KEY.DOWN: move(1); break;
      case KEY.CH_UP: move(-VISIBLE); break;
      case KEY.CH_DOWN: move(VISIBLE); break;
      case KEY.LEFT: focus = 'countries'; render(); break;
      case KEY.RIGHT:
        if (channels.length) { focus = 'channels'; render(); } else { clearTimeout(loadTimer); loadChannels(); }
        break;
      case KEY.ENTER:
        if (!countries.length) { loadCountries(); }
        else if (focus === 'countries') { clearTimeout(loadTimer); loadChannels(); if (channels.length) { focus = 'channels'; render(); } }
        else { play(); }
        break;
      case KEY.BACK: case KEY.ESC:
        if (focus === 'channels') { focus = 'countries'; render(); } else { exitApp(); }
        break;
      default: return;
    }
    e.preventDefault();
  }

  function init() {
    hasAv = !!(window.webapis && webapis.avplay);
    try {
      ['ChannelUp', 'ChannelDown', 'MediaPlay', 'MediaPause', 'MediaStop', 'MediaPlayPause'].forEach(function (name) {
        try { tizen.tvinputdevice.registerKey(name); } catch (e) {}
      });
    } catch (e) {}
    document.addEventListener('keydown', onKey);
    document.addEventListener('visibilitychange', function () { if (document.hidden && playing) { stop(); } });
    render();
    loadCountries();
  }

  window.onload = init;
})();
