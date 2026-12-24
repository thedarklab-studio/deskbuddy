#!/usr/bin/env node
// Used once in an update (see "To update" in AGENTS.md):
//   node bin/keep-my-settings.js <the person's settings.json> <the new settings.json>
// Writes settings.json here: all of the person's, plus the names only the new one has.
import { readFileSync } from 'node:fs';
import { isGroupOfSettings, saveSettingsFile } from '../src/load-settings.js';

function readSettings(file) {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch (error) {
    throw new Error(`${file} cannot be read (${error.message}). Nothing was changed.`);
  }
}

/** Mine, plus the names only the other has. Groups inside are joined too, as many levels deep as asked. */
function addWhatIsMissing(mine, other, levels) {
  const joinOne = ([name, value]) => [name, levels > 0 && isGroupOfSettings(value) && isGroupOfSettings(other[name]) ? addWhatIsMissing(value, other[name], levels - 1) : value];
  const missing = Object.entries(other).filter(([name]) => !Object.hasOwn(mine, name));
  return Object.fromEntries([...Object.entries(mine).map(joinOne), ...missing]);
}

/** Every name in joined that mine does not have, like scripts.tea-timer. Of a group I had nothing of, each name in it. */
function namesAdded(mine, joined) {
  return Object.entries(joined).flatMap(([group, value]) => {
    if (!isGroupOfSettings(value)) return Object.hasOwn(mine, group) ? [] : [group];
    const had = mine[group] ?? {};
    return Object.entries(value).flatMap(([name, inside]) => {
      if (!Object.hasOwn(had, name)) return [`${group}.${name}`];
      return isGroupOfSettings(inside) ? Object.keys(inside).filter((option) => !Object.hasOwn(had[name], option)).map((option) => `${group}.${name}.${option}`) : [];
    });
  });
}

function keepMySettings(myFile, newFile) {
  const [mine, fromTheNewVersion] = [readSettings(myFile), readSettings(newFile)];
  const joined = addWhatIsMissing(mine, fromTheNewVersion, 1);
  // A script gets its new values too. An event stays as the person has it: one more option could change how it looks.
  const settings = { ...joined, scripts: addWhatIsMissing(mine.scripts ?? {}, fromTheNewVersion.scripts ?? {}, 1) };
  return { settings, added: namesAdded(mine, settings) };
}

try {
  const [myFile, newFile] = process.argv.slice(2);
  if (!myFile || !newFile) throw new Error('Say which files: node bin/keep-my-settings.js <the person\'s settings.json> <the new settings.json>');
  const { settings, added } = keepMySettings(myFile, newFile);
  saveSettingsFile('.', settings);
  console.log(`settings.json has everything the person had.\nAdded: ${added.join(', ') || 'nothing'}`);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
