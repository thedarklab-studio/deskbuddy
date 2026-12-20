import test from 'node:test';
import assert from 'node:assert/strict';
import { Buddy } from '../src/decide-what-is-on-screen.js';
import { checkAndPrepareFace } from '../src/load-faces.js';
import { checkEvents } from '../src/check-events.js';
import { howManyFitInTheTopRow } from '../src/draw-top-row.js';

const cloud = { name: 'cloud', rows: Array(11).fill('...........') };
const EVENTS = { rain: { topRow: 'cloud' }, wind: { topRow: 'cloud' }, done: { topRow: 'cloud' }, storm: { face: 'sad', topRow: 'cloud' }, working: { face: 'working' }, hail: { face: 'sad', topRow: 'cloud', seconds: 5 } };

function makeBuddy(t) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const face = (name) => checkAndPrepareFace(name, { frames: [{ ms: 50, shapes: [{ rect: [0, 0, 1, 1] }] }] });
  const faces = new Map(['idle', 'sad', 'working'].map((name) => [name, face(name)]));
  const buddy = new Buddy({ faces, icons: new Map([['cloud', cloud]]), events: checkEvents(EVENTS, [...faces.keys()], ['cloud']), displays: [] });
  buddy.start();
  t.after(() => buddy.stop());
  return (event, source, text = '') => buddy.handleEvent(event, { source, text, fromAScript: true }).answer;
}

test('the drawing code says how many things fit in the top row', () => {
  const withText = { icon: cloud, text: 'ABCDEFGH' };
  assert.equal(howManyFitInTheTopRow([withText, withText, withText]), 2);
  assert.equal(howManyFitInTheTopRow([{ icon: cloud, text: '' }, { icon: cloud, text: '' }]), 2);
  assert.equal(howManyFitInTheTopRow([]), 0);
});

test('an icon that has no room in the top row says so, and says what is there', (t) => {
  const send = makeBuddy(t);
  assert.equal(send('rain', 'one', 'ABCDEFGH'), 'rain is in the top row now.');
  assert.equal(send('wind', 'two', 'ABCDEFGH'), 'wind is in the top row now.');
  assert.equal(send('done', 'three', 'ABCDEFGH'), 'done is held for the top row, but there is no room: rain and wind are there now.');
});

test('an event with a face whose icon has no room says so after what its face does', (t) => {
  const send = makeBuddy(t);
  send('rain', 'one', 'ABCDEFGH');
  send('wind', 'two', 'ABCDEFGH');
  assert.equal(send('storm', 'three'), 'storm is showing now. Its icon is held for the top row, but there is no room: rain and wind are there now.');
  send('hail', 'four');
  assert.equal(send('storm', 'three'), 'storm is held for the top row, but there is no room: rain and wind are there now. Its face waits while hail shows for its 5 seconds. Showing now: hail.');
});
