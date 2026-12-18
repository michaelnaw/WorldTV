const test = require('node:test');
const assert = require('node:assert');
const M3U = require('../app/m3u.js');

test('parses name, group, logo, country and url', () => {
  const out = M3U.parse('#EXTM3U\n#EXTINF:-1 tvg-id="5Gold.il@SD" tvg-logo="http://x/l.png" group-title="Sports",5Gold (1080p)\nhttp://s/a.m3u8\n');
  assert.deepStrictEqual(out, [{ name: '5Gold (1080p)', group: 'Sports', logo: 'http://x/l.png', country: 'IL', ua: '', url: 'http://s/a.m3u8' }]);
});

test('reads the country from ids with and without a feed suffix', () => {
  assert.strictEqual(M3U.parse('#EXTINF:-1 tvg-id="BBC.News.uk",A\nhttp://s/a')[0].country, 'UK');
  assert.strictEqual(M3U.parse('#EXTINF:-1 tvg-id="",A\nhttp://s/a')[0].country, '');
});

test('keeps commas inside channel names', () => {
  const out = M3U.parse('#EXTINF:-1 tvg-id="x" group-title="News",News, Weather & More\nhttp://s/n.m3u8');
  assert.strictEqual(out[0].name, 'News, Weather & More');
});

test('uses the first of several groups', () => {
  const out = M3U.parse('#EXTINF:-1 group-title="News;Business",Biz\nhttp://s/b.m3u8');
  assert.strictEqual(out[0].group, 'News');
});

test('reads the user agent option and skips other option lines', () => {
  const out = M3U.parse('#EXTINF:-1 group-title="General",Chan\n#EXTVLCOPT:http-referrer=https://r/\n#EXTVLCOPT:http-user-agent=UA/1.0 (X)\nhttp://s/c.m3u8');
  assert.strictEqual(out.length, 1);
  assert.strictEqual(out[0].ua, 'UA/1.0 (X)');
  assert.strictEqual(out[0].url, 'http://s/c.m3u8');
});

test('handles CRLF, blank lines and entries without attributes', () => {
  const out = M3U.parse('#EXTM3U\r\n\r\n#EXTINF:-1,Plain\r\nhttp://s/p.m3u8\r\n');
  assert.deepStrictEqual(out, [{ name: 'Plain', group: '', logo: '', country: '', ua: '', url: 'http://s/p.m3u8' }]);
});

test('ignores urls with no preceding EXTINF and empty input', () => {
  assert.deepStrictEqual(M3U.parse('http://s/orphan.m3u8\n'), []);
  assert.deepStrictEqual(M3U.parse(''), []);
});
