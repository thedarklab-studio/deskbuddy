import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { inTheWordsOfTheScripts, readTheWords, readTheWordsOfTheScripts } from '../src/script-words.js';

const NO_WORDS = { title: '', about: '', labels: {} };
const TEA = {
  title: 'Tea timer',
  about: 'Tells you when your tea is ready.',
  labels: { minutes: { label: 'Minutes to wait', hint: 'Black tea takes 3.' }, sound: { label: 'Make a sound', hint: '' } },
};
const TEA_COMMENT = `// Tea timer
// Tells you when your tea is ready.
// minutes: Minutes to wait. Black tea takes 3.
// sound: Make a sound
`;

test('the comment at the top gives the title, what the script does, and a label for each setting', () => {
  assert.deepEqual(readTheWords(`${TEA_COMMENT}\nexport function start() {}`), TEA);
  assert.deepEqual(readTheWords(`\uFEFF\n${TEA_COMMENT.replaceAll('\n', '\r\n')}const a = 1; // minutes: Not this`), TEA);
});

test('a comment written as a block, or with empty lines in it, says the same', () => {
  const lines = TEA_COMMENT.trim().split('\n').map((line) => line.slice(3));
  assert.deepEqual(readTheWords(`/**\n${lines.map((line) => ` * ${line}`).join('\n')}\n */\nexport function start() {}`), TEA);
  assert.deepEqual(readTheWords(`/*\n${lines.join('\n')}\n*/`), TEA);
  assert.deepEqual(readTheWords(TEA_COMMENT.replace('// minutes', '//\n// ----------\n// minutes')), TEA);
});

test('no comment at the very top gives no words', () => {
  for (const text of ['', 'export function start() {}', `const a = 1;\n${TEA_COMMENT}`, '/* never closed', '//', '// ======', '// @ts-check']) {
    assert.deepEqual(readTheWords(text), NO_WORDS, text);
  }
});

test('a comment with only some of the lines gives only those', () => {
  assert.deepEqual(readTheWords('// Tea timer'), { ...NO_WORDS, title: 'Tea timer' });
  assert.deepEqual(readTheWords('// minutes: Minutes to wait'), { ...NO_WORDS, labels: { minutes: { label: 'Minutes to wait', hint: '' } } });
  assert.deepEqual(readTheWords('// Tells you when your tea is ready.'), { ...NO_WORDS, about: 'Tells you when your tea is ready.' });
  assert.deepEqual(readTheWords('// Tea timer\n// Tells you when your tea\n// is ready.').about, 'Tells you when your tea is ready.');
});

test('a setting whose name starts with a capital is known when it is in the settings', () => {
  assert.deepEqual(readTheWords('// Tea\n// URL: Address', ['URL']).labels, { URL: { label: 'Address', hint: '' } });
});

test('the words are read from the text of the file: the script is never run, and one that cannot be read has no words', () => {
  const folder = mkdtempSync(join(tmpdir(), 'tictac-buddy-words-'));
  writeFileSync(join(folder, 'tea.js'), `${TEA_COMMENT}throw new Error('never run'); this is not code`);
  mkdirSync(join(folder, 'in-a-folder'));
  writeFileSync(join(folder, 'in-a-folder', 'in-a-folder.js'), '// In a folder');
  mkdirSync(join(folder, 'broken.js'));
  const words = readTheWordsOfTheScripts(folder, { tea: { on: false }, 'in-a-folder': {}, broken: {}, missing: true });
  assert.deepEqual(words, { tea: TEA, 'in-a-folder': { ...NO_WORDS, title: 'In a folder' }, broken: NO_WORDS, missing: NO_WORDS });
  for (const scripts of [undefined, null, 'tea', ['tea']]) assert.deepEqual(readTheWordsOfTheScripts(folder, scripts), {});
  writeFileSync(join(folder, 'tea.js'), '// Coffee timer');
  assert.equal(readTheWordsOfTheScripts(folder, { tea: {} }).tea.title, 'Coffee timer', 'an edit is seen at the next look');
});

test('what the page says about a script uses the words on its card', () => {
  const words = { tea: TEA, plain: NO_WORDS };
  const says = (text) => inTheWordsOfTheScripts(text, words);
  assert.equal(says('The script "tea"'), 'The script "Tea timer"');
  assert.equal(says('A short press started "tea".'), 'A short press started "Tea timer".');
  assert.equal(says('is set to start "tea" on a hold, but the problem about the script "tea" says why.'), 'is set to start "Tea timer" on a hold, but the problem about the script "Tea timer" says why.');
  assert.equal(says('had an error: settings.json needs "minutes" for tea: a number above 0.'), 'had an error: "Minutes to wait": a number above 0.');
  assert.equal(says('Not saved: the script "tea" cannot start with that. It says: Pick another tea.'), 'Not saved. Pick another tea.');
  for (const same of ['The script "plain"', 'The event "tea" has no face.', 'The script "toString"', 'Not saved: the script "plain" cannot start with that. It says: No.', 'settings.json needs "cups" for tea: a number.']) assert.equal(says(same), same);
});
