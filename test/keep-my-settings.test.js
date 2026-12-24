import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const KEEP_MY_SETTINGS = fileURLToPath(new URL('../bin/keep-my-settings.js', import.meta.url));

/** Runs it as an agent does, in a folder where settings.json is the new version's. */
function keepMySettings(context, mine, fromTheNewVersion) {
  const folder = mkdtempSync(join(tmpdir(), 'tictac-buddy-keep-'));
  context.after(() => rmSync(folder, { recursive: true, force: true }));
  writeFileSync(join(folder, 'mine.json'), mine);
  writeFileSync(join(folder, 'settings.json'), fromTheNewVersion);
  const ran = spawnSync(process.execPath, [KEEP_MY_SETTINGS, 'mine.json', 'settings.json'], { cwd: folder, encoding: 'utf8' });
  return { ...ran, written: readFileSync(join(folder, 'settings.json'), 'utf8') };
}

const MINE = {
  facePack: 'default',
  button: { shortPress: 'tea-timer', hold: 'nothing' },
  events: { done: { topRow: 'cloud' }, 'tea-is-ready': { face: 'tea', label: 'Tea' } },
  scripts: { 'focus-timer': { on: false, focusMinutes: 45 }, 'tea-timer': { on: true, minutes: 4 } },
};
const NEW = {
  facePack: 'robot',
  button: { shortPress: 'focus-timer', hold: 'nothing', holdAfterSeconds: 1 },
  events: { done: { face: 'done', seconds: 6 }, hello: { face: 'done' } },
  scripts: { 'focus-timer': { on: true, focusMinutes: 30, longBreakMinutes: 15 }, hello: { on: true } },
  otherPrograms: { 'some-tool': { on: true } },
};

test('after an update the person\'s settings win, and what is new in the version is added', (context) => {
  const { status, written } = keepMySettings(context, JSON.stringify(MINE), JSON.stringify(NEW));
  assert.equal(status, 0);
  assert.deepEqual(JSON.parse(written), {
    facePack: 'default',
    button: { shortPress: 'tea-timer', hold: 'nothing', holdAfterSeconds: 1 },
    events: { done: { topRow: 'cloud' }, 'tea-is-ready': { face: 'tea', label: 'Tea' }, hello: { face: 'done' } },
    scripts: { 'focus-timer': { on: false, focusMinutes: 45, longBreakMinutes: 15 }, 'tea-timer': { on: true, minutes: 4 }, hello: { on: true } },
    otherPrograms: { 'some-tool': { on: true } },
  });
});

test('it says which names were added, because one of them can be something the person took out', (context) => {
  const { stdout } = keepMySettings(context, JSON.stringify(MINE), JSON.stringify(NEW));
  assert.match(stdout, /^Added: button\.holdAfterSeconds, events\.hello, scripts\.focus-timer\.longBreakMinutes, scripts\.hello, otherPrograms\.some-tool$/m);
  assert.match(keepMySettings(context, '{}', JSON.stringify(NEW)).stdout, /^Added: .*facePack.*scripts\.focus-timer, scripts\.hello/m);
  assert.match(keepMySettings(context, JSON.stringify(NEW), JSON.stringify(NEW)).stdout, /^Added: nothing$/m);
});

test('a settings file that cannot be read changes nothing and says which file it is', (context) => {
  const { status, stderr, written } = keepMySettings(context, '<<<<<<< HEAD', JSON.stringify(NEW));
  assert.equal(status, 1);
  assert.match(stderr, /mine\.json cannot be read/);
  assert.deepEqual(JSON.parse(written), NEW);
});
