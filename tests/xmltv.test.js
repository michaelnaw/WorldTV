const test = require('node:test');
const assert = require('node:assert');
const { unescapeXml, parseTime, programmes, channelIds, generatedAt } = require('../tools/lib/xmltv');

const XML = `<?xml version="1.0"?><tv>
  <channel id="a1"><display-name>A</display-name></channel>
  <channel id="b&amp;2"><display-name>B</display-name></channel>
  <programme channel="a1" start="20261218160000 +0000" stop="20261218165100 +0000">
    <title>Love Island: UK</title>
    <sub-title>Episode 26</sub-title>
    <desc>Two villas &amp; a game;
      Craig hopes.</desc>
    <episode-num system="original-air-date">20170101</episode-num>
    <episode-num system="onscreen">S03E26</episode-num>
  </programme>
  <programme channel="zz" start="20261218160000 +0000" stop="20261218170000 +0000"><title>Other</title></programme>
  <programme start="20261218170000 +0000" stop="20261218180000 +0000" channel="b&amp;2"><title>Tom &#38; Jerry &#x263A;</title></programme>
  <programme channel="a1" start="bad" stop="20261218180000 +0000"><title>Broken</title></programme>
  <programme channel="a1" start="20261218180000 +0000" stop="20261218170000 +0000"><title>Backwards</title></programme>
  <programme channel="a1" start="20261218190000 +0000" stop="20261218200000 +0000"><title></title></programme>
</tv>`;

test('parseTime handles UTC, offsets and missing seconds', () => {
  assert.strictEqual(parseTime('20261218160000 +0000'), Date.UTC(2026, 11, 18, 16) / 1000);
  assert.strictEqual(parseTime('20261218180000 +0200'), Date.UTC(2026, 11, 18, 16) / 1000);
  assert.strictEqual(parseTime('20261218103000 -0530'), Date.UTC(2026, 11, 18, 16) / 1000);
  assert.strictEqual(parseTime('202612181600'), Date.UTC(2026, 11, 18, 16) / 1000);
  assert.ok(Number.isNaN(parseTime('nope')));
  assert.ok(Number.isNaN(parseTime(undefined)));
});

test('unescapeXml decodes named and numeric entities and leaves unknown ones', () => {
  assert.strictEqual(unescapeXml('a &amp; b &lt;c&gt; &quot;d&quot; &apos;e&apos; &#65;&#x42; &nope; &#0;'), 'a & b <c> "d" \'e\' AB &nope; &#0;');
});

test('programmes yields only wanted channels and skips malformed entries', () => {
  const out = [...programmes(XML, new Set(['a1', 'b&2']))];
  assert.strictEqual(out.length, 2);
  assert.deepStrictEqual(out[0], {
    channel: 'a1', start: Date.UTC(2026, 11, 18, 16) / 1000, stop: Date.UTC(2026, 11, 18, 16, 51) / 1000,
    title: 'Love Island: UK', sub: 'Episode 26', episode: 'S03E26', desc: 'Two villas & a game; Craig hopes.',
  });
  assert.strictEqual(out[1].channel, 'b&2');
  assert.strictEqual(out[1].title, 'Tom & Jerry ☺');
  assert.strictEqual(out[1].episode, '');
});

test('channelIds lists declared channels', () => {
  assert.deepStrictEqual([...channelIds(XML)], ['a1', 'b&2']);
});

test('generatedAt reads the feed timestamp when present', () => {
  assert.strictEqual(generatedAt('<?xml version="1.0"?><tv generator-info-name="x" generated-ts="1797611645"><channel id="a"/></tv>'), 1797611645);
  assert.ok(Number.isNaN(generatedAt(XML)));
});
