import test from 'node:test';
import assert from 'node:assert/strict';
import { tellAboutANewVideo } from '../scripts/new-video.js';

const feed = (...videos) => `<feed>${videos.map(([title, published]) => `<entry><yt:videoId>${title}</yt:videoId><title>${title}</title><published>${published}</published></entry>`).join('')}</feed>`;

async function check(code, feedXml, stored) {
  const sent = [];
  const store = { get: (name) => stored[name], set: (name, value) => { stored[name] = value; } };
  await tellAboutANewVideo({ getFeed: async () => feedXml, store, send: (event, { text }) => sent.push(text), code });
  return sent;
}

test('the first video of a channel that had none is shown, and an old one that was left out of the answer is not', async () => {
  const stored = { 'newest-published': '2026-06-01T00:00:00+00:00', 'newest-is-from': 'A' };
  const other = { ...stored };
  assert.deepEqual(await check('B', feed(), stored), []);
  assert.deepEqual(await check('B', feed(), other), []);
  assert.deepEqual(await check('B', feed(['Very first', '2999-01-01T00:00:00+00:00']), other), ['Very first']);
  assert.deepEqual(await check('B', feed(['Old', '2020-01-01T00:00:00+00:00']), stored), []);
  assert.deepEqual(await check('B', feed(['First', '2999-01-01T00:00:00+00:00']), stored), ['First']);
});

test('a video remembered before links could be pasted counts only for the channel it is from', async () => {
  const before = { 'newest-published': '2026-01-01T00:00:00+00:00' };
  const oldVideo = ['Seen', '2026-01-01T00:00:00+00:00'];
  assert.deepEqual(await check('A', feed(['New', '2026-02-01T00:00:00+00:00'], oldVideo), { ...before }), ['New']);
  const changed = { ...before };
  assert.deepEqual(await check('B', feed(['Old video of B', '2026-05-01T00:00:00+00:00']), changed), []);
  assert.deepEqual(await check('B', feed(['New of B', '2026-06-01T00:00:00+00:00']), changed), ['New of B']);
});
