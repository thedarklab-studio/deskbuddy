import test from 'node:test';
import assert from 'node:assert/strict';
import { whatIsWrongWithTheButton, whatIsWrongWithTheButtonInBothWords } from '../src/button.js';
import { createTheButtonsAnswers } from '../src/button-answers.js';
import { createProblemList } from '../src/problems.js';

test('both times of the button are at least 0.1 seconds, each saying why, in the file and on the page', () => {
  assert.equal(whatIsWrongWithTheButton({ holdAfterSeconds: 0.0001 }), '"holdAfterSeconds" must be at least 0.1, or every press is a hold and a short press can never happen.');
  assert.equal(whatIsWrongWithTheButton({ doublePressWithinSeconds: 0.0001 }), '"doublePressWithinSeconds" must be at least 0.1, or a double press can never happen.');
  assert.equal(whatIsWrongWithTheButtonInBothWords({ holdAfterSeconds: 0.05 }).onThePage, 'The seconds before a press is a hold must be at least 0.1, or every press is a hold and a short press can never happen.');
  assert.equal(whatIsWrongWithTheButtonInBothWords({ doublePressWithinSeconds: 0.05 }).onThePage, 'The seconds between the two presses of a double press must be at least 0.1, or a double press can never happen.');
  for (const seconds of [0, -1, 'fast']) {
    assert.match(whatIsWrongWithTheButton({ holdAfterSeconds: seconds }), /must be at least 0\.1/);
    assert.match(whatIsWrongWithTheButton({ doublePressWithinSeconds: seconds }), /must be at least 0\.1/);
  }
  assert.equal(whatIsWrongWithTheButtonInBothWords({ doublePressWithinSeconds: 0.1, holdAfterSeconds: 0.1 }), null);
});

function buttonWith(settings, doesWithTheButton) {
  const problems = createProblemList();
  const pressed = [];
  const scripts = {
    whatEachScriptDoesWithTheButton: () => doesWithTheButton,
    pressButtonFor(name, press) {
      if (!doesWithTheButton[name]) return 'not running';
      if (doesWithTheButton[name] === 'does not use the button') return 'does not use the button';
      pressed.push([name, press]);
      return 'pressed';
    },
  };
  const button = createTheButtonsAnswers({ problems, scripts, getSettings: () => settings });
  return { button, pressed, problemOfTheButton: () => problems.list().find(({ about }) => about === 'The button')?.text ?? '' };
}

const WITH_A_DOUBLE_PRESS = { button: { shortPress: 'timer', doublePress: 'quiet', hold: 'nothing', doublePressWithinSeconds: 0.4 }, scripts: { timer: { on: true }, quiet: { on: true } } };

test('a short press that cannot start its script says so at once, and does not talk about waiting', () => {
  const cases = [
    [WITH_A_DOUBLE_PRESS, { quiet: 'uses the button', timer: 'does not use the button' }, 'that script does not use the button. It needs whenButtonIsPressed(...) inside its start().'],
    [{ ...WITH_A_DOUBLE_PRESS, scripts: { ...WITH_A_DOUBLE_PRESS.scripts, timer: { on: false } } }, { quiet: 'uses the button' }, 'that script is not running. Switch it on under "scripts" in settings.json.'],
    [WITH_A_DOUBLE_PRESS, { quiet: 'uses the button' }, 'that script is not running. The problem about the script "timer" says why.'],
  ];
  for (const [settings, doesWithTheButton, why] of cases) {
    const { button, pressed, problemOfTheButton } = buttonWith(settings, doesWithTheButton);
    const answer = button.press(0);
    assert.equal(answer.answer, `A short press could not start "timer": ${why}`);
    assert.equal(answer.started, null);
    assert.equal(problemOfTheButton(), `is set to start "timer" on a short press, but ${why}`);
    assert.equal(answer.waitsToSeeIfItIsADoublePress, true, 'it still waits, so a second press is still a double press');
    assert.deepEqual(button.press(0), { press: 'doublePress', started: 'quiet', answer: 'A double press started "quiet".' });
    assert.deepEqual(pressed, [['quiet', 'doublePress']]);
  }
});

test('a short press whose script can start still says it waits', () => {
  const { button, pressed } = buttonWith(WITH_A_DOUBLE_PRESS, { timer: 'starting', quiet: 'uses the button' });
  assert.deepEqual(button.press(0), { press: 'shortPress', started: null, waitsToSeeIfItIsADoublePress: true, answer: 'A short press waits 0.4 seconds to see if a second press follows.' });
  button.press(0);
  assert.deepEqual(pressed, [['quiet', 'doublePress']]);
});
