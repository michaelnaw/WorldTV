const test = require('node:test');
const assert = require('node:assert/strict');
const Catalog = require('../app/catalog');
const M3U = require('../app/m3u');
const { availableLanguages } = require('../tools/lib/languages');

test('merge across sources by channel ID, retaining alternate options and distinct regional feeds', () => {
  const cat = Catalog.create();
  cat.add(M3U.parse('#EXTINF:-1 tvg-id="A.il@SD",A (720p)\nhttp://a\n#EXTINF:-1 tvg-id="A.il@East",A\nhttp://east', true));
  cat.add(M3U.parse('#EXTINF:-1 tvg-id="A.il",A\n#EXTVLCOPT:http-user-agent=TV\nhttp://b\n#EXTINF:-1,A\nhttp://a', true));
  assert.deepEqual(cat.list.map(c => c.url), ['http://a', 'http://east']);
  assert.deepEqual(cat.list[0].alternatives, [{ url: 'http://b', ua: 'TV' }]);
});

test('provider suffixes and resolution labels collapse, countries stay separate', () => {
  const cat = Catalog.create();
  cat.add(M3U.parse('#EXTINF:-1 tvg-country="US",A - Samsung\nhttps://a\n#EXTINF:-1 tvg-country="US",A (720p)\nhttps://b\n#EXTINF:-1 tvg-country="UK",A\nhttps://c\n#EXTINF:-1,D\nfile:///bad', true));
  assert.deepEqual(cat.list.map(c => c.url), ['https://a', 'https://c']);
  assert.equal(cat.list[0].alternatives[0].url, 'https://b');
});

test('language menu includes only valid codes with playlist entries', () => {
  const en = { code: 'eng', name: 'English' }, he = { code: 'heb', name: 'Hebrew' };
  assert.deepEqual(availableLanguages([en, he, { code: 'fra', name: 'French' }, { code: '../', name: 'English' }],
    '#EXTINF:-1 group-title="English;Hebrew",News'), [en, he]);
});
