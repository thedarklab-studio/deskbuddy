import test from 'node:test';
import assert from 'node:assert/strict';
import { readChannel, start } from '../scripts/new-video.js';

const CODE_A = `UC${'a'.repeat(22)}`;
const CODE_B = `UC${'b'.repeat(22)}`;
const settle = async () => { for (let turn = 0; turn < 20; turn++) await new Promise((resolve) => { setImmediate(resolve); }); };
const feed = (...videos) => `<feed>${videos.map(([title, published]) => `<entry><yt:videoId>${title}</yt:videoId><title>${title}</title><published>${published}</published></entry>`).join('')}</feed>`;
const channelPage = (code) => `<html><meta itemprop="identifier" content="${code}"></html>`;
const feedOf = (code) => `/feeds/videos.xml?channel_id=${code}`;

/** YouTube as the script sees it: pages by path, each a text, a status, or 'offline'. */
function pretendYouTube(t, pages) {
  const asked = [];
  t.mock.method(globalThis, 'fetch', async (address, options) => {
    const path = String(address).replace('https://www.youtube.com', '');
    asked.push({ path, cookie: options.headers?.cookie });
    const page = pages[path] ?? 404;
    if (page === 'offline') throw new TypeError('fetch failed');
    return typeof page === 'number' ? new Response('', { status: page }) : new Response(page);
  });
  return { asked, times: (path) => asked.filter((one) => one.path === path).length };
}

async function run(t, channelId, stored = {}) {
  const sent = [];
  const logs = [];
  let check = null;
  const timer = t.mock.method(globalThis, 'setInterval', (doThis) => { check = doThis; });
  const store = { get: (name) => stored[name], set: (name, value) => { assert.notEqual(value, undefined); stored[name] = value; } };
  start({ settings: { channelId, checkEveryMinutes: 15 }, send: (event, { text }) => sent.push(text), store, log: (text) => logs.push(text) });
  timer.mock.restore();
  await settle();
  return { sent, logs, stored, checkAgain: async () => { check(); await settle(); } };
}

test('every way a person has of naming a channel is understood', () => {
  for (const pasted of ['https://www.youtube.com/@name', 'http://youtube.com/@name', 'www.youtube.com/@name', 'https://m.youtube.com/@name', 'https://www.youtube.com/@name/videos', 'https://www.youtube.com/@name?si=abc_123', ' @name \n', 'https://www.youtube.com/@name/']) {
    assert.deepEqual(readChannel(pasted), { path: '/@name' }, pasted);
  }
  assert.deepEqual(readChannel('https://www.youtube.com/c/some.name/about'), { path: '/c/some.name' });
  assert.deepEqual(readChannel('youtube.com/user/name'), { path: '/user/name' });
  assert.deepEqual(readChannel(`https://www.youtube.com/channel/${CODE_A}/videos?x=1`), { code: CODE_A });
  assert.deepEqual(readChannel(CODE_A), { code: CODE_A });
  assert.deepEqual(readChannel('https://www.youtube.com/@%C3%A5sa'), readChannel('@åsa'));
});

test('anything else is refused at once, and says to paste the link to the channel', () => {
  const refused = ['', ' ', '@', 'name', 'My favourite channel', 'https://www.youtube.com/', 'https://www.youtube.com/watch?v=abc', 'https://youtu.be/abc', 'https://www.youtube.com/channel/UC123', 'https://www.youtube.com/c/', 'https://example.com/@name', 'https://www.youtube.com.example.com/@name', 'https://www.youtube.com/@%', '@..', 'https://www.youtube.com/@na<me', undefined, null, 5, {}];
  for (const channelId of refused) {
    assert.throws(() => start({ settings: { channelId, checkEveryMinutes: 15 } }), { message: 'Paste the link to the YouTube channel, like https://www.youtube.com/@name.' }, String(channelId));
  }
});

test('a link is looked up once, with cookies declined, and remembered', async (t) => {
  const youTube = pretendYouTube(t, { '/@a': channelPage(CODE_A), [feedOf(CODE_A)]: feed(['One', '2026-01-01']) });
  const first = await run(t, 'https://www.youtube.com/@a');
  await first.checkAgain();
  await run(t, '@a', first.stored);
  assert.equal(youTube.times('/@a'), 1);
  assert.equal(youTube.times(feedOf(CODE_A)), 3);
  assert.equal(youTube.asked[0].cookie, 'SOCS=CAE');
  assert.deepEqual(first.logs, []);
});

test('after the channel changes, the first check only remembers, and nothing new is missed', async (t) => {
  const pages = { '/@a': channelPage(CODE_A), '/@b': channelPage(CODE_B), [feedOf(CODE_A)]: feed(['A late one', '2026-06-01']), [feedOf(CODE_B)]: feed(['B old', '2026-01-01']) };
  const youTube = pretendYouTube(t, pages);
  const { stored } = await run(t, '@a');
  const other = await run(t, '@b', stored);
  assert.equal(youTube.times('/@b'), 1, 'the new channel is looked up');
  assert.deepEqual(other.sent, []);
  pages[feedOf(CODE_B)] = feed(['B new', '2026-02-01'], ['B old', '2026-01-01']);
  await other.checkAgain();
  await other.checkAgain();
  assert.deepEqual(other.sent, ['B new']);
  const back = await run(t, CODE_A, stored);
  assert.deepEqual(back.sent, [], 'a later video of the first channel is not new');
});

test('the channel changed while YouTube was away is still a new channel when it answers', async (t) => {
  const pages = { [feedOf(CODE_A)]: feed(['A', '2026-01-01']), [feedOf(CODE_B)]: 'offline' };
  pretendYouTube(t, pages);
  const { stored } = await run(t, CODE_A);
  const other = await run(t, CODE_B, stored);
  pages[feedOf(CODE_B)] = feed(['B later', '2026-02-01']);
  await other.checkAgain();
  assert.deepEqual(other.sent, []);
});

test('someone who already had a code and a remembered video keeps them', async (t) => {
  const pages = { '/@a': channelPage(CODE_A), [feedOf(CODE_A)]: feed(['Seen', '2026-01-01']), [feedOf(CODE_B)]: feed(['B later', '2026-03-01']) };
  pretendYouTube(t, pages);
  assert.deepEqual((await run(t, CODE_A, { 'newest-published': '2026-01-01' })).sent, [], 'no face for a video it told before');
  pages[feedOf(CODE_A)] = feed(['New', '2026-02-01'], ['Seen', '2026-01-01']);
  const updated = await run(t, CODE_A, { 'newest-published': '2026-01-01' });
  assert.deepEqual(updated.sent, ['New'], 'a video from before the update is not missed');
  assert.deepEqual((await run(t, '@a', updated.stored)).sent, [], 'the link to the same channel changes nothing');
  pages[feedOf(CODE_A)] = 'offline';
  const offline = await run(t, CODE_A, { 'newest-published': '2026-01-01' });
  assert.deepEqual((await run(t, CODE_B, offline.stored)).sent, [], 'a change right after an update with no internet is still a change');
});

test('a channel that does not exist is told as such, by link and by code', async (t) => {
  pretendYouTube(t, { [`/channel/${CODE_A}`]: '<html>no channel here</html>' });
  for (const channelId of ['@nobody', CODE_A]) {
    const { logs, sent } = await run(t, channelId);
    assert.deepEqual(logs, ['YouTube has no channel at that link. Check it, or paste another one. It looks again in 15 minutes.']);
    assert.deepEqual(sent, []);
  }
});

test('when YouTube fails, the card says so in plain words and the next check tries again', async (t) => {
  const pages = { '/@a': 'offline', [feedOf(CODE_A)]: 404, [`/channel/${CODE_A}`]: channelPage(CODE_A) };
  pretendYouTube(t, pages);
  const { logs, stored, checkAgain } = await run(t, '@a');
  pages['/@a'] = '<html>a page that does not say</html>';
  await checkAgain();
  pages['/@a'] = channelPage(CODE_A);
  await checkAgain();
  pages[feedOf(CODE_A)] = 500;
  await checkAgain();
  pages[feedOf(CODE_A)] = feed(['One', '2026-01-01']);
  await checkAgain();
  await checkAgain();
  assert.deepEqual(logs, [
    'YouTube cannot be reached. Is the internet on? It looks again in 15 minutes.',
    'YouTube did not say which channel that is. It looks again in 15 minutes.',
    'YouTube could not answer just now (error 404). It looks again in 15 minutes.',
    'YouTube could not answer just now (error 500). It looks again in 15 minutes.',
    'YouTube answers again.',
  ]);
  assert.equal(stored['newest-published'], '2026-01-01');
});
