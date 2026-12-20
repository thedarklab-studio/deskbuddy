import test from 'node:test';
import assert from 'node:assert/strict';
import { Buddy } from '../src/decide-what-is-on-screen.js';
import { checkAndPrepareFace } from '../src/load-faces.js';
import { checkEvents } from '../src/check-events.js';

const face = (name) => checkAndPrepareFace(name, { frames: [{ shapes: [{ rect: [0, 0, 1, 1] }] }] });
const make = (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const faces = new Map(['idle', 'working', 'waiting', 'done'].map((n) => [n, face(n)]));
  const rules = checkEvents({
    working: 'working', done: { face: 'done', seconds: 6 }, 'needs-you': { face: 'waiting', urgent: true },
  }, [...faces.keys()]);
  const buddy = new Buddy({ faces, events: rules, displays: [] });
  buddy.start();
  return buddy;
};
const shown = (buddy) => `${buddy.whatIsShowing().face}:${buddy.whatIsShowing().text}`;

test('working from one source does not wipe needs-you from another', (t) => {
  const buddy = make(t);
  buddy.handleEvent('needs-you', { text: 'Allow?', source: 'claude' });
  buddy.handleEvent('working', { text: 'bash', source: 'opencode' });
  assert.equal(shown(buddy), 'waiting:Allow?');
  buddy.stop();
});

test('when the urgent one clears, the screen falls back to what is still going on', (t) => {
  const buddy = make(t);
  buddy.handleEvent('working', { text: 'bash', source: 'opencode' });
  buddy.handleEvent('needs-you', { text: 'Allow?', source: 'claude' });
  buddy.handleEvent('working', { text: 'edit', source: 'claude' });
  assert.equal(shown(buddy), 'working:edit', 'same level: the most recent wins');
  buddy.handleEvent('idle', { source: 'claude' });
  assert.equal(shown(buddy), 'working:bash');
  buddy.handleEvent('idle', { source: 'opencode' });
  assert.equal(shown(buddy), 'idle:');
  buddy.stop();
});

test('a timed alert shows over working, then steps back; it does not interrupt needs-you', (t) => {
  const buddy = make(t);
  buddy.handleEvent('working', { text: 'bash', source: 'opencode' });
  buddy.handleEvent('done', { source: 'claude' });
  assert.equal(shown(buddy), 'done:');
  t.mock.timers.tick(6100);
  assert.equal(shown(buddy), 'working:bash');
  buddy.handleEvent('needs-you', { text: 'Allow?', source: 'claude' });
  buddy.handleEvent('done', { source: 'opencode' });
  assert.equal(shown(buddy), 'waiting:Allow?');
  buddy.stop();
});

test('two sources that both need you take turns', (t) => {
  const buddy = make(t);
  buddy.handleEvent('needs-you', { text: 'A', source: 'claude' });
  buddy.handleEvent('needs-you', { text: 'B', source: 'opencode' });
  const seen = new Set();
  for (let step = 0; step < 4; step++) { seen.add(shown(buddy)); t.mock.timers.tick(3100); }
  assert.deepEqual([...seen].sort(), ['waiting:A', 'waiting:B']);
  buddy.stop();
});

test('the source defaults to the icon name, then to one shared source', (t) => {
  const buddy = make(t);
  buddy.handleEvent('needs-you', { text: 'A', icon: 'claude' });
  buddy.handleEvent('working', { icon: 'opencode' });
  assert.equal(shown(buddy), 'waiting:A');
  buddy.handleEvent('working', { icon: 'claude' });
  assert.equal(shown(buddy), 'working:');
  buddy.stop();
});

test('a source that goes silent is forgotten after a while', (t) => {
  const buddy = make(t);
  buddy.handleEvent('working', { text: 'stuck', source: 'claude' });
  t.mock.timers.tick(31 * 60 * 1000);
  assert.equal(shown(buddy), 'idle:');
  buddy.stop();
});

test('a label explains the face: alone, with text, and when text is switched off', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const faces = new Map(['idle', 'working'].map((n) => [n, face(n)]));
  const rules = checkEvents({
    working: { face: 'working', label: 'Working' }, mail: { face: 'working', label: 'New email', showText: false }, plain: 'working',
  }, [...faces.keys()]);
  const buddy = new Buddy({ faces, events: rules, displays: [] });
  buddy.start();
  buddy.handleEvent('working');
  assert.equal(buddy.whatIsShowing().text, 'Working');
  buddy.handleEvent('working', { text: 'Bash' });
  assert.equal(buddy.whatIsShowing().text, 'Working: Bash');
  buddy.handleEvent('mail', { text: 'Secret subject' });
  assert.equal(buddy.whatIsShowing().text, 'New email');
  buddy.handleEvent('plain', { text: 'just text' });
  assert.equal(buddy.whatIsShowing().text, 'just text');
  buddy.stop();
});

test('the events that ship: asleep never shows a logo or text', async () => {
  const { readFileSync } = await import('node:fs');
  const rules = JSON.parse(readFileSync(new URL('../settings.json', import.meta.url), 'utf8')).events;
  assert.equal(rules.asleep.showIcon, false);
  assert.equal(rules.asleep.showText, false);
});
