import test from 'node:test';
import assert from 'node:assert/strict';
import { Buddy } from '../src/decide-what-is-on-screen.js';
import { checkEvents } from '../src/check-events.js';
import { checkAndPrepareFace, SCREEN_WIDTH, SCREEN_HEIGHT } from '../src/load-faces.js';
import { request } from 'node:http';
import { checkIcon } from '../src/load-icons.js';
import { startLocalServer } from '../src/local-server.js';
import { makeTextSafeForScreen } from '../src/draw-bottom-line.js';

const face = (name, frames = 1) => checkAndPrepareFace(name, { frames: Array.from({ length: frames }, (_, index) => ({ ms: 500, shapes: [{ rect: [40 + index, 20, 10, 10] }] })) });
const faces = new Map([['idle', face('idle', 2)], ['working', face('working')], ['excited', face('excited')]]);
const icons = new Map(['cloud', 'logo'].map((name) => [name, checkIcon(name, { rows: Array(11).fill('###########') })]));
const EVENTS = {
  working: { face: 'working', label: 'Working' },
  live: { topRow: 'logo' },
  rain: { topRow: 'cloud' },
  'just-went-live': { face: 'excited', seconds: 10 },
  clock: { bigText: true, label: 'Time', onlyWhenNothingElse: true },
  graph: { face: 'working' },
};

function buddyWith(events = EVENTS) {
  const drawn = [];
  const buddy = new Buddy({ faces, icons, events: checkEvents(events, [...faces.keys()], [...icons.keys()]), displays: [{ draw: (bytes) => drawn.push(Uint8Array.from(bytes)) }] });
  buddy.start();
  const lit = (x, y) => Boolean(drawn.at(-1)[y * (SCREEN_WIDTH / 8) + (x >> 3)] & (0x80 >> (x & 7)));
  return { buddy, drawn, lit };
}

test('idle is a built-in word: it cannot be an event in settings, and the fix says so', () => {
  assert.throws(() => checkEvents({ idle: { face: 'idle' } }, ['idle']), /"idle" is built in.*Take "idle" out of "events"/s);
});

test('an event must say where it shows, and the error names the choices', () => {
  assert.throws(() => checkEvents({ tea: { label: 'Tea' } }, ['idle', 'done'], ['cloud']), /does not say where it shows.*"face": "<one of: idle, done>".*"topRow": "<one of: cloud>".*"bigText": true/s);
});

test('an event that uses the idle face shows like any other, with its text', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { buddy } = buddyWith({ time: { face: 'idle', label: 'Time' } });
  buddy.handleEvent('time', { text: '12:45', source: 'clock' });
  assert.deepEqual(buddy.whatIsShowing(), { face: 'idle', text: 'Time: 12:45', icon: '', topRow: [] });
  buddy.stop();
});

test('one sender holds a face and things in the top row at once, and idle takes all of it away', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { buddy } = buddyWith();
  const from = { source: 'twitch', fromAScript: true };
  buddy.handleEvent('live', { ...from, text: '2h' });
  buddy.handleEvent('just-went-live', from);
  assert.deepEqual(buddy.whatIsShowing(), { face: 'excited', text: '', icon: '', topRow: [{ icon: 'logo', text: '2h' }] });
  t.mock.timers.tick(10_000);
  assert.deepEqual(buddy.whatIsShowing(), { face: 'idle', text: '', icon: '', topRow: [{ icon: 'logo', text: '2h' }] });
  buddy.handleEvent('rain', from);
  assert.equal(buddy.whatIsShowing().topRow.length, 2);
  buddy.handleEvent('idle', from);
  assert.deepEqual(buddy.whatIsShowing(), { face: 'idle', text: '', icon: '', topRow: [] });
  buddy.stop();
});

test('things in the top row keep their place when they are sent again', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { buddy } = buddyWith();
  buddy.handleEvent('live', { source: 'a', text: '1' });
  buddy.handleEvent('rain', { source: 'b', text: '2' });
  buddy.handleEvent('live', { source: 'a', text: '3' });
  assert.deepEqual(buddy.whatIsShowing().topRow, [{ icon: 'logo', text: '3' }, { icon: 'cloud', text: '2' }]);
  buddy.stop();
});

test('a change in the top row does not start the face animation over', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { buddy, lit } = buddyWith();
  t.mock.timers.tick(500);
  assert.ok(lit(50, 25) && !lit(40, 25), 'the idle face is on its second frame');
  buddy.handleEvent('live', { source: 'a', text: '1' });
  assert.ok(lit(50, 25) && !lit(40, 25), 'still on its second frame');
  assert.ok(lit(SCREEN_WIDTH - 1, 0), 'and the logo is drawn');
  buddy.stop();
});

test('a script can send its own picture: for the face, or small for the top row', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { buddy, lit } = buddyWith();
  const bar = ['##########', '##########'];
  assert.equal(buddy.handleEvent('graph', { source: 's', picture: bar }).ok, true);
  assert.ok(lit(SCREEN_WIDTH / 2, SCREEN_HEIGHT / 2 - 1) && !lit(45, 25), 'the picture is in the middle and the face is not drawn');
  assert.equal(buddy.handleEvent('live', { source: 's', picture: ['#.#', '.#.', '#.#'] }).ok, true);
  assert.match(buddy.handleEvent('live', { source: 's', picture: Array(12).fill('############') }).message, /12 wide and 12 tall.*most that fits there is 11 wide and 11 tall/);
  assert.match(buddy.handleEvent('graph', { source: 's', picture: ['#x'] }).message, /is not a picture.*"#" \(on\) and "\." \(off\)/);
  assert.match(buddy.handleEvent('graph', { source: 's', picture: ['##', '#'] }).message, /different lengths/);
  buddy.stop();
});

test('a bigText event draws the text it is sent with large, and keeps its label on the bottom line', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { buddy, drawn } = buddyWith();
  buddy.handleEvent('clock', { source: 'c', text: '12:45' });
  assert.deepEqual(buddy.whatIsShowing(), { face: 'big text', text: 'Time', icon: '', topRow: [] });
  const litPixels = drawn.at(-1).reduce((count, byte) => count + byte.toString(2).replaceAll('0', '').length, 0);
  assert.ok(litPixels > 300, `big text lights many pixels (${litPixels})`);
  buddy.handleEvent('working', { source: 'agent' });
  assert.equal(buddy.whatIsShowing().face, 'working');
  buddy.stop();
});

test('new settings are used straight away and what is showing stays, unless its event is gone', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { buddy } = buddyWith();
  buddy.handleEvent('working', { source: 'agent', text: 'Bash' });
  buddy.handleEvent('live', { source: 'twitch' });
  const relabelled = { ...EVENTS, working: { face: 'working', label: 'Busy' } };
  delete relabelled.live;
  buddy.useSettings({ faces, icons, events: checkEvents(relabelled, [...faces.keys()], [...icons.keys()]) });
  assert.deepEqual(buddy.whatIsShowing(), { face: 'working', text: 'Busy: Bash', icon: '', topRow: [] });
  buddy.stop();
});

test('seconds far longer than a timer can hold do not make the event vanish at once', (t) => {
  const { buddy } = buddyWith({ long: { face: 'working', seconds: 3_000_000 } });
  buddy.handleEvent('long', { source: 's' });
  assert.equal(buddy.whatIsShowing().face, 'working');
  buddy.stop();
});

test('a web page somewhere else cannot send events, press the button or read the screen', async () => {
  const seen = [];
  const buddy = { handleEvent: (name) => { seen.push(name); return { ok: true }; }, whatIsShowing: () => ({ face: 'idle' }), isResting: () => true };
  const server = await startLocalServer({ buddy, port: 0, pressButton: () => { seen.push('button'); return {}; } });
  const here = `http://127.0.0.1:${server.port}`;
  const post = (path, headers) => fetch(here + path, { method: 'POST', body: JSON.stringify({ event: 'needs-you', heldSeconds: 0 }), headers });
  assert.equal((await post('/event', { origin: 'https://evil.example', 'content-type': 'text/plain' })).status, 403);
  assert.equal((await post('/button', { origin: 'https://evil.example' })).status, 403);
  assert.equal((await post('/event', { origin: `http://127.0.0.1:${server.port + 1}` })).status, 403);
  const statusWhenAskedAs = (host) => new Promise((resolve) => {
    request({ host: '127.0.0.1', port: server.port, path: '/state', headers: { host } }, (answer) => { answer.resume(); resolve(answer.statusCode); }).end();
  });
  assert.equal(await statusWhenAskedAs('evil.example'), 403);
  assert.equal(await statusWhenAskedAs(`localhost:${server.port}`), 200);
  assert.deepEqual(seen, []);
  assert.equal((await post('/event', {})).status, 200);
  assert.equal((await post('/button', { origin: here })).status, 200);
  assert.deepEqual(seen, ['needs-you', 'button']);
  await server.close();
});

test('degrees and common money signs can be shown', () => {
  assert.equal(makeTextSafeForScreen('12°C €5 £3 Göteborg'), '12°C EUR5 GBP3 Goteborg');
});

test('a message that is too long gets an answer that says so, and deskbuddy keeps answering', async () => {
  const buddy = { whatIsShowing: () => ({}), isResting: () => true, handleEvent: () => ({ ok: true }) };
  const server = await startLocalServer({ buddy, port: 0 });
  const tooLong = await fetch(`http://127.0.0.1:${server.port}/event`, { method: 'POST', body: JSON.stringify({ event: 'working', text: 'x'.repeat(50_000) }) });
  assert.equal(tooLong.status, 413);
  assert.match((await tooLong.json()).message, /too long/);
  assert.equal((await fetch(`http://127.0.0.1:${server.port}/state`)).status, 200);
  await server.close();
});
