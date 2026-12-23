import test from 'node:test';
import assert from 'node:assert/strict';
import { changeOneSetting, drawSettingsPage } from '../src/settings-page.js';
import { findSwitchedOffPrograms } from '../src/other-programs.js';
import { inPageWords } from '../src/problem-in-settings.js';

const SETTINGS = { otherPrograms: { claude: { on: true }, opencode: { on: false } } };
const FOLDERS = ['claude-code', 'opencode', 'some-tool'];
const theSwitchOf = (name) => `<label class="setting" data-path="[&#34;otherPrograms&#34;,&#34;${name}&#34;,&#34;on&#34;]" data-kind="yes-no"><span>On</span><input type="checkbox"`;

test('the page has one card with one switch for each other program in settings', () => {
  const html = drawSettingsPage(SETTINGS, { otherPrograms: FOLDERS });
  assert.equal(html.split('data-path="[&#34;otherPrograms').length - 1, 2);
  assert.ok(html.includes(`${theSwitchOf('claude')} checked>`));
  assert.ok(html.includes(`${theSwitchOf('opencode')}>`));
});

test('the page says where the steps to connect each program are, once', () => {
  const html = drawSettingsPage(SETTINGS, { otherPrograms: FOLDERS });
  for (const folder of FOLDERS) assert.equal(html.split(`other-programs/${folder}/README.md`).length - 1, 1, folder);
  assert.match(html, /<h3>Claude<\/h3>(?:(?!<\/div>).)*other-programs\/claude-code\/README\.md/s);
});

test('the switch on the page changes only that line in settings.json', () => {
  const changed = changeOneSetting(SETTINGS, ['otherPrograms', 'claude', 'on'], false);
  assert.deepEqual(changed, { otherPrograms: { claude: { on: false }, opencode: { on: false } } });
  assert.throws(() => changeOneSetting(SETTINGS, ['otherPrograms', 'claude', 'on'], 'off'), /must be yes or no/);
});

test('a wrong value under otherPrograms is refused in plain words', () => {
  for (const wrong of [{ claude: { on: 'false' } }, { claude: {} }, { claude: false }, { claude: null }]) {
    assert.throws(() => findSwitchedOffPrograms(wrong), (error) => {
      assert.match(error.message, /^settings\.json: .*"claude".*"on": true.*"on": false/);
      assert.doesNotMatch(inPageWords(error), /settings\.json|[{}]/);
      return true;
    });
  }
  for (const wrong of [false, 'off', ['claude'], null]) assert.throws(() => findSwitchedOffPrograms(wrong), /^Error: settings\.json: "otherPrograms"/);
});
