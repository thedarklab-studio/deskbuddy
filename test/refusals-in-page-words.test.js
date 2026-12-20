import test from 'node:test';
import assert from 'node:assert/strict';
import { checkEvents } from '../src/check-events.js';
import { whatIsWrongWithTheButtonInBothWords } from '../src/button.js';
import { inPageWords } from '../src/problem-in-settings.js';

const FACES = ['idle', 'done'];
const ICONS = ['cloud'];
const refusalOf = (events) => {
  try {
    checkEvents(events, FACES, ICONS);
  } catch (error) {
    return error;
  }
  return assert.fail(`not refused: ${JSON.stringify(events)}`);
};

test('switching off the only place of an event is refused in words for the page', () => {
  const refused = refusalOf({ focus: { label: 'Focus' } });
  assert.equal(inPageWords(refused), 'An event has to show somewhere. Switch on another place first.');
  assert.match(refused.message, /^settings\.json: the event "focus" does not say where it shows\. Give it "face"/);
});

test('no refusal on the page starts with settings.json or asks the reader to type JSON', () => {
  const refusals = [
    { focus: {} },
    { focus: { bigText: true, face: 'done' } },
    { focus: { face: 'party' } },
    { focus: { topRow: 'sun' } },
    { focus: { face: 'done', icon: 'sun' } },
    { focus: { face: 'done', seconds: -1 } },
    { focus: { face: 'done', urgent: true, onlyWhenNothingElse: true } },
    { idle: { face: 'done' } },
  ].map((events) => inPageWords(refusalOf(events)));
  const button = [{ holdAfterSeconds: 0 }, { doublePressWithinSeconds: 0 }, { holdAfterSeconds: 11 }, { doublePressWithinSeconds: 3 }].map((times) => whatIsWrongWithTheButtonInBothWords(times).onThePage);
  for (const words of [...refusals, ...button]) {
    assert.doesNotMatch(words, /^settings\.json/, words);
    assert.doesNotMatch(words, /[{}]|": /, words);
  }
});
