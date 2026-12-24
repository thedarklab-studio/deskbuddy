import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { drawSettingsPage } from '../src/settings-page.js';
import { readTheWordsOfTheScripts } from '../src/script-words.js';

const ROOT = join(fileURLToPath(import.meta.url), '..', '..');
const SHIPPED = JSON.parse(readFileSync(join(ROOT, 'settings.json'), 'utf8'));
const WORDS = readTheWordsOfTheScripts(join(ROOT, 'scripts'), SHIPPED.scripts);
const cards = (html) => html.split('<h2>Scripts</h2>')[1].split('<h2>')[0].split('<div class="card">').slice(1);
const cardCalled = (html, title) => cards(html).find((card) => card.startsWith(`<h3>${title}</h3>`));
const labelsIn = (card) => [...card.matchAll(/<label[^>]*><span>(.*?)(?:<small>(.*?)<\/small>)?<\/span>/g)].map(([, label, hint]) => (hint ? [label, hint] : [label]));

test('the cards of the scripts that ship say what they do in the words of a person', () => {
  const html = drawSettingsPage(SHIPPED, { scriptWords: WORDS });
  const video = cardCalled(html, 'New YouTube video');
  assert.match(video, /<p class="about">Shows a face when a channel you like posts a new video\.<\/p>/);
  assert.deepEqual(labelsIn(video), [['YouTube channel', 'Paste the link to the channel.'], ['Look for a new video every', 'Minutes, from 5 to 1440.'], ['On']]);
  const timer = cardCalled(html, 'Focus timer');
  assert.match(timer, /<p class="about">[^<]+<\/p>/);
  assert.deepEqual(labelsIn(timer), [['Minutes to focus'], ['Minutes of break', '0 for no break.'], ['On']]);
});

test('a card has its words when its script is switched off', () => {
  const off = { ...SHIPPED, scripts: { 'new-video': { ...SHIPPED.scripts['new-video'], on: false } } };
  assert.ok(cardCalled(drawSettingsPage(off, { scriptWords: WORDS }), 'New YouTube video'));
});

test('a script with no comment, or only part of one, keeps the names it had', () => {
  const settings = { scripts: { 'tea-timer': { on: true, minutesToWait: 3, cups: { mostCups: 2 } } } };
  const labelsWith = (scriptWords) => labelsIn(cardCalled(drawSettingsPage(settings, { scriptWords }), 'Tea timer'));
  const asBefore = [['Minutes to wait'], ['Most cups'], ['On']];
  assert.deepEqual(labelsWith(undefined), asBefore);
  assert.deepEqual(labelsWith({ 'tea-timer': { title: '', about: '', labels: {} } }), asBefore);
  assert.deepEqual(labelsWith({ 'tea-timer': { title: '', about: '', labels: { minutesToWait: { label: 'Wait', hint: '' } } } }), [['Wait'], ['Most cups'], ['On']]);
});

test('the button offers a script, and warns about it, by its title, and still saves its name', () => {
  const settings = { ...SHIPPED, button: { shortPress: 'focus-timer', doublePress: 'new-video', hold: 'nothing' } };
  const scriptWords = { ...WORDS, 'focus-timer': { ...WORDS['focus-timer'], title: 'Work timer' } };
  const html = drawSettingsPage(settings, { scriptWords, choices: { whatEachScriptDoesWithTheButton: { 'focus-timer': 'uses the button', 'new-video': 'does not use the button' } } });
  assert.match(html, /<option value="focus-timer" selected>Work timer<\/option>/);
  assert.match(html, /<option value="new-video" selected>New YouTube video<\/option>/);
  assert.match(html, /&#34;New YouTube video&#34; does not listen for the button/);
  assert.doesNotMatch(html, />Focus timer</);
});

test('a problem about a script names it by its title', () => {
  const problems = [{ about: 'The script "new-video"', text: 'had an error: no.' }, { about: 'The button', text: 'is set to start "new-video" on a hold, but no.' }];
  const list = drawSettingsPage(SHIPPED, { scriptWords: WORDS, problems }).match(/<ul id="problems">.*?<\/ul>/)[0];
  assert.equal(list.match(/New YouTube video/g).length, 2);
  assert.doesNotMatch(list, /new-video/);
});

test('words from a script cannot break out of the page', () => {
  const evil = '"><img src=x onerror=alert(1)>';
  const html = drawSettingsPage({ button: { hold: 'tea' }, scripts: { tea: { on: true, cups: 1 } } }, {
    scriptWords: { tea: { title: evil, about: evil, labels: { cups: { label: evil, hint: evil } } } },
    choices: { whatEachScriptDoesWithTheButton: { tea: 'does not use the button' } },
    problems: [{ about: 'The script "tea"', text: 'no' }],
  });
  assert.doesNotMatch(html, /<img/);
  assert.equal(html.match(/&lt;img/g).length, 7);
});
