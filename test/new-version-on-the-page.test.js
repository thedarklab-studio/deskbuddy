import test from 'node:test';
import assert from 'node:assert/strict';
import { runInNewContext } from 'node:vm';
import { createBrowserPreview } from '../src/browser-preview.js';
import { copyTheMessage, drawNewVersionNotice } from '../src/new-version-on-the-page.js';
import { SCRIPT_FOR_THE_PAGE } from '../src/settings-page-in-the-browser.js';

const MESSAGE = 'Update it for me.';

function pageWith(whatToTellYourAgent) {
  const preview = createBrowserPreview({ getSettingsPage: () => '<section id="settings"></section>', getWhatToTellYourAgent: () => whatToTellYourAgent });
  let html = '';
  preview.answerRequest({ url: '/' }, { writeHead() {}, end(text) { html = text; } });
  return html;
}

test('with a newer version the page says so at the top, with the message and a button to copy it', () => {
  const html = pageWith(MESSAGE);
  assert.match(html, /There is a new version\./);
  assert.match(html, /Tell your agent:/);
  assert.ok(html.includes(MESSAGE));
  assert.match(html, /<button[^>]*>Copy<\/button>/);
  assert.ok(html.indexOf('There is a new version.') < html.indexOf('<main>'), 'above everything else');
});

test('with no newer version the page has no line and no button for it', () => {
  assert.equal(drawNewVersionNotice(''), '');
  assert.doesNotMatch(pageWith(''), /new version|Tell your agent|>Copy</);
});

test('the message is shown as text, whatever is in package.json', () => {
  const html = drawNewVersionNotice('<img src=x onerror=alert(1)>');
  assert.ok(!html.includes('<img'));
  assert.ok(html.includes('&lt;img'));
});

test('the button copies the message and says so', async () => {
  const copied = [];
  const button = { textContent: 'Copy' };
  await copyTheMessage({ textContent: MESSAGE }, button, { writeText: async (text) => { copied.push(text); } }, () => assert.fail('nothing to select'));
  assert.deepEqual(copied, [MESSAGE]);
  assert.equal(button.textContent, 'Copied');
});

test('when the browser does not let the page copy, the message is selected so the person can', async () => {
  const refuses = { writeText: async () => { throw new Error('not allowed'); } };
  for (const clipboard of [refuses, undefined]) {
    const message = { textContent: MESSAGE };
    const selected = [];
    const button = { textContent: 'Copy' };
    await copyTheMessage(message, button, clipboard, (element) => selected.push(element));
    assert.deepEqual(selected, [message]);
    assert.equal(button.textContent, 'Selected, now copy it');
  }
});

/** The page as a browser has it, with only what its refresh needs. refresh() is the one that comes every few seconds. */
function openPage(whatToTellYourAgent) {
  const placeIn = (html) => html.match(/<div id="new-version-place">(.*?)<\/div>/s)?.[1];
  let served = pageWith(whatToTellYourAgent);
  const place = { innerHTML: placeIn(served) };
  const settings = { innerHTML: '', querySelectorAll: () => [], contains: () => false };
  const elements = { settings, 'new-version-place': place };
  let refresh = null;
  runInNewContext(SCRIPT_FOR_THE_PAGE, {
    document: { getElementById: (id) => elements[id], activeElement: null },
    fetch: async () => ({ text: async () => served }),
    DOMParser: class { parseFromString(html) { return { getElementById: (id) => (id === 'settings' ? settings : { innerHTML: placeIn(html) }) }; } },
    setInterval: (doThis) => { refresh = doThis; },
  });
  return {
    place,
    async refreshWith(message) {
      served = pageWith(message);
      refresh();
      await new Promise((resolve) => { setTimeout(resolve, 20); });
    },
  };
}

test('a page left open drops the notice after the update, and shows one that comes later', async () => {
  const { place, refreshWith } = openPage(MESSAGE);
  assert.match(place.innerHTML, /There is a new version\./);
  await refreshWith('');
  assert.equal(place.innerHTML, '');
  await refreshWith(MESSAGE);
  assert.match(place.innerHTML, /There is a new version\./);
});

test('while the notice stays the same, the button keeps saying Copied', async () => {
  const { place, refreshWith } = openPage(MESSAGE);
  place.innerHTML = place.innerHTML.replace('>Copy<', '>Copied<');
  await refreshWith(MESSAGE);
  assert.match(place.innerHTML, />Copied</);
});
