import test from 'node:test';
import assert from 'node:assert/strict';
import { checkEvents } from '../src/check-events.js';
import { changesWhenABoxChanges } from '../src/settings-page-in-the-browser.js';
import { drawSettingsPage } from '../src/settings-page.js';
import { inPageWords } from '../src/problem-in-settings.js';

test('an event that is both urgent and only shows when nothing else does is refused, in settings.json and on the page', () => {
  let refused = null;
  try {
    checkEvents({ alarm: { face: 'idle', urgent: true, onlyWhenNothingElse: true } }, ['idle']);
  } catch (error) {
    refused = error;
  }
  assert.match(refused.message, /^settings\.json: the event "alarm" has "urgent": true and "onlyWhenNothingElse": true/);
  assert.equal(inPageWords(refused), 'An event cannot be urgent and also wait until nothing else is going on. Switch one of them off.');
  assert.doesNotThrow(() => checkEvents({ alarm: { face: 'idle', urgent: true, onlyWhenNothingElse: false } }, ['idle']));
});

test('on the page, switching one on switches the other off, and says so', () => {
  const both = { '["events","alarm","urgent"]': true, '["events","alarm","onlyWhenNothingElse"]': true };
  const valueOf = (values) => (path) => values[JSON.stringify(path)];
  assert.deepEqual(changesWhenABoxChanges(['events', 'alarm', 'urgent'], true, valueOf({ ...both, '["events","alarm","urgent"]': false })), {
    changes: [{ path: ['events', 'alarm', 'urgent'], value: true }, { path: ['events', 'alarm', 'onlyWhenNothingElse'], value: false }],
    note: '"Only when nothing else" is off now: an urgent event shows over everything.',
  });
  assert.deepEqual(changesWhenABoxChanges(['events', 'alarm', 'onlyWhenNothingElse'], true, valueOf(both)).changes.at(-1), { path: ['events', 'alarm', 'urgent'], value: false });
  assert.deepEqual(changesWhenABoxChanges(['events', 'alarm', 'urgent'], true, valueOf({})), { changes: [{ path: ['events', 'alarm', 'urgent'], value: true }], note: '' });
  assert.deepEqual(changesWhenABoxChanges(['events', 'alarm', 'urgent'], false, valueOf(both)).changes, [{ path: ['events', 'alarm', 'urgent'], value: false }]);
  assert.deepEqual(changesWhenABoxChanges(['button', 'holdAfterSeconds'], 2, valueOf({})).changes, [{ path: ['button', 'holdAfterSeconds'], value: 2 }]);
});

test('the page uses that switch for every box', () => {
  assert.match(drawSettingsPage({ facePack: 'default' }), /function changesWhenABoxChanges\(.*changesWhenABoxChanges\(pathOf\(setting\)/s);
});
