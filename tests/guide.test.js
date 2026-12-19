const test = require('node:test');
const assert = require('node:assert');
const Guide = require('../app/guide.js');

const H = 3600;
// 10:00-11:00 A, 11:00-12:00 B, (gap) 13:00-14:00 C
const list = [[10 * H, 11 * H, 'A', 'S1E1', 'desc a', 0], [11 * H, 12 * H, 'B', '', '', 1], [13 * H, 14 * H, 'C', '', '', 0]];

test('indexAt finds the running programme, start inclusive and stop exclusive', () => {
  assert.strictEqual(Guide.indexAt(list, 10 * H), 0);
  assert.strictEqual(Guide.indexAt(list, 11 * H - 1), 0);
  assert.strictEqual(Guide.indexAt(list, 11 * H), 1);
  assert.strictEqual(Guide.indexAt(list, 12.5 * H), -1);
  assert.strictEqual(Guide.indexAt(list, 9 * H), -1);
  assert.strictEqual(Guide.indexAt(list, 15 * H), -1);
  assert.strictEqual(Guide.indexAt([], 10 * H), -1);
});

test('nowNext covers running, gap, before-first and after-last', () => {
  assert.deepStrictEqual(Guide.nowNext(list, 10.5 * H), { now: list[0], next: list[1] });
  assert.deepStrictEqual(Guide.nowNext(list, 11.5 * H), { now: list[1], next: list[2] });
  assert.deepStrictEqual(Guide.nowNext(list, 12.5 * H), { now: null, next: list[2] });
  assert.deepStrictEqual(Guide.nowNext(list, 9 * H), { now: null, next: list[0] });
  assert.deepStrictEqual(Guide.nowNext(list, 13.5 * H), { now: list[2], next: null });
  assert.deepStrictEqual(Guide.nowNext(list, 20 * H), { now: null, next: null });
  assert.deepStrictEqual(Guide.nowNext([], 10 * H), { now: null, next: null });
});

test('upcoming starts with the running programme', () => {
  assert.deepStrictEqual(Guide.upcoming(list, 11.5 * H).map((r) => r[2]), ['B', 'C']);
  assert.deepStrictEqual(Guide.upcoming(list, 12 * H).map((r) => r[2]), ['C']);
  assert.deepStrictEqual(Guide.upcoming(list, 14 * H), []);
});

test('progress is a clamped percentage', () => {
  assert.strictEqual(Guide.progress(list[0], 10 * H), 0);
  assert.strictEqual(Guide.progress(list[0], 10.25 * H), 25);
  assert.strictEqual(Guide.progress(list[0], 12 * H), 100);
  assert.strictEqual(Guide.progress(list[0], 9 * H), 0);
  assert.strictEqual(Guide.progress([5, 5, 'x', '', '', 0], 5), 0);
});

test('hhmm formats local time with leading zeros', () => {
  const d = new Date(2026, 11, 18, 7, 5, 0);
  assert.strictEqual(Guide.hhmm(d.getTime() / 1000), '07:05');
  assert.strictEqual(Guide.hhmm(new Date(2026, 11, 18, 23, 59).getTime() / 1000), '23:59');
});

test('titleOf appends the episode text when present', () => {
  assert.strictEqual(Guide.titleOf(list[0]), 'A · S1E1');
  assert.strictEqual(Guide.titleOf(list[1]), 'B');
});

test('searchText lists titles within the horizon, including the running one', () => {
  assert.strictEqual(Guide.searchText(list, 10.5 * H, 1 * H), 'A S1E1 B ');
  assert.strictEqual(Guide.searchText(list, 10.5 * H, 6 * H), 'A S1E1 B  C ');
  assert.strictEqual(Guide.searchText(list, 20 * H, 6 * H), '');
});

test('parse maps the published file to channel objects and rejects junk', () => {
  const text = JSON.stringify({ v: 1, groups: [{ id: 'r', title: 'Reality' }], channels: [
    { name: 'A', group: 'r', url: 'http://a', logo: 'l', subs: 'Swedish', guide: [[1, 2, 'T', '', '', 0]] },
    { name: 'B', group: 'zz', url: 'http://b' },
    { name: 'no url' }, null,
  ] });
  assert.deepStrictEqual(Guide.parse(text), [
    { name: 'A', genre: 'r', group: 'Reality', logo: 'l', country: '', ua: '', url: 'http://a', subs: 'Swedish', guide: [[1, 2, 'T', '', '', 0]] },
    { name: 'B', genre: 'zz', group: '', logo: '', country: '', ua: '', url: 'http://b', subs: '', guide: [] },
  ]);
  assert.strictEqual(Guide.parse('<html>'), null);
  assert.strictEqual(Guide.parse('{"channels":5}'), null);
  assert.strictEqual(Guide.parse('null'), null);
});

test('parse survives malformed groups and guide rows', () => {
  const text = JSON.stringify({ groups: [null, { title: 'no id' }, { id: 'r', title: 'Reality' }], channels: [
    { name: 'A', group: 'r', url: 'http://a', guide: [[1, 2, 'ok'], 'junk', null, [5, 4, 'backwards'], ['x', 2, 'bad start'], [3, 4, 7], [6, 7, 'T', 9, null, 'yes']] },
    { name: 'B', group: 'r', url: 'http://b', guide: 'nope' },
  ] });
  const out = Guide.parse(text);
  assert.strictEqual(out[0].group, 'Reality');
  assert.deepStrictEqual(out[0].guide, [[1, 2, 'ok', '', '', 0], [6, 7, 'T', '', '', 1]]);
  assert.deepStrictEqual(out[1].guide, []);
  assert.deepStrictEqual(Guide.parse('{"groups":"x","channels":[]}'), []);
});

test('sections share a guide, with only current programmes on What’s On Now', () => {
  const channels = ['crime', 'trash', 'reality_other', 'islands', 'lifestyle', 'reality'].map((genre, i) =>
    ({ genre, guide: i === 2 ? [] : [[i, i + 3, 'Title']] }));
  assert.deepStrictEqual(Guide.section(channels, 'now', 3), [channels[1], channels[3]]);
  assert.deepStrictEqual(Guide.section(channels, 'reality', 3), channels.slice(3));
  for (const c of channels.slice(0, 3)) { assert.deepStrictEqual(Guide.section(channels, c.genre, 3), [c]); }
});
