import test from 'node:test';
import assert from 'node:assert/strict';
import { drawSettingsPage } from '../src/settings-page.js';

const SETTINGS = {
  facePack: 'default',
  button: { shortPress: 'focus-timer', hold: 'nothing', holdAfterSeconds: 1 },
  events: { done: { face: 'done', label: 'Done', seconds: 6, urgent: false }, rain: { topRow: 'cloud' } },
  scripts: { 'focus-timer': { on: true, focusMinutes: 30 } },
};
const CHOICES = { facePacks: ['default', 'robot'], faces: ['idle', 'done'], icons: ['cloud', 'sun'], whatEachScriptDoesWithTheButton: { 'focus-timer': 'uses the button', 'new-video': 'uses the button' } };

test('the page has a part for the button, for what it shows, for scripts and for other programs', () => {
  const html = drawSettingsPage(SETTINGS, { choices: CHOICES, otherPrograms: ['some-tool'] });
  for (const title of ['Button', 'Events', 'Scripts', 'Other programs']) assert.match(html, new RegExp(`<h2>${title}</h2>`));
  assert.match(html, /<summary>Done<small>A face: done · &#34;Done&#34; · 6 s<\/small><\/summary>/);
  assert.match(html, /<h3>Focus timer<\/h3>.*Focus minutes/s);
  assert.match(html, /<h3>Some tool<\/h3>.*other-programs\/some-tool\/README\.md/s);
});

test('a value that names a face, an icon, a pack or a script is a list to pick from', () => {
  const html = drawSettingsPage(SETTINGS, { choices: CHOICES });
  const listFor = (path) => html.match(new RegExp(`data-path="${JSON.stringify(path).replaceAll('"', '&#34;').replace(/[[\]]/g, '\\$&')}"[^>]*>.*?</label>`, 's'))[0];
  assert.match(listFor(['facePack']), /<select>.*<option value="robot">Robot<\/option>/s);
  assert.match(listFor(['events', 'done', 'face']), /<option value="done" selected>Done<\/option>/);
  assert.match(listFor(['events', 'rain', 'topRow']), /<option value="sun">/);
  assert.match(listFor(['button', 'hold']), /<option value="nothing" selected>Nothing<\/option>.*<option value="new-video">New video<\/option>/s);
  assert.match(listFor(['events', 'done', 'label']), /<input type="text"/);
  assert.match(listFor(['button', 'holdAfterSeconds']), /<input type="number"/);
});

test('a value that is not among the names is still shown, so nothing is lost', () => {
  const html = drawSettingsPage({ facePack: 'pirate' }, { choices: CHOICES });
  assert.match(html, /<option value="pirate" selected>/);
});

test('problems are listed at the top, and not at all when there are none', () => {
  const html = drawSettingsPage(SETTINGS, { problems: [{ about: 'The script "weather"', text: 'could not start: <no key>' }] });
  assert.match(html, /<ul id="problems"><li>The script &#34;weather&#34; could not start: &lt;no key&gt;<\/li>/);
  assert.doesNotMatch(drawSettingsPage(SETTINGS), /id="problems"/);
});

test('a part with nothing in it is left out', () => {
  const html = drawSettingsPage({ facePack: 'default' });
  for (const title of ['Button', 'Events', 'Scripts', 'Other programs']) assert.doesNotMatch(html, new RegExp(`<h2>${title}</h2>`));
});
