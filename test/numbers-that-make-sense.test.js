import test from 'node:test';
import assert from 'node:assert/strict';
import { checkEvents } from '../src/check-events.js';
import { whatIsWrongWithTheButton, whatIsWrongWithTheButtonInBothWords } from '../src/button.js';
import { changeOneSetting } from '../src/settings-page.js';
import { valueOfABox } from '../src/settings-page-in-the-browser.js';
import { inPageWords } from '../src/problem-in-settings.js';

const refusal = (doIt) => {
  try {
    doIt();
  } catch (error) {
    return { forTheFile: error.message, onThePage: inPageWords(error) };
  }
  return null;
};

test('the seconds of an event are 0 or more, in settings.json and on the page', () => {
  for (const seconds of [-1, -5, 'ten']) {
    const refused = refusal(() => checkEvents({ done: { face: 'idle', seconds } }, ['idle']));
    assert.match(refused.forTheFile, /^settings\.json: the event "done" has "seconds": .*0 or more/);
    assert.equal(refused.onThePage, 'Seconds must be 0 or more: 0 means it stays until something else is sent.');
  }
  assert.equal(checkEvents({ done: { face: 'idle', seconds: 0 } }, ['idle']).get('done').seconds, null);
  assert.equal(checkEvents({ done: { face: 'idle', seconds: 2.5 } }, ['idle']).get('done').seconds, 2.5);
});

test('a double press is at most 2 seconds apart and a hold starts at most 10 seconds in, each saying why', () => {
  assert.match(whatIsWrongWithTheButton({ doublePressWithinSeconds: 1e9 }), /"doublePressWithinSeconds" can be at most 2.*short press waits that long/);
  assert.match(whatIsWrongWithTheButton({ holdAfterSeconds: 100000 }), /"holdAfterSeconds" can be at most 10.*nobody holds a button longer/);
  assert.equal(whatIsWrongWithTheButton({ doublePressWithinSeconds: 2, holdAfterSeconds: 10 }), '');
  assert.equal(whatIsWrongWithTheButtonInBothWords({ doublePressWithinSeconds: 3 }).onThePage, 'A double press can be at most 2 seconds apart: a short press waits that long before it counts.');
  assert.equal(whatIsWrongWithTheButtonInBothWords({ holdAfterSeconds: 11 }).onThePage, 'A hold can start at most 10 seconds in: nobody holds a button longer.');
  assert.doesNotMatch(whatIsWrongWithTheButtonInBothWords({ holdAfterSeconds: 0 }).onThePage, /"/);
  assert.equal(whatIsWrongWithTheButtonInBothWords({}), null);
});

test('an empty box or one that is not a number is refused, and is not taken as 0', () => {
  assert.equal(valueOfABox('number', { value: '', checked: false }), null);
  assert.equal(valueOfABox('number', { value: '  ', checked: false }), null);
  assert.equal(valueOfABox('number', { value: '2.5', checked: false }), 2.5);
  assert.equal(valueOfABox('yes-no', { value: 'on', checked: true }), true);
  assert.equal(valueOfABox('text', { value: 'Hi', checked: false }), 'Hi');
  const settings = { button: { holdAfterSeconds: 1 } };
  assert.throws(() => changeOneSetting(settings, ['button', 'holdAfterSeconds'], null), { message: 'That is not a number.' });
  assert.throws(() => changeOneSetting(settings, ['button', 'holdAfterSeconds'], ''), { message: 'That is not a number.' });
});
