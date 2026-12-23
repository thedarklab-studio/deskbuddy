import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { layOver, loadSettings } from '../src/load-settings.js';

/** Load settings from a folder holding these files, then remove the folder. */
function loadSettingsFrom(files) {
  const folder = mkdtempSync(join(tmpdir(), 'tictac-buddy-settings-'));
  try {
    for (const [name, content] of Object.entries(files)) writeFileSync(join(folder, name), typeof content === 'string' ? content : JSON.stringify(content));
    return loadSettings(folder);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

test('settings.json alone is the settings', () => {
  assert.deepEqual(loadSettingsFrom({ 'settings.json': { facePack: 'robot' } }), { facePack: 'robot' });
});

test('with no settings files there are no settings', () => {
  assert.deepEqual(loadSettingsFrom({}), {});
});

test('secrets.json is laid over settings.json, group by group', () => {
  const settings = loadSettingsFrom({
    'settings.json': { facePack: 'robot', scripts: { weather: { on: true, city: 'Stockholm' } } },
    'secrets.json': { scripts: { weather: { apiKey: 'secret' } } },
  });
  assert.deepEqual(settings, { facePack: 'robot', scripts: { weather: { on: true, city: 'Stockholm', apiKey: 'secret' } } });
});

test('a broken secrets.json says which file to fix', () => {
  assert.throws(() => loadSettingsFrom({ 'settings.json': {}, 'secrets.json': '{ "scripts": ' }), /secrets\.json/);
});

test('laying over never changes the settings it started from', () => {
  const base = { scripts: { weather: { on: true } } };
  assert.deepEqual(layOver(base, { scripts: { weather: { apiKey: 'secret' } } }), { scripts: { weather: { on: true, apiKey: 'secret' } } });
  assert.deepEqual(base, { scripts: { weather: { on: true } } });
});
