import test from 'node:test';
import assert from 'node:assert/strict';
import { BUTTON_PRESSES, whatIsWrongWithTheButton, whatTheButtonDoesNotUse, whichPressItWas } from '../src/button.js';
import { drawSettingsPage } from '../src/settings-page.js';

const OLD_BUTTON = { shortPress: 'focus-timer', doublePress: 'nothing', hold: 'nothing', longHold: 'nothing', doublePressWithinSeconds: 0.4, holdAfterSeconds: 1, longHoldAfterSeconds: 3 };

test('the button has a short press, a double press and a hold, and nothing longer', () => {
  assert.deepEqual(BUTTON_PRESSES, ['shortPress', 'doublePress', 'hold']);
  assert.equal(whichPressItWas({ holdAfterSeconds: 1 }, 30), 'hold');
  assert.equal(whichPressItWas(undefined, 5), 'hold');
});

test('a settings.json from before, with a long hold, still works and is told to delete those lines', () => {
  assert.equal(whatIsWrongWithTheButton(OLD_BUTTON), '');
  assert.equal(whatIsWrongWithTheButton({ holdAfterSeconds: 2, longHoldAfterSeconds: 1 }), '');
  assert.equal(whatTheButtonDoesNotUse(OLD_BUTTON), 'has "longHold" and "longHoldAfterSeconds", which do nothing. Delete those 2 lines: the button has a short press, a double press and a hold.');
  assert.equal(whatTheButtonDoesNotUse({ hold: 'nothing', longHold: 'nothing' }), 'has "longHold", which does nothing. Delete that line: the button has a short press, a double press and a hold.');
  const { longHold, longHoldAfterSeconds, ...today } = OLD_BUTTON;
  assert.equal(whatTheButtonDoesNotUse(today), '');
  assert.equal(whatTheButtonDoesNotUse(undefined), '');
});

test('the page names each press in plain words, the hold with its seconds, and shows no long hold', () => {
  const html = drawSettingsPage({ button: OLD_BUTTON });
  assert.match(html, /<span>Short press<\/span>/);
  assert.match(html, /<span>Double press \(twice within 0\.4 seconds\)<\/span>/);
  assert.match(html, /<span>Press and hold \(1 second or longer\)<\/span>/);
  assert.match(html, /<span>Most seconds between the two presses of a double press<\/span>/);
  assert.match(html, /<span>Seconds before a press is a hold<\/span>/);
  assert.match(drawSettingsPage({ button: { hold: 'nothing', holdAfterSeconds: 2.5 } }), /<span>Press and hold \(2\.5 seconds or longer\)<\/span>/);
  assert.match(drawSettingsPage({ button: { hold: 'nothing' } }), /<span>Press and hold \(1 second or longer\)<\/span>/);
  assert.doesNotMatch(html, /long ?hold/i);
});
