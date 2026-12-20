import test from 'node:test';
import assert from 'node:assert/strict';
import { changeOneSetting } from '../src/settings-page.js';
import { checkEvents } from '../src/check-events.js';

const SETTINGS = { events: { done: { face: 'done', label: 'Done' } } };

test('a label saved on the page is trimmed, and one of only spaces is left out like an empty one', () => {
  assert.equal(changeOneSetting(SETTINGS, ['events', 'done', 'label'], '  Ready  ').events.done.label, 'Ready');
  assert.deepEqual(changeOneSetting(SETTINGS, ['events', 'done', 'label'], '   ').events.done, { face: 'done' });
});

test('a label of only spaces in settings.json is no label', () => {
  const events = checkEvents({ done: { face: 'done', label: '   ' }, working: { face: 'done', label: ' Working ' } }, ['idle', 'done']);
  assert.equal(events.get('done').label, '');
  assert.equal(events.get('working').label, 'Working');
});
