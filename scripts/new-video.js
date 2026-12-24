// New YouTube video
// Shows a face when a channel you like posts a new video.
// channelId: YouTube channel. Paste the link to the channel.
// checkEveryMinutes: Look for a new video every. Minutes, from 5 to 1440.

const YOUTUBE = 'https://www.youtube.com';
const DECLINE_COOKIES = { cookie: 'SOCS=CAE' }; // what "Reject all" saves: without an answer, YouTube in Europe asks about cookies instead of showing the page
const CHANNEL_CODE = /^UC[\w-]{22}$/;
const CHANNEL_NAME = /^(?=.*[\p{L}\p{N}])[\p{L}\p{M}\p{N}_.·-]{1,100}$/u;
const CODE_ON_A_CHANNEL_PAGE = /itemprop="identifier" content="(UC[\w-]{22})"/;
const NO_SUCH_CHANNEL = 'YouTube has no channel at that link. Check it, or paste another one.';
const CHECK_NO_MORE_OFTEN_THAN_MINUTES = 5;
const CHECK_AT_LEAST_EVERY_MINUTES = 24 * 60;
const GIVE_UP_ON_A_REQUEST_AFTER_MS = 10_000;
const ONE_MINUTE_MS = 60 * 1000;

const readXmlText = (text) => text
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, '&');

export function findNewestVideo(feedXml) {
  const videos = [...feedXml.matchAll(/<entry>[\s\S]*?<\/entry>/g)].map(([entry]) => ({
    id: entry.match(/<yt:videoId>([^<]+)</)?.[1],
    title: readXmlText(entry.match(/<title>([^<]*)</)?.[1] ?? ''),
    published: entry.match(/<published>([^<]+)</)?.[1] ?? '',
  })).filter((video) => video.id);
  if (videos.length === 0) return null;
  return videos.reduce((newest, video) => (video.published > newest.published ? video : newest));
}

/** The channel a person pasted: { code } when the code is in it, { path } of its page when it must be looked up, or null. */
export function readChannel(pasted) {
  const text = String(pasted ?? '').trim();
  if (CHANNEL_CODE.test(text)) return { code: text };
  const link = text.startsWith('@') ? `${YOUTUBE}/${text}` : text.replace(/^(?!https?:\/\/)/i, 'https://');
  try {
    const { hostname, pathname } = new URL(link);
    if (!/^(www\.|m\.)?youtube\.com$/.test(hostname)) return null;
    const [first, second = ''] = decodeURIComponent(pathname).split('/').slice(1);
    if (first === 'channel' && CHANNEL_CODE.test(second)) return { code: second };
    if (first.startsWith('@') && CHANNEL_NAME.test(first.slice(1))) return { path: `/@${encodeURIComponent(first.slice(1))}` };
    if (['c', 'user'].includes(first) && CHANNEL_NAME.test(second)) return { path: `/${first}/${encodeURIComponent(second)}` };
    return null;
  } catch {
    return null; // not a link at all
  }
}

async function askYouTube(path) {
  try {
    const answer = await fetch(YOUTUBE + path, { headers: DECLINE_COOKIES, signal: AbortSignal.timeout(GIVE_UP_ON_A_REQUEST_AFTER_MS) });
    const askedAboutCookies = answer.redirected && !answer.url.startsWith(YOUTUBE);
    return { status: answer.status, text: await answer.text(), askedAboutCookies };
  } catch {
    throw new Error('YouTube cannot be reached. Is the internet on?');
  }
}

function checkThatItAnswered({ status, askedAboutCookies }) {
  if (askedAboutCookies) throw new Error('YouTube asked about cookies instead of answering.');
  if (status !== 200) throw new Error(`YouTube could not answer just now (error ${status}).`);
}

async function lookUpTheCode(path) {
  const page = await askYouTube(path);
  if (page.status === 404) throw new Error(NO_SUCH_CHANNEL);
  checkThatItAnswered(page);
  const code = page.text.match(CODE_ON_A_CHANNEL_PAGE)?.[1];
  if (!code) throw new Error(path.startsWith('/channel/') ? NO_SUCH_CHANNEL : 'YouTube did not say which channel that is.');
  return code;
}

async function getFeedOf(code) {
  const feed = await askYouTube(`/feeds/videos.xml?channel_id=${code}`);
  if (feed.status === 404) await lookUpTheCode(`/channel/${code}`); // says so when there is no such channel
  checkThatItAnswered(feed);
  return feed.text;
}

export async function tellAboutANewVideo({ getFeed, store, send, code }) {
  const feed = await getFeed();
  const newest = findNewestVideo(feed);
  const newestSeenBefore = store.get('newest-published');
  const isFrom = store.get('newest-is-from');
  // Before links could be pasted, only the video was remembered: it is from this channel when its feed has it.
  const sameChannel = isFrom === code || (isFrom === undefined && feed.includes(`<published>${newestSeenBefore}</published>`));
  const firstRun = newestSeenBefore === undefined || !sameChannel;
  if (firstRun) store.set('newest-published', newest?.published ?? new Date().toISOString());
  else if (newest?.published > newestSeenBefore) {
    send('new-video', { text: newest.title });
    store.set('newest-published', newest.published);
  }
  if (isFrom !== code) store.set('newest-is-from', code);
}

export function start({ settings, send, store, log }) {
  const channel = readChannel(settings.channelId);
  if (!channel) throw new Error('Paste the link to the YouTube channel, like https://www.youtube.com/@name.');
  const howOften = settings.checkEveryMinutes;
  if (typeof howOften !== 'number' || howOften < CHECK_NO_MORE_OFTEN_THAN_MINUTES || howOften > CHECK_AT_LEAST_EVERY_MINUTES) throw new Error(`settings.json needs "checkEveryMinutes" for new-video: from ${CHECK_NO_MORE_OFTEN_THAN_MINUTES} to ${CHECK_AT_LEAST_EVERY_MINUTES}.`);

  async function findTheCode() {
    if (channel.code) return channel.code;
    const lookedUp = store.get('looked-up');
    if (lookedUp?.path === channel.path) return lookedUp.code;
    const code = await lookUpTheCode(channel.path);
    store.set('looked-up', { path: channel.path, code });
    return code;
  }

  let lastCheckFailed = false;
  async function checkNow() {
    try {
      const code = await findTheCode();
      await tellAboutANewVideo({ getFeed: () => getFeedOf(code), store, send, code });
      if (lastCheckFailed) log('YouTube answers again.');
      lastCheckFailed = false;
    } catch (error) {
      log(`${error.message} It looks again in ${howOften} minutes.`);
      lastCheckFailed = true;
    }
  }
  checkNow();
  setInterval(checkNow, howOften * ONE_MINUTE_MS);
}
