import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createScriptRunner } from '../src/run-scripts.js';
import { createStore } from '../src/store.js';
import { createProblemList } from '../src/problems.js';
import { createTheButtonsAnswers } from '../src/button-answers.js';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function until(isTrue, what) {
  for (let waited = 0; waited < 5000; waited += 20) {
    if (isTrue()) return;
    await sleep(20);
  }
  assert.fail(`waited 5 seconds for: ${what}`);
}

const CHECKS_ITS_SETTINGS = `export function start({ settings, whenButtonIsPressed }) {
  if (!(settings.minutes > 0)) throw new Error('settings.json needs "minutes" for timer: a number above 0.');
  whenButtonIsPressed(() => {});
}`;
const CHECKS_ITS_SETTINGS_LATER = `export async function start({ settings, whenButtonIsPressed }) {
  if (!(settings.minutes > 0)) throw new Error('settings.json needs "minutes" for slow-timer: a number above 0.');
  whenButtonIsPressed(() => {});
}`;

test('a script whose start() fails is not running, and its problem says so', async (t) => {
  const folder = mkdtempSync(join(tmpdir(), 'tictac-buddy-did-not-start-'));
  writeFileSync(join(folder, 'timer.js'), CHECKS_ITS_SETTINGS);
  writeFileSync(join(folder, 'slow-timer.js'), CHECKS_ITS_SETTINGS_LATER);
  const problems = createProblemList();
  const runner = createScriptRunner({ folder, send: () => ({ ok: true }), takeAway: () => {}, store: createStore(join(folder, 'store.json')), print: () => {}, problems });
  t.after(() => runner.stopAll());
  runner.useSettings({ timer: { on: true, minutes: 0 }, 'slow-timer': { on: true, minutes: -5 } });
  const problemAbout = (name) => problems.list().find(({ about }) => about === `The script "${name}"`)?.text ?? '';
  await until(() => problemAbout('timer') && problemAbout('slow-timer'), 'both to fail');
  assert.equal(problemAbout('timer'), 'had an error: settings.json needs "minutes" for timer: a number above 0. It did not start, so it is not running.');
  assert.match(problemAbout('slow-timer'), /It did not start, so it is not running\.$/);
  assert.deepEqual(runner.namesRunning(), []);
  assert.deepEqual(runner.whatEachScriptDoesWithTheButton(), {});
  assert.equal(runner.pressButtonFor('timer', 'shortPress'), 'not running');
});

test('a press set to a script that is on but not running says so, and points to the script\'s own problem', () => {
  const problems = createProblemList();
  const settings = { button: { shortPress: 'timer', hold: 'off-timer' }, scripts: { timer: { on: true }, 'off-timer': { on: false } } };
  const scripts = { pressButtonFor: () => 'not running', whatEachScriptDoesWithTheButton: () => ({}) };
  const button = createTheButtonsAnswers({ problems, scripts, getSettings: () => settings });
  button.press(0);
  const [problem] = problems.list();
  assert.equal(problem.about, 'The button');
  assert.match(problem.text, /that script is not running\. The problem about the script "timer" says why\.$/);
  assert.doesNotMatch(problem.text, /does not use the button|whenButtonIsPressed|Switch it on/);
});
