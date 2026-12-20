import test from 'node:test';
import assert from 'node:assert/strict';
import { changesWhenAPlaceIsSwitched } from '../src/settings-page-in-the-browser.js';
import { drawSettingsPage } from '../src/settings-page.js';

const FIRST_CHOICES = { face: 'asleep', topRow: 'cloud' };

test('a face switched off and on again comes back as it was, not as the first in the list', () => {
  const off = changesWhenAPlaceIsSwitched('face', false, { valuesNow: { face: 'working', topRow: '' }, firstChoices: FIRST_CHOICES, remembered: {} });
  assert.deepEqual(off.changes, [{ option: 'face', value: '' }]);
  const on = changesWhenAPlaceIsSwitched('face', true, { valuesNow: { face: '', topRow: '' }, firstChoices: FIRST_CHOICES, remembered: off.remembered });
  assert.deepEqual(on.changes, [{ option: 'face', value: 'working' }, { option: 'bigText', value: false }]);
});

test('going through big text and back brings the face and the icon back', () => {
  const toBigText = changesWhenAPlaceIsSwitched('bigText', true, { valuesNow: { face: 'working', topRow: 'sun' }, firstChoices: FIRST_CHOICES, remembered: {} });
  assert.deepEqual(toBigText.changes, [{ option: 'face', value: '' }, { option: 'topRow', value: '' }, { option: 'bigText', value: true }]);
  const faceAgain = changesWhenAPlaceIsSwitched('face', true, { valuesNow: { face: '', topRow: '' }, firstChoices: FIRST_CHOICES, remembered: toBigText.remembered });
  assert.deepEqual(faceAgain.changes, [{ option: 'face', value: 'working' }, { option: 'bigText', value: false }]);
  const iconAgain = changesWhenAPlaceIsSwitched('topRow', true, { valuesNow: { face: 'working', topRow: '' }, firstChoices: FIRST_CHOICES, remembered: faceAgain.remembered });
  assert.deepEqual(iconAgain.changes, [{ option: 'topRow', value: 'sun' }, { option: 'bigText', value: false }]);
});

test('an event that never had a face gets the first in the list', () => {
  const on = changesWhenAPlaceIsSwitched('face', true, { valuesNow: { face: '', topRow: 'cloud' }, firstChoices: FIRST_CHOICES, remembered: {} });
  assert.deepEqual(on.changes, [{ option: 'face', value: 'asleep' }, { option: 'bigText', value: false }]);
});

test('the page uses the same switch the tests check, and remembers per event while it is open', () => {
  const html = drawSettingsPage({ events: { focus: { face: 'working' } } }, { choices: { faces: ['asleep', 'working'], icons: ['cloud'] } });
  assert.match(html, /function changesWhenAPlaceIsSwitched\(/);
  assert.match(html, /rememberedForEachEvent/);
});
