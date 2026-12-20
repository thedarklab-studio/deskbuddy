import test from 'node:test';
import assert from 'node:assert/strict';
import { drawSettingsPage } from '../src/settings-page.js';

const SETTINGS = { events: { clock: { bigText: true }, done: { face: 'done' } } };
const eventOnPage = (html, name) => html.match(new RegExp(`<details data-name="${name}">.*?</details>`, 's'))[0];

test('the box for showing the text is marked to hide while the event is big text, which always shows its text', () => {
  const html = drawSettingsPage(SETTINGS, { choices: { faces: ['idle', 'done'], icons: [] } });
  for (const name of ['clock', 'done']) {
    assert.match(eventOnPage(html, name), /<div data-not-with-big-text><label class="setting" data-path="\[&#34;events&#34;,&#34;[a-z]+&#34;,&#34;showText&#34;\]"/);
  }
  assert.match(html, /\[data-not-with-big-text\]'\)\) part\.hidden = placeIsOn\('bigText'\)/);
});
