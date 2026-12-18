const test = require('node:test');
const assert = require('node:assert');
const Search = require('../app/search.js');

const list = [{ name: 'BBC News' }, { name: 'BBC World Service' }, { name: 'Sky News Arabia' }, { name: 'כאן 11' }];
const names = (q) => Search.filter(list, q).map((c) => c.name);

test('empty or blank query returns the same list', () => {
  assert.strictEqual(Search.filter(list, ''), list);
  assert.strictEqual(Search.filter(list, '   '), list);
  assert.strictEqual(Search.filter(list, undefined), list);
});

test('matches case-insensitively anywhere in the name', () => {
  assert.deepStrictEqual(names('news'), ['BBC News', 'Sky News Arabia']);
});

test('every word must match, in any order', () => {
  assert.deepStrictEqual(names('news bbc'), ['BBC News']);
  assert.deepStrictEqual(names('bbc zzz'), []);
});

test('works with non-latin names', () => {
  assert.deepStrictEqual(names('כאן'), ['כאן 11']);
});

test('optional textOf adds searchable text per channel', () => {
  const guide = { 'BBC News': 'Newsnight', 'Sky News Arabia': 'Love Island USA' };
  const out = Search.filter(list, 'love island', (c) => guide[c.name] || '').map((c) => c.name);
  assert.deepStrictEqual(out, ['Sky News Arabia']);
  assert.deepStrictEqual(Search.filter(list, 'bbc night', (c) => guide[c.name] || '').map((c) => c.name), ['BBC News']);
});
