const test = require('node:test');
const assert = require('node:assert');
const Favorites = require('../app/favorites.js');

function stub(initial) {
  const data = Object.assign({}, initial);
  return { data, getItem: (k) => (k in data ? data[k] : null), setItem: (k, v) => { data[k] = v; } };
}
const A = { name: 'A', group: 'News', logo: 'l', country: 'IL', ua: '', url: 'http://a' };
const B = { name: 'B', url: 'http://b' };

test('toggle adds, persists, then removes', () => {
  const s = stub();
  const f = Favorites.create(s, 'k');
  assert.strictEqual(f.toggle(A), true);
  assert.strictEqual(f.has('http://a'), true);
  assert.deepStrictEqual(JSON.parse(s.data.k), [A]);
  assert.strictEqual(f.toggle(A), false);
  assert.strictEqual(f.has('http://a'), false);
  assert.deepStrictEqual(JSON.parse(s.data.k), []);
});

test('loads existing favourites and keeps insertion order', () => {
  const f = Favorites.create(stub({ k: JSON.stringify([A]) }), 'k');
  f.toggle(B);
  assert.deepStrictEqual(f.list().map((c) => c.name), ['A', 'B']);
  assert.strictEqual(f.list()[1].group, '');
});

test('list returns a copy', () => {
  const f = Favorites.create(stub(), 'k');
  f.toggle(A);
  f.list().pop();
  assert.strictEqual(f.list().length, 1);
});

test('survives corrupt or non-array stored data and failing storage', () => {
  assert.deepStrictEqual(Favorites.create(stub({ k: '{oops' }), 'k').list(), []);
  assert.deepStrictEqual(Favorites.create(stub({ k: '{"a":1}' }), 'k').list(), []);
  const broken = { getItem: () => { throw new Error('x'); }, setItem: () => { throw new Error('x'); } };
  const f = Favorites.create(broken, 'k');
  assert.strictEqual(f.toggle(A), true);
  assert.strictEqual(f.has('http://a'), true);
});

test('channels from the curated list are remembered as curated', () => {
  const s = stub();
  const f = Favorites.create(s, 'k');
  f.toggle(Object.assign({}, A, { guide: [] }));
  f.toggle(B);
  assert.deepStrictEqual(f.list().map((c) => c.curated), [true, undefined]);
  assert.strictEqual('guide' in f.list()[0], false);
  const again = Favorites.create(s, 'k');          // re-adding a stored curated favourite keeps the mark
  const stored = again.list()[0];
  again.toggle(stored);
  again.toggle(stored);
  assert.strictEqual(again.list()[1].curated, true);
});

test('recent channels persist newest first, retain alternatives and omit schedules', () => {
  const s = stub();
  const recent = Favorites.create(s, 'recent');
  for (let i = 0; i < 22; i++) { recent.remember({ ...A, url: 'https://' + i }); }
  const alternatives = [{ url: 'https://other', ua: 'UA' }];
  recent.remember({ ...A, url: 'https://5', guide: [], alternatives });
  const list = Favorites.create(s, 'recent').list();
  assert.equal(list.length, 20);
  assert.equal(list[0].url, 'https://5');
  assert.equal(list[0].guide, undefined);
  assert.deepEqual(list[0].alternatives, alternatives);
  assert.equal(list[1].url, 'https://21');
  assert.equal(list[19].url, 'https://2');
  assert.equal(new Set(list.map(c => c.url)).size, 20);
});
