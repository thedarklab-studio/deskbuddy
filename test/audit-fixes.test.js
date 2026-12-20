import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Buddy } from '../src/decide-what-is-on-screen.js';
import { checkEvents } from '../src/check-events.js';
import { checkAndPrepareFace } from '../src/load-faces.js';
import { checkIcon } from '../src/load-icons.js';
import { startLocalServer } from '../src/local-server.js';
import { changeOneSetting, drawSettingsPage } from '../src/settings-page.js';
import { createScriptRunner } from '../src/run-scripts.js';
import { createProblemList } from '../src/problems.js';
import { createStore } from '../src/store.js';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const face = (name) => checkAndPrepareFace(name, { frames: [{ ms: 500, shapes: [{ rect: [40, 20, 10, 10] }] }] });
const faces = new Map(['idle', 'working', 'done'].map((name) => [name, face(name)]));
const icons = new Map(['cloud', 'wind'].map((name) => [name, checkIcon(name, { rows: Array(11).fill('###########') })]));
const EVENTS = { focus: { face: 'working' }, live: { face: 'done' }, rain: { topRow: 'cloud' }, windy: { topRow: 'wind' } };

function newBuddy() {
  const buddy = new Buddy({ faces, icons, events: checkEvents(EVENTS, [...faces.keys()], [...icons.keys()]), displays: [] });
  buddy.start();
  return buddy;
}

test('two scripts that each keep saying what is true do not swap the face back and forth', () => {
  const buddy = newBuddy();
  buddy.handleEvent('focus', { text: '30 min', source: 'focus-timer', fromAScript: true });
  buddy.handleEvent('live', { source: 'twitch', fromAScript: true });
  assert.equal(buddy.whatIsShowing().face, 'done');
  buddy.handleEvent('focus', { text: '29 min', source: 'focus-timer', fromAScript: true });
  assert.equal(buddy.whatIsShowing().face, 'done', 'saying the same event again does not take the face back');
  buddy.handleEvent('idle', { source: 'twitch' });
  assert.deepEqual([buddy.whatIsShowing().face, buddy.whatIsShowing().text], ['working', '29 min']);
  buddy.stop();
});

test('a script can take away one thing it shows and keep the rest', () => {
  const buddy = newBuddy();
  buddy.handleEvent('rain', { source: 'weather', fromAScript: true });
  buddy.handleEvent('windy', { source: 'weather', fromAScript: true });
  buddy.handleEvent('rain', { source: 'another', fromAScript: true });
  buddy.takeAway('rain', 'weather');
  assert.deepEqual(buddy.whatIsShowing().topRow.map((item) => item.icon), ['wind', 'cloud']);
  buddy.stop();
});

test('takeAway reaches the buddy from inside a script', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'take-away-'));
  writeFileSync(join(folder, 'weather.js'), "export function start({ send, takeAway }) { send('rain'); send('windy'); takeAway('rain'); }");
  const buddy = newBuddy();
  const runner = createScriptRunner({ folder, send: (event, details) => buddy.handleEvent(event, details), takeAway: (event, source) => buddy.takeAway(event, source), store: createStore(join(folder, 'store.json')), print() {}, problems: createProblemList() });
  runner.useSettings({ weather: { on: true } });
  for (let waited = 0; waited < 5000 && buddy.whatIsShowing().topRow.length !== 1; waited += 20) await sleep(20);
  assert.deepEqual(buddy.whatIsShowing().topRow.map((item) => item.icon), ['wind']);
  await runner.stopAll();
  buddy.stop();
});

test('the page has a box for every option of an event, also the ones the file leaves out, and saving one adds it', () => {
  const settings = { events: { tea: { face: 'done' } } };
  const page = drawSettingsPage(settings, { choices: { faces: ['done'], icons: ['cloud'] } });
  for (const option of ['face', 'topRow', 'bigText', 'label', 'seconds', 'urgent', 'onlyWhenNothingElse', 'icon', 'showText', 'showIcon']) {
    assert.ok(page.includes(`data-path="[&#34;events&#34;,&#34;tea&#34;,&#34;${option}&#34;]"`), option);
  }
  assert.deepEqual(changeOneSetting(settings, ['events', 'tea', 'urgent'], true).events.tea, { face: 'done', urgent: true });
  assert.deepEqual(changeOneSetting({ events: { tea: { face: 'done', urgent: true, seconds: 0 } } }, ['events', 'tea', 'urgent'], false).events.tea, { face: 'done' }, 'an option back at its usual value is left out of the file');
  assert.throws(() => changeOneSetting(settings, ['events', 'tea', 'urgent'], 'yes'), /yes or no/);
  assert.throws(() => changeOneSetting(settings, ['events', 'tea', 'colour'], 'red'), /no setting/);
  assert.throws(() => changeOneSetting(settings, ['events', 'coffee', 'urgent'], true), /no setting/);
});

test('an event option set back to nothing on the page counts as left out', () => {
  const looks = checkEvents({ rain: { topRow: 'cloud', face: '', icon: '' } }, ['idle'], ['cloud']);
  assert.equal(looks.get('rain').face, null);
  assert.equal(looks.get('rain').icon, null);
});

test('another program can send a picture with an event', async () => {
  const buddy = newBuddy();
  const server = await startLocalServer({ buddy, port: 0 });
  const send = (body) => fetch(`http://127.0.0.1:${server.port}/event`, { method: 'POST', body: JSON.stringify(body) }).then((reply) => reply.json());
  assert.equal((await send({ event: 'focus', source: 'download', picture: ['##..', '##..'] })).ok, true);
  const refused = await send({ event: 'focus', source: 'download', picture: ['#', '##'] });
  assert.equal(refused.ok, false);
  assert.match(refused.message, /rows of different lengths/);
  await server.close();
  buddy.stop();
});

test('GET /state says what the big text is while big text fills the screen', async () => {
  const buddy = new Buddy({ faces, icons, events: checkEvents({ count: { bigText: true, label: 'Water' } }, [...faces.keys()], [...icons.keys()]), displays: [] });
  buddy.start();
  const server = await startLocalServer({ buddy, port: 0 });
  const state = () => fetch(`http://127.0.0.1:${server.port}/state`).then((reply) => reply.json());
  assert.equal('bigText' in (await state()), false);
  buddy.handleEvent('count', { text: '3', source: 'water' });
  assert.deepEqual([(await state()).face, (await state()).bigText, (await state()).text], ['big text', '3', 'Water']);
  await server.close();
  buddy.stop();
});
