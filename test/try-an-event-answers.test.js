import test from 'node:test';
import assert from 'node:assert/strict';
import { Buddy } from '../src/decide-what-is-on-screen.js';
import { checkAndPrepareFace } from '../src/load-faces.js';
import { checkEvents } from '../src/check-events.js';
import { startLocalServer } from '../src/local-server.js';
import { createBrowserPreview } from '../src/browser-preview.js';

const EVENTS = {
  working: { face: 'working', label: 'Working' },
  focus: { face: 'working', label: 'Focus' },
  asleep: { face: 'asleep', onlyWhenNothingElse: true },
  'needs-you': { face: 'waiting', label: 'Needs you', urgent: true },
  done: { face: 'done', label: 'Done', seconds: 6 },
  rain: { topRow: 'cloud' },
};

function makeBuddy(t) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const face = (name) => checkAndPrepareFace(name, { frames: [{ ms: 50, shapes: [{ rect: [0, 0, 1, 1] }] }] });
  const faces = new Map(['idle', 'working', 'asleep', 'waiting', 'done'].map((name) => [name, face(name)]));
  const icons = new Map([['cloud', { name: 'cloud', rows: Array(11).fill('...........') }]]);
  const buddy = new Buddy({ faces, icons, events: checkEvents(EVENTS, [...faces.keys()], ['cloud']), displays: [] });
  buddy.start();
  t.after(() => buddy.stop());
  const send = (event, source = 'page') => buddy.handleEvent(event, { source }).answer;
  return { buddy, send };
}

test('an event that shows says so', (t) => {
  const { send } = makeBuddy(t);
  assert.equal(send('asleep'), 'asleep is showing now.');
  assert.equal(send('working'), 'working is showing now.');
  assert.equal(send('rain'), 'rain is in the top row now.');
});

test('an event that only shows while nothing else is going on says what is showing instead', (t) => {
  const { send } = makeBuddy(t);
  send('working', 'agent');
  assert.equal(send('asleep'), 'asleep only shows while nothing else is going on. Showing now: Working.');
});

test('an event that waits behind something urgent says so', (t) => {
  const { send } = makeBuddy(t);
  send('needs-you', 'agent');
  assert.equal(send('working'), 'working waits while something urgent is up. Showing now: Needs you.');
  assert.equal(send('done'), 'done waits while something urgent is up. Showing now: Needs you.');
});

test('an event that waits for a timed one says for how long', (t) => {
  const { send } = makeBuddy(t);
  send('done', 'agent');
  assert.equal(send('working'), 'working waits while Done shows for its 6 seconds. Showing now: Done.');
});

test('an event that waits behind a newer one of the same kind says so', (t) => {
  const { send } = makeBuddy(t);
  send('working');
  send('focus', 'timer');
  assert.equal(send('working'), 'working waits: Focus came later, and the latest shows first. Showing now: Focus.');
});

test('two urgent events say they take turns', (t) => {
  const { send } = makeBuddy(t);
  send('needs-you', 'agent');
  assert.equal(send('needs-you'), 'needs-you is showing now, taking turns with the other urgent events.');
});

test('idle says what it took away and what is showing now', (t) => {
  const { send } = makeBuddy(t);
  send('working');
  assert.equal(send('idle'), 'idle took away what this sender was showing. Showing now: idle.');
  send('working', 'agent');
  assert.equal(send('idle'), 'idle took away what this sender was showing. Showing now: Working.');
});

test('POST /event answers in words', async (t) => {
  const { buddy } = makeBuddy(t);
  t.mock.timers.reset();
  buddy.handleEvent('working', { source: 'agent' });
  const server = await startLocalServer({ buddy, port: 0 });
  t.after(() => server.close());
  const reply = await fetch(`http://127.0.0.1:${server.port}/event`, { method: 'POST', body: JSON.stringify({ event: 'asleep' }) });
  assert.equal((await reply.json()).answer, 'asleep only shows while nothing else is going on. Showing now: Working.');
});

test('the preview page shows the answer under the event buttons', () => {
  const preview = createBrowserPreview({ getEvents: () => ['working'] });
  let html = '';
  preview.answerRequest({ url: '/' }, { writeHead: () => {}, end: (text) => { html = text; } });
  assert.match(html, /<button data-event="idle">idle<\/button><\/div>\n<p id="answer" role="status"><\/p>/);
  assert.match(html, /getElementById\('answer'\)\.textContent = \[result\.ok \? result\.answer : result\.message, result\.warning\]/);
});
