import test from 'node:test';
import assert from 'node:assert/strict';
import { checkEvents } from '../src/check-events.js';

test('short form: event name to face name', () => {
  const events = checkEvents({ working: 'working' }, ['idle', 'working']);
  assert.deepEqual(events.get('working'), { face: 'working', topRow: null, bigText: false, icon: null, seconds: null, showText: true, showIcon: true, urgent: false, onlyWhenNothingElse: false, label: '' });
});

test('long form: show a face for some seconds', () => {
  const events = checkEvents({ done: { face: 'done', seconds: 5 } }, ['idle', 'done']);
  assert.deepEqual(events.get('done'), { face: 'done', topRow: null, bigText: false, icon: null, seconds: 5, showText: true, showIcon: true, urgent: false, onlyWhenNothingElse: false, label: '' });
});

test('an event that is not in the settings gives nothing', () => {
  assert.equal(checkEvents({}, ['idle']).get('nope'), undefined);
});

test('an event naming a missing face is refused with the fix', () => {
  assert.throws(() => checkEvents({ done: 'party' }, ['idle']), /party.*faces folder/s);
});

test('"showText": false switches the text off for that event', () => {
  const events = checkEvents({ mail: { face: 'idle', showText: false } }, ['idle']);
  assert.equal(events.get('mail').showText, false);
});

test('seconds 0 means until something else happens', () => {
  assert.equal(checkEvents({ working: { face: 'working', seconds: 0 } }, ['idle', 'working']).get('working').seconds, null);
});

test('an event can sit in the top row instead of taking the face', () => {
  const events = checkEvents({ rain: { topRow: 'cloud' } }, ['idle'], ['cloud']);
  assert.equal(events.get('rain').topRow, 'cloud');
  assert.equal(events.get('rain').face, null);
  assert.throws(() => checkEvents({ rain: { topRow: 'sun' } }, ['idle'], ['cloud']), /sun.*icons folder/s);
});

test('"onlyWhenNothingElse" is read', () => {
  assert.equal(checkEvents({ asleep: { face: 'idle', onlyWhenNothingElse: true } }, ['idle']).get('asleep').onlyWhenNothingElse, true);
});
