import test from 'node:test';
import assert from 'node:assert/strict';
import { Buddy } from '../src/decide-what-is-on-screen.js';
import { checkEvents } from '../src/check-events.js';
import { checkAndPrepareFace, SCREEN_WIDTH, SCREEN_HEIGHT } from '../src/load-faces.js';
import { checkIcon } from '../src/load-icons.js';
import { drawSettingsPage } from '../src/settings-page.js';

const face = (name) => checkAndPrepareFace(name, { frames: [{ ms: 500, shapes: [{ rect: [40, 20, 10, 10] }] }] });
const faces = new Map(['idle', 'working', 'sad', 'waiting', 'done'].map((name) => [name, face(name)]));
const icons = new Map(['cloud', 'logo'].map((name) => [name, checkIcon(name, { rows: Array(11).fill('###########') })]));
const EVENTS = {
  working: { face: 'working', label: 'Working' },
  'needs-you': { face: 'waiting', label: 'Needs you', urgent: true },
  done: { face: 'done', label: 'Done', seconds: 6 },
  rain: { face: 'sad', topRow: 'cloud', label: 'Rain' },
  shower: { face: 'sad', topRow: 'cloud', seconds: 10 },
  live: { topRow: 'logo' },
};

function buddyWith(t, events = EVENTS) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const drawn = [];
  const buddy = new Buddy({ faces, icons, events: checkEvents(events, [...faces.keys()], [...icons.keys()]), displays: [{ draw: (bytes) => drawn.push(Uint8Array.from(bytes)) }] });
  buddy.start();
  t.after(() => buddy.stop());
  const lit = (x, y) => Boolean(drawn.at(-1)[y * (SCREEN_WIDTH / 8) + (x >> 3)] & (0x80 >> (x & 7)));
  const send = (event, source, more = {}) => buddy.handleEvent(event, { source, fromAScript: true, ...more });
  return { buddy, lit, send };
}

const topRowIcons = (buddy) => buddy.whatIsShowing().topRow.map((item) => item.icon);

test('an event may have a face and a top-row icon together', () => {
  const looks = checkEvents({ rain: { face: 'sad', topRow: 'cloud' } }, ['sad'], ['cloud']);
  assert.equal(looks.get('rain').face, 'sad');
  assert.equal(looks.get('rain').topRow, 'cloud');
});

test('bigText stands alone: not with a face, not with a top-row icon, and the error says why', () => {
  assert.throws(() => checkEvents({ clock: { bigText: true, face: 'sad' } }, ['sad'], ['cloud']), /"face" and "bigText".*fills the whole screen.*stands alone.*"face" and "topRow" may go together/s);
  assert.throws(() => checkEvents({ clock: { bigText: true, topRow: 'cloud' } }, ['sad'], ['cloud']), /"topRow" and "bigText".*stands alone/s);
});

test('an event with no place at all is told it may have a face, a top-row icon or both', () => {
  assert.throws(() => checkEvents({ tea: { label: 'Tea' } }, ['sad'], ['cloud']), /does not say where it shows.*"face".*"topRow".*or both.*"bigText": true/s);
});

test('an event with both shows its face and its icon', (t) => {
  const { buddy, send } = buddyWith(t);
  send('rain', 'weather', { text: '12' });
  assert.deepEqual(buddy.whatIsShowing(), { face: 'sad', text: 'Rain: 12', icon: '', topRow: [{ icon: 'cloud', text: '' }] });
});

test('its text is never shown twice: the top row has its icon alone, also while another face covers it', (t) => {
  const { buddy, send } = buddyWith(t);
  send('rain', 'weather', { text: '12' });
  send('live', 'twitch', { text: '2h' });
  send('working', 'agent');
  assert.deepEqual(buddy.whatIsShowing().topRow, [{ icon: 'cloud', text: '' }, { icon: 'logo', text: '2h' }]);
});

test('its icon stays in the top row while another face covers its face', (t) => {
  const { buddy, lit, send } = buddyWith(t);
  send('rain', 'weather');
  send('working', 'agent');
  assert.equal(buddy.whatIsShowing().face, 'working');
  assert.deepEqual(topRowIcons(buddy), ['cloud']);
  assert.ok(lit(SCREEN_WIDTH - 1, 0), 'the cloud is drawn over the working face');
  send('idle', 'agent');
  assert.equal(buddy.whatIsShowing().face, 'sad');
});

test('it is held like a face: its sender sending idle or another face takes both parts away', (t) => {
  const { buddy, send } = buddyWith(t);
  send('rain', 'weather');
  send('live', 'weather');
  send('idle', 'weather');
  assert.deepEqual(buddy.whatIsShowing(), { face: 'idle', text: '', icon: '', topRow: [] });
  send('rain', 'weather');
  send('live', 'weather');
  send('working', 'weather');
  assert.equal(buddy.whatIsShowing().face, 'working');
  assert.deepEqual(topRowIcons(buddy), ['logo'], 'the top-row-only event stays, the replaced one goes');
});

test('when its seconds run out both parts go', (t) => {
  const { buddy, send } = buddyWith(t);
  send('shower', 'weather');
  send('working', 'agent');
  assert.deepEqual(topRowIcons(buddy), ['cloud']);
  t.mock.timers.tick(10_000);
  assert.deepEqual(topRowIcons(buddy), []);
  assert.equal(buddy.whatIsShowing().face, 'working');
});

test('a picture sent with an event that has both replaces its face, and its icon stays', (t) => {
  const { buddy, lit, send } = buddyWith(t);
  const wide = Array(2).fill('####################');
  assert.equal(send('shower', 'weather', { picture: wide }).ok, true);
  assert.ok(lit(SCREEN_WIDTH / 2, SCREEN_HEIGHT / 2 - 1) && !lit(45, 25), 'the picture is drawn in place of the face');
  assert.deepEqual(topRowIcons(buddy), ['cloud']);
  assert.ok(lit(SCREEN_WIDTH - 6, 5), 'the cloud icon is drawn as it is');
});

test('the answer tells the truth about both parts', (t) => {
  const { send } = buddyWith(t);
  assert.equal(send('rain', 'weather').answer, 'rain is showing now, with its icon in the top row.');
  send('needs-you', 'agent');
  assert.equal(send('rain', 'weather').answer, 'rain is in the top row now. Its face waits while something urgent is up. Showing now: Needs you.');
  send('idle', 'agent');
  send('done', 'agent');
  assert.equal(send('rain', 'weather').answer, 'rain is in the top row now. Its face waits while Done shows for its 6 seconds. Showing now: Done.');
  t.mock.timers.tick(6_000);
  send('working', 'agent');
  assert.equal(send('rain', 'weather').answer, 'rain is in the top row now. Its face waits: Working came later, and the latest shows first. Showing now: Working.');
});

test('two urgent events with both take turns, and say their icon is up', (t) => {
  const { send } = buddyWith(t, { ...EVENTS, storm: { face: 'sad', topRow: 'cloud', urgent: true } });
  send('needs-you', 'agent');
  assert.equal(send('storm', 'weather').answer, 'storm is showing now, with its icon in the top row, taking turns with the other urgent events.');
});

const SETTINGS = { events: { rain: { face: 'sad', topRow: 'cloud', label: 'Rain' }, live: { topRow: 'logo' }, clock: { bigText: true } } };
const CHOICES = { faces: ['idle', 'sad'], icons: ['cloud', 'logo'] };
const eventOnPage = (html, name) => html.match(new RegExp(`<details data-name="${name}">.*?</details>`, 's'))[0];
const placeToggle = (part, place) => part.match(new RegExp(`<input type="checkbox" data-place="${place}"[^>]*>`))[0];

test('the page lets an event have a face, a top-row icon or both, and big text alone', () => {
  const html = drawSettingsPage(SETTINGS, { choices: CHOICES });
  const rain = eventOnPage(html, 'rain');
  assert.match(placeToggle(rain, 'face'), / checked/);
  assert.match(placeToggle(rain, 'topRow'), / checked/);
  assert.doesNotMatch(placeToggle(rain, 'bigText'), / checked/);
  assert.match(rain, /Big text<small>[^<]*fills the whole screen/);
  assert.match(placeToggle(eventOnPage(html, 'clock'), 'bigText'), / checked/);
  assert.doesNotMatch(placeToggle(eventOnPage(html, 'live'), 'face'), / checked/);
});

test('the short line of an event names both places', () => {
  const html = drawSettingsPage(SETTINGS, { choices: CHOICES });
  assert.match(eventOnPage(html, 'rain'), /<summary>Rain<small>A face: sad · An icon in the top row: cloud · &#34;Rain&#34;<\/small>/);
  assert.match(eventOnPage(html, 'live'), /<summary>Live<small>An icon in the top row: logo<\/small>/);
  assert.match(eventOnPage(html, 'clock'), /<summary>Clock<small>Big text<\/small>/);
});

test('the options of the bottom line are marked to hide only for an event that is in the top row alone', () => {
  const html = drawSettingsPage(SETTINGS, { choices: CHOICES });
  for (const option of ['label', 'urgent', 'onlyWhenNothingElse', 'icon', 'showIcon']) {
    assert.match(eventOnPage(html, 'rain'), new RegExp(`<div data-only-with-a-face><label class="setting" data-path="\\[&#34;events&#34;,&#34;rain&#34;,&#34;${option}&#34;\\]"`));
  }
  assert.match(html, /data-only-with-a-face.*hidden = onlyInTheTopRow/s);
});
