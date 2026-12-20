import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Buddy } from '../src/decide-what-is-on-screen.js';
import { whatIsWrongWithTheButton } from '../src/button.js';
import { checkEvents } from '../src/check-events.js';
import { checkAndPrepareFace, loadFacePack } from '../src/load-faces.js';
import { checkIcon } from '../src/load-icons.js';
import { createScriptRunner } from '../src/run-scripts.js';
import { createProblemList } from '../src/problems.js';
import { createStore } from '../src/store.js';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const until = async (isSo, limitMs = 5000) => { for (let waited = 0; waited < limitMs && !isSo(); waited += 20) await sleep(20); };
const face = (name) => checkAndPrepareFace(name, { frames: [{ ms: 500, shapes: [{ rect: [40, 20, 10, 10] }] }] });
const faces = new Map(['idle', 'working'].map((name) => [name, face(name)]));
const icons = new Map([['cloud', checkIcon('cloud', { rows: Array(11).fill('###########') })]]);
const eventsFrom = (events) => checkEvents(events, [...faces.keys()], [...icons.keys()]);

function runnerIn(folder, { send = () => ({ ok: true }) } = {}) {
  const problems = createProblemList();
  const store = createStore(join(folder, 'store.json'));
  const runner = createScriptRunner({ folder, send, takeAway() {}, store, print() {}, problems });
  return { runner, problems, store };
}

test('big text sent with no text draws an empty screen and nothing breaks', () => {
  const drawn = [];
  const buddy = new Buddy({ faces, icons, events: eventsFrom({ clock: { bigText: true }, working: { face: 'working' } }), displays: [{ draw: (bytes) => drawn.push(bytes) }] });
  buddy.start();
  assert.equal(buddy.handleEvent('clock', { text: '', source: 'clock' }).ok, true);
  assert.equal(buddy.handleEvent('working', { source: 'another' }).ok, true);
  assert.equal(buddy.handleEvent('idle', { source: 'another' }).ok, true);
  buddy.stop();
});

test('an event moved from the face to the top row leaves no old copy behind', () => {
  const buddy = new Buddy({ faces, icons, events: eventsFrom({ focus: { face: 'working' } }), displays: [] });
  buddy.start();
  buddy.handleEvent('focus', { text: '29 min', source: 'focus-timer', fromAScript: true });
  buddy.useSettings({ faces, icons, events: eventsFrom({ focus: { topRow: 'cloud' } }) });
  buddy.handleEvent('focus', { text: '28 min', source: 'focus-timer', fromAScript: true });
  assert.deepEqual(buddy.whatIsShowing().topRow.map((item) => item.text), ['28 min']);
  assert.equal(buddy.whatIsShowing().face, 'idle');
  buddy.stop();
});

test('a script that saves or logs without end is stopped, with its name', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'flood-'));
  writeFileSync(join(folder, 'counter.js'), "export function start({ store }) { let n = 0; setInterval(() => { for (let i = 0; i < 300; i += 1) store.set('n', n += 1); }, 5); }");
  const { runner, problems } = runnerIn(folder);
  runner.useSettings({ counter: { on: true } });
  await until(() => problems.list().length > 0);
  assert.match(problems.list()[0].text, /more than 200 times in one second/);
  assert.deepEqual(runner.namesRunning(), []);
  await runner.stopAll();
});

test('a value the store cannot keep is an error in that script, and the store goes on working for the others', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'store-'));
  writeFileSync(join(folder, 'poison.js'), "export function start({ store }) { store.set('big', 10n); }");
  writeFileSync(join(folder, 'counter.js'), "export function start({ store }) { setTimeout(() => store.set('n', 7), 200); }");
  const { runner, problems, store } = runnerIn(folder);
  runner.useSettings({ poison: { on: true }, counter: { on: true } });
  await until(() => store.get('counter.n') === 7);
  assert.equal(store.get('counter.n'), 7);
  assert.equal(JSON.parse(readFileSync(join(folder, 'store.json'), 'utf8'))['counter.n'], 7);
  assert.match(problems.list().find((problem) => problem.about.includes('poison')).text, /can only keep text, numbers/);
  await runner.stopAll();
});

test('a store file that holds something else than names and values is set aside', () => {
  const folder = mkdtempSync(join(tmpdir(), 'store-null-'));
  writeFileSync(join(folder, 'store.json'), 'null');
  const said = [];
  const store = createStore(join(folder, 'store.json'), (text) => said.push(text));
  assert.deepEqual(store.everythingStartingWith('x.'), {});
  assert.match(said[0], /moved to/);
});

test('a problem about a script goes away when the script is gone', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'gone-'));
  const { runner, problems } = runnerIn(folder);
  runner.useSettings({ 'tea-timr': { on: true } });
  assert.equal(problems.list().length, 1);
  runner.useSettings({});
  assert.deepEqual(problems.list(), []);
  await runner.stopAll();
});

test('a press made while a script starts arrives, also when the script asks for the button late', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'late-'));
  writeFileSync(join(folder, 'slow.js'), "export async function start({ send, whenButtonIsPressed }) { await new Promise((r) => setTimeout(r, 150)); whenButtonIsPressed(() => send('pressed')); }");
  const sent = [];
  const { runner } = runnerIn(folder, { send: (event) => { sent.push(event); return { ok: true }; } });
  runner.useSettings({ slow: { on: true } });
  assert.equal(runner.pressButtonFor('slow', 'shortPress'), 'pressed');
  await until(() => sent.includes('pressed'));
  assert.ok(sent.includes('pressed'));
  await runner.stopAll();
});

test('very long text from a script is cut before it reaches deskbuddy', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'long-'));
  writeFileSync(join(folder, 'long.js'), "export function start({ send }) { send('news', { text: 'x'.repeat(100000) }); }");
  const texts = [];
  const { runner } = runnerIn(folder, { send: (event, details) => { if (event === 'news') texts.push(details.text); return { ok: true }; } });
  runner.useSettings({ long: { on: true } });
  await until(() => texts.length > 0);
  assert.equal(texts[0].length, 1000);
  await runner.stopAll();
});

test('the face pack must be one of the folders in faces', () => {
  const facesFolder = mkdtempSync(join(tmpdir(), 'faces-'));
  mkdirSync(join(facesFolder, 'default'));
  writeFileSync(join(facesFolder, 'default', 'idle.json'), JSON.stringify({ frames: [{ shapes: [{ rect: [40, 20, 10, 10] }] }] }));
  assert.throws(() => loadFacePack(facesFolder, '..'), /no face pack called/);
  assert.throws(() => loadFacePack(facesFolder, '../default'), /no face pack called/);
  assert.equal(loadFacePack(facesFolder, 'default').has('idle'), true);
});

test('button times that make a press impossible are refused', () => {
  assert.equal(whatIsWrongWithTheButton({ holdAfterSeconds: 1 }), '');
  assert.equal(whatIsWrongWithTheButton(undefined), '');
  assert.match(whatIsWrongWithTheButton({ holdAfterSeconds: 0 }), /short press can never happen/);
  assert.match(whatIsWrongWithTheButton({ doublePressWithinSeconds: 0 }), /double press can never happen/);
});
