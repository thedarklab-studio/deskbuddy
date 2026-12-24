import test from 'node:test';
import assert from 'node:assert/strict';
import { inTheWordsOfTheScripts, readTheWords } from '../src/script-words.js';

const NO_WORDS = { title: '', about: '', labels: {} };
const TEA_COMMENT = '// Tea\n// Makes tea.\n// minutes: Minutes to wait\n';
const TEA = { title: 'Tea', about: 'Makes tea.', labels: { minutes: { label: 'Minutes to wait', hint: '' } } };
const MIT = 'MIT License\n\nCopyright (c) 2026 Someone\n\nPermission is hereby granted, free of charge, to any person.\nThe software is provided "as is".';

const NOT_FOR_A_PERSON = [
  '/* Copyright (c) 2026 Someone */',
  '// Copyright 2026 Someone. All rights reserved.',
  `/*\n${MIT}\n*/`,
  MIT.split('\n').map((line) => `// ${line}`).join('\n'),
  '// SPDX-License-Identifier: MIT',
  '// MIT License',
  '// Licensed under the MIT license.',
  '/* eslint-disable no-console */',
  '/* eslint no-console: 0 */',
  '// prettier-ignore',
  '// @ts-check',
  '/*\nLicensed under the Apache License, Version 2.0 (the "License");\nyou may not use this file except in compliance with the License.\n*/',
];

test('a comment for a tool or about a licence is not the words of the script', () => {
  for (const comment of NOT_FOR_A_PERSON) assert.deepEqual(readTheWords(`${comment}\nexport function start() {}`), NO_WORDS, comment);
});

test('the words below a comment for a tool or about a licence are found', () => {
  for (const comment of NOT_FOR_A_PERSON) assert.deepEqual(readTheWords(`${comment}\n\n${TEA_COMMENT}`), TEA, comment);
  assert.deepEqual(readTheWords(`// SPDX-License-Identifier: MIT\n${TEA_COMMENT}`), TEA);
  assert.deepEqual(readTheWords(`/* eslint-disable */\n/* Copyright 2026 Someone */\n${TEA_COMMENT}`), TEA);
  assert.deepEqual(readTheWords(`/* eslint-disable */\nconst a = 1;\n${TEA_COMMENT}`), NO_WORDS, 'code comes first');
});

test('a very long or very odd comment does not stop the page', () => {
  assert.deepEqual(readTheWords(`${'/**/'.repeat(5000)}\n${TEA_COMMENT}`), TEA);
  for (const odd of ['(', 'e.g.', 'a. ', 'word ']) assert.ok(readTheWords(`// minutes: ${odd.repeat(100_000)}`));
});

test('a title that only looks a little like one of those is kept', () => {
  for (const title of ['Driving license countdown', 'Copyright reminder', 'Prettier desk']) assert.equal(readTheWords(`// ${title}`).title, title);
});

test('a full stop inside brackets, or in e.g., does not end the label', () => {
  const labelFrom = (words) => readTheWords(`// minutes: ${words}`).labels.minutes;
  assert.deepEqual(labelFrom('Minutes to wait (e.g. 3)'), { label: 'Minutes to wait (e.g. 3)', hint: '' });
  assert.deepEqual(labelFrom('Minutes to wait (max. 9). Black tea takes 3.'), { label: 'Minutes to wait (max. 9)', hint: 'Black tea takes 3.' });
  assert.deepEqual(labelFrom('Minutes, e.g. 3. Black tea.'), { label: 'Minutes, e.g. 3', hint: 'Black tea.' });
  assert.deepEqual(labelFrom('Minutes (or so. Black tea.'), { label: 'Minutes (or so', hint: 'Black tea.' });
});

test('a setting line with no words, or no space after the colon, never lands in what the script does', () => {
  assert.deepEqual(readTheWords('// Tea\n// Makes tea.\n// minutes:'), { ...TEA, labels: {} });
  assert.deepEqual(readTheWords('// Tea\n// Makes tea.\n//minutes:Minutes to wait'), TEA);
  assert.equal(readTheWords('// Tea\n// https://example.com has more').about, 'https://example.com has more');
});

test('a refusal that is not a sentence of the script still names the script', () => {
  const refusal = 'Not saved: the script "tea" cannot start with that. It says: it did not finish starting within 10 seconds.';
  assert.equal(inTheWordsOfTheScripts(refusal, { tea: TEA }), refusal.replace('"tea"', '"Tea"'));
  assert.equal(inTheWordsOfTheScripts('Not saved: the script "tea" cannot start with that. It says: settings.json needs "minutes" for tea: a number.', { tea: TEA }), 'Not saved. "Minutes to wait": a number.');
});
