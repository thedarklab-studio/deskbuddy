import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createScriptRunner } from '../src/run-scripts.js';
import { createStore } from '../src/store.js';
import { createProblemList } from '../src/problems.js';
import { createPageSettingsChanger } from '../src/change-settings-from-the-page.js';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function until(isTrue, what) {
  for (let waited = 0; waited < 5000; waited += 20) {
    if (isTrue()) return;
    await sleep(20);
  }
  assert.fail(`waited 5 seconds for: ${what}`);
}

const TIMER = `export function start({ settings, send, whenButtonIsPressed }) {
  if (!(settings.minutes > 0)) throw new Error('settings.json needs "minutes" for timer: a number above 0.');
  send('working', { text: 'started with ' + settings.minutes });
  whenButtonIsPressed(() => send('working', { text: 'pressed with ' + settings.minutes }));
}`;

function aProject(t, settings) {
  const folder = mkdtempSync(join(tmpdir(), 'tictac-buddy-tried-first-'));
  writeFileSync(join(folder, 'settings.json'), JSON.stringify(settings));
  writeFileSync(join(folder, 'timer.js'), TIMER);
  const said = [];
  const problems = createProblemList();
  const runner = createScriptRunner({ folder, send: (event, { text, source }) => { said.push(`${source}: ${event} ${text ?? ''}`.trim()); return { ok: true }; }, takeAway: () => {}, store: createStore(join(folder, 'store.json')), print: () => {}, problems });
  t.after(() => runner.stopAll());
  let inUse = { settings };
  const use = (checked) => {
    inUse = checked;
    runner.useSettings(checked.settings.scripts);
  };
  use({ settings });
  const changeSetting = createPageSettingsChanger({ root: folder, checkEverything: (changed) => ({ settings: changed }), scripts: runner, getSettingsInUse: () => inUse.settings, use });
  return { folder, said, runner, changeSetting, saved: () => JSON.parse(readFileSync(join(folder, 'settings.json'), 'utf8')) };
}

test('a script value the script cannot start with is refused with its own words, kept out of settings.json, and the script keeps running as it was', async (t) => {
  const project = aProject(t, { scripts: { timer: { on: true, minutes: 5 } } });
  await until(() => project.said.includes('timer: working started with 5'), 'the timer to start');
  await assert.rejects(project.changeSetting([{ path: ['scripts', 'timer', 'minutes'], value: 0 }]), {
    message: 'Not saved: the script "timer" cannot start with that. It says: settings.json needs "minutes" for timer: a number above 0.',
  });
  assert.equal(project.saved().scripts.timer.minutes, 5);
  assert.equal(project.runner.pressButtonFor('timer', 'shortPress'), 'pressed');
  await until(() => project.said.includes('timer: working pressed with 5'), 'the old timer to answer the button');
  assert.ok(!project.said.includes('timer: idle'), 'what it showed was not taken away');
});

test('a script value it can start with is saved, and the script started with it once', async (t) => {
  const project = aProject(t, { scripts: { timer: { on: true, minutes: 5 } } });
  await until(() => project.said.includes('timer: working started with 5'), 'the timer to start');
  await project.changeSetting([{ path: ['scripts', 'timer', 'minutes'], value: 7 }]);
  assert.equal(project.saved().scripts.timer.minutes, 7);
  await sleep(100);
  assert.deepEqual(project.said.filter((line) => line.includes('started with 7')), ['timer: working started with 7']);
  assert.equal(project.runner.pressButtonFor('timer', 'shortPress'), 'pressed');
  await until(() => project.said.includes('timer: working pressed with 7'), 'the new timer to answer the button');
});

test('a script that is switched off is not started just to check', async (t) => {
  const project = aProject(t, { scripts: { timer: { on: false, minutes: 5 } } });
  await project.changeSetting([{ path: ['scripts', 'timer', 'minutes'], value: 0 }]);
  assert.equal(project.saved().scripts.timer.minutes, 0);
  await sleep(100);
  assert.deepEqual(project.said, []);
  await assert.rejects(project.changeSetting([{ path: ['scripts', 'timer', 'on'], value: true }]), /cannot start with that/);
  assert.equal(project.saved().scripts.timer.on, false);
});
