import test from 'node:test';
import assert from 'node:assert/strict';
import { Buddy } from '../src/decide-what-is-on-screen.js';
import { checkAndPrepareFace } from '../src/load-faces.js';
import { checkEvents } from '../src/check-events.js';

const face = (name) => checkAndPrepareFace(name, { frames: [{ ms: 50, shapes: [{ rect: [0, 0, 1, 1] }] }] });
const make = (t) => {
  const faces = new Map(['idle', 'working', 'done'].map((n) => [n, face(n)]));
  const rules = checkEvents({ working: 'working', done: { face: 'done', seconds: 2 } }, [...faces.keys()]);
  const drawn = [];
  const buddy = new Buddy({ faces, events: rules, displays: [{ draw: (bytes, info) => drawn.push(info.face) }] });
  return { buddy, drawn };
};

test('starts on idle and draws it', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { buddy, drawn } = make(t);
  buddy.start();
  assert.equal(buddy.whatIsShowing().face, 'idle');
  assert.equal(drawn[0], 'idle');
  buddy.stop();
});

test('an event changes the face; an unknown event does not', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { buddy } = make(t);
  buddy.start();
  assert.equal(buddy.handleEvent('working').ok, true);
  assert.equal(buddy.whatIsShowing().face, 'working');
  const res = buddy.handleEvent('nope');
  assert.equal(res.ok, false);
  assert.match(res.message, /settings\.json/);
  assert.equal(buddy.whatIsShowing().face, 'working');
  buddy.stop();
});

test('a timed face goes back to idle', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { buddy } = make(t);
  buddy.start();
  buddy.handleEvent('done');
  assert.equal(buddy.whatIsShowing().face, 'done');
  t.mock.timers.tick(2100);
  assert.equal(buddy.whatIsShowing().face, 'idle');
  buddy.stop();
});

test('text is shown with the face, cleaned, and cleared by the next event', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { buddy } = make(t);
  buddy.start();
  buddy.handleEvent('working', { text: 'npm\ntest' });
  assert.deepEqual(buddy.whatIsShowing(), { face: 'working', text: 'npm test', icon: '', topRow: [] });
  buddy.handleEvent('working');
  assert.equal(buddy.whatIsShowing().text, '');
  buddy.stop();
});

test('long text keeps redrawing so it scrolls; a rule can switch text off', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const faces = new Map([['idle', face('idle')], ['other', face('other')]]);
  const rules = checkEvents({ loud: 'other', mail: { face: 'other', showText: false } }, ['idle', 'other']);
  const frames = [];
  const buddy = new Buddy({ faces, events: rules, displays: [{ draw: (bytes) => frames.push(Buffer.from(bytes).toString('hex')) }] });
  buddy.start();
  buddy.handleEvent('loud', { text: 'A title that is far too long to fit across the small screen' });
  const before = frames.length;
  for (let step = 0; step < 6; step++) t.mock.timers.tick(100); // the test clock runs one repeat per tick
  assert.ok(frames.length > before + 3);
  assert.notEqual(frames.at(-1), frames.at(-2));
  buddy.handleEvent('mail', { text: 'Secret subject' });
  assert.equal(buddy.whatIsShowing().text, '');
  buddy.stop();
});

test('new settings swap the face pack while running and redraw', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const drawn = [];
  const plain = new Map([['idle', checkAndPrepareFace('idle', { frames: [{ shapes: [{ rect: [0, 0, 1, 1] }] }] })]]);
  const other = new Map([['idle', checkAndPrepareFace('idle', { frames: [{ shapes: [{ rect: [0, 0, 8, 8] }] }] })]]);
  const buddy = new Buddy({ faces: plain, events: checkEvents({}, ['idle']), displays: [{ draw: (bytes) => drawn.push(bytes[0]) }] });
  buddy.start();
  buddy.useSettings({ faces: other, events: checkEvents({}, ['idle']), icons: new Map() });
  assert.deepEqual(drawn, [0b10000000, 0b11111111]);
  assert.throws(() => buddy.useSettings({ faces: new Map(), events: new Map(), icons: new Map() }), /idle/);
  buddy.stop();
});
