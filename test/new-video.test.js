import test from 'node:test';
import assert from 'node:assert/strict';
import { findNewestVideo, tellAboutANewVideo } from '../scripts/new-video.js';

const entry = (id, title, published) => `<entry><id>yt:video:${id}</id><yt:videoId>${id}</yt:videoId><title>${title}</title><published>${published}</published></entry>`;
const feed = (...entries) => `<feed><title>Channel name</title>${entries.join('')}</feed>`;
const memory = () => { const data = {}; return { get: (k) => data[k], set: (k, v) => { data[k] = v; } }; };

test('findNewestVideo picks the latest by date and decodes the title', () => {
  const xml = feed(entry('old', 'Old one', '2020-01-01T00:00:00+00:00'), entry('new', 'Tom &amp; Jerry', '2026-12-01T00:00:00+00:00'));
  assert.deepEqual(findNewestVideo(xml), { id: 'new', title: 'Tom & Jerry', published: '2026-12-01T00:00:00+00:00' });
  assert.equal(findNewestVideo(feed()), null);
});

test('the first check only remembers; a later new video sends the event once', async () => {
  const store = memory();
  const sent = [];
  const send = (name, details) => sent.push([name, details]);
  let xml = feed(entry('a', 'First', '2026-01-01T00:00:00+00:00'));
  const getFeed = async () => xml;
  await tellAboutANewVideo({ getFeed, store, send });
  await tellAboutANewVideo({ getFeed, store, send });
  assert.deepEqual(sent, [], 'the first check only remembers');
  xml = feed(entry('b', 'Second', '2026-02-01T00:00:00+00:00'), entry('a', 'First', '2026-01-01T00:00:00+00:00'));
  await tellAboutANewVideo({ getFeed, store, send });
  await tellAboutANewVideo({ getFeed, store, send });
  assert.deepEqual(sent, [['new-video', { text: 'Second' }]]);
  xml = feed(entry('a', 'First', '2026-01-01T00:00:00+00:00'));
  await tellAboutANewVideo({ getFeed, store, send });
  assert.equal(sent.length, 1, 'when the newest video is taken down, the one before it is not announced as new');
});
