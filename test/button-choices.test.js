import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createScriptRunner } from '../src/run-scripts.js';
import { createStore } from '../src/store.js';
import { createProblemList } from '../src/problems.js';
import { drawSettingsPage } from '../src/settings-page.js';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

test('the runner says, for each script that runs, whether it uses the button', async (t) => {
  const folder = mkdtempSync(join(tmpdir(), 'tictac-buddy-button-choices-'));
  writeFileSync(join(folder, 'listener.js'), 'export function start({ whenButtonIsPressed }) { whenButtonIsPressed(() => {}); }');
  writeFileSync(join(folder, 'quiet.js'), 'export function start() {}');
  writeFileSync(join(folder, 'off.js'), 'export function start({ whenButtonIsPressed }) { whenButtonIsPressed(() => {}); }');
  const runner = createScriptRunner({ folder, send: () => ({ ok: true }), takeAway: () => {}, store: createStore(join(folder, 'store.json')), print: () => {}, problems: createProblemList() });
  t.after(() => runner.stopAll());
  runner.useSettings({ listener: { on: true }, quiet: { on: true }, off: { on: false } });
  assert.deepEqual(runner.whatEachScriptDoesWithTheButton(), { listener: 'starting', quiet: 'starting' });
  for (let waited = 0; waited < 5000 && Object.values(runner.whatEachScriptDoesWithTheButton()).includes('starting'); waited += 20) await sleep(20);
  assert.deepEqual(runner.whatEachScriptDoesWithTheButton(), { listener: 'uses the button', quiet: 'does not use the button' });
  assert.equal(runner.pressButtonFor('quiet', 'hold', 1), 'does not use the button');
});

const SETTINGS = {
  button: { shortPress: 'focus-timer', doublePress: 'nothing', hold: 'new-video' },
  scripts: { 'focus-timer': { on: true }, 'new-video': { on: true }, 'tea-timer': { on: false }, weather: { on: true }, waking: { on: true } },
};
const CHOICES = { whatEachScriptDoesWithTheButton: { 'focus-timer': 'uses the button', 'new-video': 'does not use the button', waking: 'starting' } };
const rowFor = (html, press) => html.match(new RegExp(`data-path="\\[&#34;button&#34;,&#34;${press}&#34;\\]"[^>]*>.*?</label>`, 's'))[0];
const optionsIn = (row) => [...row.matchAll(/<option value="([^"]*)"/g)].map((match) => match[1]);
const pageWith = (button) => drawSettingsPage({ ...SETTINGS, button: { ...SETTINGS.button, ...button } }, { choices: CHOICES });

test('a press offers only nothing and the scripts that are on and listen for the button', () => {
  const row = rowFor(pageWith({}), 'doublePress');
  assert.deepEqual(optionsIn(row), ['nothing', 'focus-timer']);
  assert.doesNotMatch(row, /class="warning"/);
});

test('a saved press that cannot work is shown as it is, and says why next to it', () => {
  const says = (script) => {
    const row = rowFor(pageWith({ shortPress: script }), 'shortPress');
    assert.match(row, new RegExp(`<option value="${script}" selected>`));
    return row.match(/<small class="warning">(.*?)<\/small>/)?.[1] ?? '';
  };
  assert.equal(says('new-video'), '&#34;New video&#34; does not listen for the button, so this press does nothing. Pick another.');
  assert.equal(says('tea-timer'), '&#34;Tea timer&#34; is switched off, so this press does nothing. Switch it on under Scripts, or pick another.');
  assert.equal(says('weather'), '&#34;Weather&#34; is on but not running, so this press does nothing. See the problems at the top.');
  assert.equal(says('ghost'), 'There is no script called &#34;ghost&#34;, so this press does nothing. Pick another.');
  assert.equal(says('waking'), '');
  assert.equal(says('focus-timer'), '');
});
