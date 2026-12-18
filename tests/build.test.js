const test = require('node:test');
const assert = require('node:assert');
const { clip, extraOf, compact, buildOutput } = require('../tools/lib/build');

const H = 3600;
const p = (start, stop, title, more) => Object.assign({ start, stop, title, sub: '', episode: '', desc: '' }, more);

test('clip shortens at a word boundary and adds an ellipsis', () => {
  assert.strictEqual(clip('short', 20), 'short');
  const out = clip('The two villas compete in a game of charades while everyone watches closely', 40);
  assert.ok(out.length <= 40 && out.endsWith('…') && !out.includes('  '));
  assert.strictEqual(clip('x'.repeat(50), 10), 'x'.repeat(9) + '…');
});

test('extraOf joins episode and a sub-title that differs from the title', () => {
  assert.strictEqual(extraOf(p(0, 1, 'Show', { episode: 'S01E02', sub: 'Pilot' })), 'S01E02 Pilot');
  assert.strictEqual(extraOf(p(0, 1, 'Show', { sub: 'show' })), '');
  assert.strictEqual(extraOf(p(0, 1, 'Show')), '');
});

test('compact sorts, windows, drops overlaps and flags highlights', () => {
  const rows = compact([
    p(3 * H, 4 * H, 'Later'),
    p(1 * H, 2 * H, 'Love Island USA', { desc: 'd' }),
    p(1 * H, 2 * H, 'Duplicate of the same slot'),
    p(1.5 * H, 2.5 * H, 'Overlap'),
    p(2 * H, 3 * H, 'Middle', { sub: 'Temptation Island special' }),
    p(-5 * H, -4 * H, 'Too old'),
    p(30 * H, 31 * H, 'Too far'),
  ], { from: 0, to: 24 * H, highlight: ['love island', 'Temptation Island'] });
  assert.deepStrictEqual(rows.map((r) => r[2]), ['Love Island USA', 'Middle', 'Later']);
  assert.deepStrictEqual(rows.map((r) => r[5]), [1, 1, 0]);
  assert.deepStrictEqual(rows[0], [1 * H, 2 * H, 'Love Island USA', '', 'd', 1]);
});

test('compact keeps a programme that is already running at the window start', () => {
  const rows = compact([p(-1 * H, 1 * H, 'Running')], { from: 0, to: H, highlight: [] });
  assert.strictEqual(rows.length, 1);
});

const curated = {
  title: 'Reality TV',
  highlight: ['Love Island'],
  genres: [{ id: 'islands', title: 'Islands', enabled: true }, { id: 'reality', title: 'Reality', enabled: true }, { id: 'crime', title: 'Crime', enabled: false }],
  channels: [
    { name: 'Zed Reality', genre: 'reality', url: 'u1', guide: { feed: 'F/us', id: 'z' }, logo: 'l', country: 'US' },
    { name: 'alpha reality', genre: 'reality', url: 'u2' },
    { name: 'World of Love Island', genre: 'islands', url: 'u3', guide: { feed: 'F/us', id: 'w' }, subs: 'sv' },
    { name: 'Crime One', genre: 'crime', url: 'u4' },
    { name: 'Retired', genre: 'reality', url: 'u5', guide: { feed: 'F/us', id: 'gone' } },
    { name: 'Dead Direct', genre: 'reality', url: 'u6' },
    { name: 'Other Feed', genre: 'reality', url: 'u7', guide: { feed: 'G/all', id: 'q' } },
  ],
};

test('buildOutput orders by genre then name, drops retired and dead, keeps failed-feed channels', () => {
  const now = 100 * H;
  const { data, report } = buildOutput(curated, {
    now,
    progsByFeed: new Map([['F/us', new Map([['w', [p(now - H, now + H, 'Love Island')]], ['z', []]])]]),
    feedChannels: new Map([['F/us', new Set(['w', 'z'])]]),      // G/all failed to download
    deadUrls: new Set(['u6']),
  });
  assert.deepStrictEqual(data.channels.map((c) => c.name), ['World of Love Island', 'alpha reality', 'Other Feed', 'Zed Reality']);
  assert.deepStrictEqual(data.groups, [{ id: 'islands', title: 'Islands' }, { id: 'reality', title: 'Reality' }]);
  assert.strictEqual(data.generated, now);
  assert.deepStrictEqual(data.channels[0], { name: 'World of Love Island', group: 'islands', url: 'u3', subs: 'sv', guide: [[now - H, now + H, 'Love Island', '', '', 1]] });
  assert.deepStrictEqual(data.channels[3], { name: 'Zed Reality', group: 'reality', url: 'u1', logo: 'l', country: 'US', guide: [] });
  assert.strictEqual(report.kept, 4);
  assert.strictEqual(report.withGuide, 1);
  assert.deepStrictEqual(report.dropped, ['Retired: no longer in F/us', 'Dead Direct: stream is gone']);
  assert.deepStrictEqual(report.noGuide, ['Zed Reality', 'alpha reality', 'Other Feed']);
});
