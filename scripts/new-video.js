const FEED = 'https://www.youtube.com/feeds/videos.xml?channel_id=';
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

export async function tellAboutANewVideo({ getFeed, store, send }) {
  const newest = findNewestVideo(await getFeed());
  if (!newest) return;
  const newestSeenBefore = store.get('newest-published');
  const firstRun = newestSeenBefore === undefined;
  if (!firstRun && newest.published <= newestSeenBefore) return;
  if (!firstRun) send('new-video', { text: newest.title });
  store.set('newest-published', newest.published);
}

export function start({ settings, send, store, log }) {
  if (!/^UC[\w-]{22}$/.test(settings.channelId ?? '')) throw new Error('settings.json needs "channelId" for new-video: it starts with UC and is 24 characters long.');
  const howOften = settings.checkEveryMinutes;
  if (typeof howOften !== 'number' || howOften < CHECK_NO_MORE_OFTEN_THAN_MINUTES || howOften > CHECK_AT_LEAST_EVERY_MINUTES) throw new Error(`settings.json needs "checkEveryMinutes" for new-video: from ${CHECK_NO_MORE_OFTEN_THAN_MINUTES} to ${CHECK_AT_LEAST_EVERY_MINUTES}.`);
  const getFeed = async () => {
    const answer = await fetch(FEED + settings.channelId, { signal: AbortSignal.timeout(GIVE_UP_ON_A_REQUEST_AFTER_MS) });
    if (!answer.ok) throw new Error(`YouTube answered ${answer.status}`);
    return answer.text();
  };
  const checkNow = () => tellAboutANewVideo({ getFeed, store, send }).catch((error) => log(`could not check for a new video (${error.message}). It will try again.`));
  checkNow();
  setInterval(checkNow, settings.checkEveryMinutes * ONE_MINUTE_MS);
}
