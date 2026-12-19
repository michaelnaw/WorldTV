const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

// Drive the packaged app through key events, including late AVPlay callbacks.
function launch() {
  const storage = { 'wtv.left.countries': 'all' }, opened = [], timers = new Map();
  const elements = {};
  let keydown, listener;
  function element() {
    return {
      children: [{}, {}, {}, {}], style: {}, addEventListener() {},
      insertBefore() {}, removeChild() {}, getElementsByTagName() { return []; }
    };
  }
  const avplay = {
    open(url) { opened.push(url); }, stop() {}, close() {}, play() {},
    setDisplayRect() {}, setListener(l) { listener = l; }, prepareAsync(ok) { ok(); }
  };
  const env = {
    webapis: { avplay }, navigator: {},
    document: {
      body: {}, createElement: element,
      getElementById(id) { return elements[id] ||= element(); },
      addEventListener(name, fn) { if (name === 'keydown') { keydown = fn; } }
    },
    localStorage: { getItem: k => storage[k], setItem(k, v) { storage[k] = v; } },
    setInterval() {}, setTimeout(fn, delay) { timers.set(fn, delay); return fn; },
    clearTimeout(fn) { timers.delete(fn); },
    XMLHttpRequest: class {
      open(method, url) { this.url = url; }
      send() {
        this.status = 200;
        if (this.url.endsWith('countries.json')) { this.responseText = '[{"name":"Israel","code":"IL"}]'; }
        else if (this.url.endsWith('index.m3u')) { this.responseText = '#EXTINF:-1 tvg-id="One.il@SD",One\nhttps://one\n#EXTINF:-1,Two\nhttps://two'; }
        else if (this.url.includes('Free-TV')) { this.responseText = '#EXTINF:-1 tvg-id="One.il",One\nhttps://backup'; }
        else { this.status = 503; }
        this.onload();
      }
    }
  };
  env.window = env;
  vm.createContext(env);
  for (const name of ['m3u', 'catalog', 'favorites', 'guide', 'search', 'app']) {
    vm.runInContext(fs.readFileSync(require.resolve('../app/' + name + '.js'), 'utf8'), env);
  }
  env.onload();
  const key = keyCode => keydown({ keyCode, preventDefault() {} });
  key(13); key(13);
  return {
    key, storage, opened, listener: () => listener,
    run(delay) { for (const [fn, ms] of [...timers]) { if (delay === ms) { timers.delete(fn); fn(); } } }
  };
}

test('partial download, playback fallback, history and favourites use the logical channel', () => {
  const tv = launch(), stale = tv.listener();
  stale.onerror('error');
  stale.onstreamcompleted();
  tv.run(0);
  assert.deepEqual(tv.opened, ['https://one', 'https://backup']);
  stale.oncurrentplaytime(100);
  assert.equal(tv.storage['wtv.recent'], undefined);
  tv.listener().oncurrentplaytime(100);
  tv.key(403);
  for (const key of ['wtv.recent', 'wtv.favs']) {
    const [item] = JSON.parse(tv.storage[key]);
    assert.equal(item.url, 'https://one');
    assert.equal(item.alternatives[0].url, 'https://backup');
  }
  tv.listener().onerror('failed');
  tv.run(0);
  assert.equal(tv.opened.length, 2);
});

test('Back and channel changes cancel retries after startup timeout', () => {
  for (const key of [10009, 40]) {
    const tv = launch();
    tv.run(20000);
    tv.key(key);
    tv.run(0);
    assert.deepEqual(tv.opened, key === 40 ? ['https://one', 'https://two'] : ['https://one']);
    assert.equal(tv.storage['wtv.recent'], undefined);
  }
});
