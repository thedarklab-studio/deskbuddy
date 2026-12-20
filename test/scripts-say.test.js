import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createScriptRunner } from '../src/run-scripts.js';
import { createProblemList } from '../src/problems.js';
import { createStore } from '../src/store.js';
import { drawSettingsPage } from '../src/settings-page.js';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

test('the last thing a script said can be read, and is gone when the script is switched off', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'scripts-say-'));
  writeFileSync(join(folder, 'weather.js'), "export function start({ log }) { log('first'); log('needs a key in secrets.json'); }");
  const runner = createScriptRunner({ folder, send: () => ({ ok: true }), takeAway() {}, store: createStore(join(folder, 'store.json')), print() {}, problems: createProblemList() });
  runner.useSettings({ weather: { on: true } });
  for (let waited = 0; waited < 5000 && !runner.lastLogOfEachScript().weather; waited += 20) await sleep(20);
  await sleep(50);
  assert.equal(runner.lastLogOfEachScript().weather.text, 'needs a key in secrets.json');
  assert.ok(runner.lastLogOfEachScript().weather.at instanceof Date);
  runner.useSettings({ weather: { on: false } });
  assert.deepEqual(runner.lastLogOfEachScript(), {});
  await runner.stopAll();
});

test('the settings page shows what each script last said, under its name', () => {
  const page = drawSettingsPage({ scripts: { weather: { on: true } } }, { lastLogs: { weather: { text: 'needs a <key>', at: new Date(2026, 0, 1, 14, 5) } } });
  assert.match(page, /<h3>Weather<\/h3><p class="last-log">Said at [^<]*: needs a &lt;key&gt;<\/p>/);
  assert.doesNotMatch(drawSettingsPage({ scripts: { weather: { on: true } } }), /last-log/);
});
