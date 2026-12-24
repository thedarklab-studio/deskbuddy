import { readFileSync } from 'node:fs';
import { isGroupOfSettings } from './load-settings.js';
import { findScriptFile } from './run-scripts.js';

const LONGEST_TITLE = 40;
const LINE_ABOUT_A_SETTING = /^([\w$-]+):(?!\/\/)\s*(.*)$/;
const LABEL = /^(?:\([^()]*\)|\b(?:e\.g|i\.e)\.|.)*?(?=\.(?:\s|$)|$)/i; // up to the first full stop, but not one in brackets or in "e.g."
const LINE_FOR_A_TOOL = /^(?:@|(?:eslint|prettier|biome|oxlint|jshint|stylelint)-|eslint\s.*:)/i;
const LINE_ABOUT_A_LICENCE = /^(?:SPDX-|(?:copyright|©|\(c\)).*(?:\d{4}|\(c\)|©)|all rights reserved|licen[sc]ed under|(?:the )?(?:MIT|ISC|BSD|GNU|Apache|Mozilla)\b.*\blicen[sc]e)/i;
const TEXT_OF_A_LICENCE = /permission is hereby granted|permission to use, copy|redistribution and use|you may not use this file|this program is free software/i;
const hasALetterOrDigit = (line) => /[\p{L}\p{N}]/u.test(line);
const looksLikeATitle = (line = '') => line.length > 0 && line.length <= LONGEST_TITLE && !line.endsWith('.');

/** The comment a file starts with: its lines, without the marks that make it a comment, and the file after it. */
function readTheTopComment(text) {
  const file = text.trimStart();
  if (file.startsWith('/*')) {
    const end = file.indexOf('*/', 2);
    return end < 0 ? { lines: [], rest: '' } : { lines: file.slice(2, end).split('\n').map((line) => line.replace(/^\s*\*+/, '').trim()), rest: file.slice(end + 2) };
  }
  const lines = file.split('\n');
  const firstOtherLine = lines.findIndex((line) => !line.trim().startsWith('//'));
  const end = firstOtherLine < 0 ? lines.length : firstOtherLine;
  return { lines: lines.slice(0, end).map((line) => line.trim().replace(/^\/+/, '').trim()), rest: lines.slice(end).join('\n') };
}

/** The lines written for a person: of the first comment that has any, before the code starts. */
function linesForAPerson(text) {
  const isForAPerson = (line) => hasALetterOrDigit(line) && !LINE_FOR_A_TOOL.test(line) && !LINE_ABOUT_A_LICENCE.test(line);
  let { lines, rest } = readTheTopComment(text);
  while (lines.length > 0) {
    const forAPerson = TEXT_OF_A_LICENCE.test(lines.join(' ')) ? [] : lines.filter(isForAPerson);
    if (forAPerson.length > 0) return forAPerson;
    ({ lines, rest } = readTheTopComment(rest));
  }
  return [];
}

function splitLabelAndHint(words) {
  const [label] = words.match(LABEL);
  return { label, hint: words.slice(label.length + 1).trim() };
}

/**
 * The words a script has for a person, from the comment at the top of its
 * file: a title, what it does, then "<settingName>: <label>. <hint>" for each
 * setting. What the comment leaves out is empty here.
 */
export function readTheWords(scriptText, settingNames = []) {
  const lines = linesForAPerson(scriptText);
  const aboutASetting = (line) => {
    const [, name, words] = line.match(LINE_ABOUT_A_SETTING) ?? [];
    return name && (/^[a-z]/.test(name) || settingNames.includes(name)) ? [name, splitLabelAndHint(words)] : null;
  };
  const firstSetting = lines.findIndex(aboutASetting);
  const aboutTheScript = firstSetting < 0 ? lines : lines.slice(0, firstSetting);
  const title = looksLikeATitle(aboutTheScript[0]) ? aboutTheScript[0] : '';
  return {
    title,
    about: aboutTheScript.slice(title ? 1 : 0).join(' '),
    labels: Object.fromEntries(lines.map(aboutASetting).filter((setting) => setting?.[1].label)),
  };
}

function readTheFileOf(folder, name) {
  try {
    return readFileSync(findScriptFile(folder, name), 'utf8');
  } catch {
    return ''; // no file, or not one that can be read: the script runner tells the person
  }
}

/** The words of every script in settings.json, by name. The files are read as text, never run. */
export function readTheWordsOfTheScripts(folder, scripts) {
  if (!isGroupOfSettings(scripts)) return {};
  return Object.fromEntries(Object.entries(scripts).map(([name, settings]) => [name, readTheWords(readTheFileOf(folder, name), Object.keys(settings ?? {}))]));
}

/** Something tictac buddy says about a script, with the words on its card instead of the names in settings.json. */
export function inTheWordsOfTheScripts(text, scriptWords) {
  const wordsOf = (name) => (Object.hasOwn(scriptWords, name) ? scriptWords[name] : { title: '', labels: {} });
  return text
    .replace(/settings\.json needs "([^"]+)" for ([\w-]+): /g, (all, setting, name) => (Object.hasOwn(wordsOf(name).labels, setting) ? `"${wordsOf(name).labels[setting].label}": ` : all))
    .replace(/^Not saved: the script "([^"]+)" cannot start with that\. It says: (?=["\p{Lu}])/u, (all, name) => (wordsOf(name).title ? 'Not saved. ' : all))
    .replace(/\b(script|start|started) "([^"]+)"/gi, (all, before, name) => (wordsOf(name).title ? `${before} "${wordsOf(name).title}"` : all));
}
