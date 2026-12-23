import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createTheButtonsAnswers } from '../src/button-answers.js';
import { createProblemList } from '../src/problems.js';
import { createScriptRunner } from '../src/run-scripts.js';
import { createStore } from '../src/store.js';
import { createBrowserPreview } from '../src/browser-preview.js';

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
  return { button, problems, pressed, problemOfTheButton: () => problems.list().find(({ about }) => about === 'The button')?.text ?? '' };
}

const SETTINGS = { button: { shortPress: 'timer', doublePress: 'nothing', hold: 'quiet' }, scripts: { timer: { on: true }, quiet: { on: true } } };

test('a press answers in words what really happened', () => {
  const { button, pressed } = buttonWith(SETTINGS, { timer: 'uses the button', quiet: 'does not use the button' });
  assert.deepEqual(button.press(0), { press: 'shortPress', started: 'timer', answer: 'A short press started "timer".' });
  assert.deepEqual(pressed, [['timer', 'shortPress']]);
  assert.deepEqual(button.press(2), { press: 'hold', started: null, answer: 'A hold could not start "quiet": that script does not use the button. It needs whenButtonIsPressed(...) inside its start().' });
  assert.deepEqual(buttonWith({ ...SETTINGS, button: { shortPress: 'nothing' } }, {}).button.press(0), { press: 'shortPress', started: null, answer: 'A short press is set to nothing.' });
});

test('a press that waits to see if a second one follows says so, and has started nothing yet', () => {
  const { button } = buttonWith({ ...SETTINGS, button: { ...SETTINGS.button, doublePress: 'timer', doublePressWithinSeconds: 0.4 } }, { timer: 'uses the button' });
  assert.deepEqual(button.press(0), { press: 'shortPress', started: null, waitsToSeeIfItIsADoublePress: true, answer: 'A short press waits 0.4 seconds to see if a second press follows.' });
  button.press(0);
});

test('the problem names presses as people say them', () => {
  const { button, problemOfTheButton } = buttonWith(SETTINGS, { timer: 'does not use the button' });
  button.press(0);
  assert.match(problemOfTheButton(), /^is set to start "timer" on a short press, but/);
  assert.doesNotMatch(problemOfTheButton(), /shortPress|doublePress/);
});

test('the problem of the button is looked at again, and goes when its cause does', () => {
  const settings = { ...SETTINGS };
  const doesWithTheButton = {};
  const { button, problemOfTheButton } = buttonWith(settings, doesWithTheButton);
  button.press(0);
  assert.match(problemOfTheButton(), /not running/);
  doesWithTheButton.timer = 'does not use the button';
  button.lookAgain();
  assert.match(problemOfTheButton(), /does not use the button/);
  doesWithTheButton.timer = 'uses the button';
  button.lookAgain();
  assert.equal(problemOfTheButton(), '');
  delete doesWithTheButton.timer;
  button.press(0);
  settings.button = { shortPress: 'nothing' };
  button.lookAgain();
  assert.equal(problemOfTheButton(), '');
});

test('the runner tells when a script starts or stops, so the button can look again', async (t) => {
  const folder = mkdtempSync(join(tmpdir(), 'tictac-buddy-scripts-change-'));
  writeFileSync(join(folder, 'timer.js'), 'export function start({ whenButtonIsPressed }) { whenButtonIsPressed(() => {}); }');
  let changes = 0;
  const runner = createScriptRunner({ folder, send: () => ({ ok: true }), takeAway: () => {}, store: createStore(join(folder, 'store.json')), print: () => {}, problems: createProblemList(), whenTheScriptsChange: () => { changes += 1; } });
  t.after(() => runner.stopAll());
  runner.useSettings({ timer: { on: true } });
  for (let waited = 0; waited < 5000 && runner.whatEachScriptDoesWithTheButton().timer !== 'uses the button'; waited += 20) await new Promise((resolve) => setTimeout(resolve, 20));
  const afterItStarted = changes;
  assert.ok(afterItStarted > 0);
  runner.useSettings({ timer: { on: false } });
  assert.ok(changes > afterItStarted);
});

test('the page shows the answer of a press', () => {
  const preview = createBrowserPreview({});
  let html = '';
  preview.answerRequest({ url: '/' }, { writeHead: () => {}, end: (text) => { html = text; } });
  assert.match(html, /getElementById\('pressed'\)\.textContent = \(await reply\.json\(\)\)\.answer;/);
});
