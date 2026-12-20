import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export const isGroupOfSettings = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

function readSettingsFile(folder, name) {
  const file = join(folder, name);
  if (!existsSync(file)) return {};
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch (error) {
    throw new Error(`Could not read ${name} (${error.message}). Check for a missing comma or bracket.`);
  }
}

export function layOver(base, extra) {
  const result = { ...base };
  for (const [name, value] of Object.entries(extra)) {
    result[name] = isGroupOfSettings(value) && isGroupOfSettings(base[name]) ? layOver(base[name], value) : value;
  }
  return result;
}

export const readSettingsFileOnly = (folder) => readSettingsFile(folder, 'settings.json');

export function saveSettingsFile(folder, settings) {
  const file = join(folder, 'settings.json');
  writeFileSync(`${file}.writing`, `${JSON.stringify(settings, null, 2)}\n`);
  renameSync(`${file}.writing`, file);
}

export const withSecretsLaidOver = (folder, settings) => layOver(settings, readSettingsFile(folder, 'secrets.json'));

export const loadSettings = (folder) => withSecretsLaidOver(folder, readSettingsFile(folder, 'settings.json'));
