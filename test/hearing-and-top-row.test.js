import test from 'node:test';
import assert from 'node:assert/strict';
import { Buddy } from '../src/decide-what-is-on-screen.js';
import { checkEvents } from '../src/check-events.js';
import { checkAndPrepareFace, SCREEN_WIDTH } from '../src/load-faces.js';
import { checkIcon } from '../src/load-icons.js';
import { drawTopRow, TOP_ROW_HEIGHT } from '../src/draw-top-row.js';

const face = (name) => checkAndPrepareFace(name, { description: name, frames: [{ ms: 1000, shapes: [{ rect: [40, 20, 20, 20] }] }] });
const faces = new Map(['idle', 'working', 'waiting', 'asleep'].map((name) => [name, face(name)]));
const cloud = checkIcon('cloud', { rows: Array(11).fill('###########') });
const sun = checkIcon('sun', { rows: Array(11).fill('#.#.#.#.#.#') });
const icons = new Map([['cloud', cloud], ['sun', sun]]);
const EVENTS = {
  working: { face: 'working', label: 'Working' },
  'needs-you': { face: 'waiting', urgent: true },
  asleep: { face: 'asleep', onlyWhenNothingElse: true },
  rain: { topRow: 'cloud' },
  sunny: { topRow: 'sun' },
};
function makeBuddy(drawn = []) {
  const buddy = new Buddy({ faces, icons, events: checkEvents(EVENTS, [...faces.keys()], [...icons.keys()]), displays: [{ draw: (bytes) => drawn.push(Buffer.from(bytes)) }] });
  buddy.start();
  return buddy;
}
const lit = (bytes, x, y) => (bytes[(y * SCREEN_WIDTH + x) >> 3] & (0x80 >> (x & 7))) !== 0;

test('an event marked onlyWhenNothingElse shows only while nothing else is going on', () => {
  const buddy = makeBuddy();
  buddy.handleEvent('asleep', { source: 'night', fromAScript: true });
  assert.equal(buddy.whatIsShowing().face, 'asleep');
  buddy.handleEvent('working', { source: 'agent' });
  assert.equal(buddy.whatIsShowing().face, 'working');
  buddy.handleEvent('idle', { source: 'agent' });
  assert.equal(buddy.whatIsShowing().face, 'asleep');
  buddy.handleEvent('idle', { source: 'night' });
  assert.equal(buddy.whatIsShowing().face, 'idle');
  buddy.stop();
});

test('what a script shows stays; what another program shows is forgotten when it goes silent', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const buddy = makeBuddy();
  buddy.handleEvent('working', { source: 'a-script', fromAScript: true });
  t.mock.timers.tick(2 * 60 * 60 * 1000);
  assert.equal(buddy.whatIsShowing().face, 'working');
  buddy.handleEvent('idle', { source: 'a-script', fromAScript: true });
  buddy.handleEvent('working', { source: 'a-program' });
  t.mock.timers.tick(2 * 60 * 60 * 1000);
  assert.equal(buddy.whatIsShowing().face, 'idle');
  buddy.stop();
});

test('the buddy tells its listeners about every event it knows, with who sent it', () => {
  const buddy = makeBuddy();
  const heard = [];
  buddy.whenSomethingHappens((event, details) => heard.push([event, details.text, details.source]));
  buddy.handleEvent('working', { text: 'Bash', source: 'agent' });
  buddy.handleEvent('nonsense', { source: 'agent' });
  buddy.handleEvent('idle', { source: 'agent' });
  assert.deepEqual(heard, [['working', 'Bash', 'agent'], ['idle', '', 'agent']]);
  buddy.stop();
});

test('a top row event sits on top of whatever face is showing, and leaves the face alone', () => {
  const drawn = [];
  const buddy = makeBuddy(drawn);
  buddy.handleEvent('rain', { text: '12', source: 'weather', fromAScript: true });
  assert.deepEqual(buddy.whatIsShowing(), { face: 'idle', text: '', icon: '', topRow: [{ icon: 'cloud', text: '12' }] });
  assert.ok(lit(drawn.at(-1), SCREEN_WIDTH - 1, 0), 'the cloud is in the top right corner');
  assert.ok(lit(drawn.at(-1), 45, 25), 'the face is still there');
  buddy.handleEvent('needs-you', { source: 'agent' });
  assert.equal(buddy.whatIsShowing().face, 'waiting');
  assert.equal(buddy.whatIsShowing().topRow.length, 1);
  buddy.handleEvent('idle', { source: 'weather' });
  assert.deepEqual(buddy.whatIsShowing().topRow, []);
  assert.ok(!lit(drawn.at(-1), SCREEN_WIDTH - 1, 0), 'the cloud is gone');
  buddy.stop();
});

test('things in the top row line up from the right in the order they started', () => {
  const pixels = drawTopRow(new Uint8Array(SCREEN_WIDTH * 64), [{ icon: cloud, text: '' }, { icon: sun, text: '' }]);
  assert.equal(pixels[SCREEN_WIDTH - 1], 1, 'the cloud is at the right edge');
  assert.equal(pixels[SCREEN_WIDTH - 12], 0, 'a gap');
  assert.equal(pixels[SCREEN_WIDTH - 13 - 11], 1, 'the sun starts to the left of it');
  assert.equal(pixels[SCREEN_WIDTH - 13 - 10], 0);
});

test('a top row thing clears only its own box, and what does not fit is left out', () => {
  const full = new Uint8Array(SCREEN_WIDTH * 64).fill(1);
  const one = drawTopRow(full, [{ icon: sun, text: 'AB' }]);
  const boxLeft = SCREEN_WIDTH - (11 + 3 + 12) - 1;
  assert.equal(one[boxLeft - 1], 1, 'left of the box is untouched');
  assert.equal(one[boxLeft], 0, 'the box is cleared');
  assert.equal(one[TOP_ROW_HEIGHT * SCREEN_WIDTH + SCREEN_WIDTH - 1], 1, 'below the row is untouched');
  assert.equal(full[SCREEN_WIDTH - 2], 1, 'the picture it was given is left alone');
  const many = Array.from({ length: 12 }, () => ({ icon: cloud, text: '' }));
  assert.doesNotThrow(() => drawTopRow(full, many));
});
