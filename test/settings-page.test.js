import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { changeOneSetting, drawSettingsPage, listSettingsForPage, nameInPlainWords } from '../src/settings-page.js';
import { readSettingsFileOnly, saveSettingsFile } from '../src/load-settings.js';
import { startLocalServer } from '../src/local-server.js';

const SETTINGS = { facePack: 'default', minutesBeforeSleep: 10, screenUpsideDown: false, scripts: { 'new-video': { on: true, minutes: 15 } } };

test('a setting name is shown in plain words', () => {
  assert.equal(nameInPlainWords('minutesBeforeSleep'), 'Minutes before sleep');
  assert.equal(nameInPlainWords('new-video'), 'New video');
  assert.equal(nameInPlainWords('on'), 'On');
});

test('every value in the settings gets one box of the right kind, groups included', () => {
  const boxes = listSettingsForPage(SETTINGS);
  assert.deepEqual(boxes.map((box) => [box.path.join('.'), box.kind, box.value]), [
    ['facePack', 'text', 'default'],
    ['minutesBeforeSleep', 'number', 10],
    ['screenUpsideDown', 'yes-no', false],
    ['scripts.new-video.on', 'yes-no', true],
    ['scripts.new-video.minutes', 'number', 15],
  ]);
  assert.equal(boxes[1].label, 'Minutes before sleep');
  assert.equal(boxes[1].group, '');
  assert.equal(boxes[4].group, 'Scripts: New video');
});

test('a setting a coding agent adds later shows up with no change to the page', () => {
  const boxes = listSettingsForPage({ ...SETTINGS, pomodoroWorkMinutes: 25 });
  assert.equal(boxes.find((box) => box.label === 'Pomodoro work minutes').value, 25);
  assert.match(drawSettingsPage({ ...SETTINGS, pomodoroWorkMinutes: 25 }), /Pomodoro work minutes/);
});

test('changing one setting gives new settings and leaves the old ones alone', () => {
  const changed = changeOneSetting(SETTINGS, ['scripts', 'new-video', 'minutes'], 30);
  assert.equal(changed.scripts['new-video'].minutes, 30);
  assert.equal(changed.scripts['new-video'].on, true);
  assert.equal(SETTINGS.scripts['new-video'].minutes, 15);
  assert.equal(changeOneSetting(SETTINGS, ['screenUpsideDown'], true).screenUpsideDown, true);
});

test('a change of the wrong kind, or to a setting that does not exist, is refused in plain words', () => {
  assert.throws(() => changeOneSetting(SETTINGS, ['minutesBeforeSleep'], 'ten'), /number/);
  assert.throws(() => changeOneSetting(SETTINGS, ['minutesBeforeSleep'], Infinity), /number/);
  assert.throws(() => changeOneSetting(SETTINGS, ['screenUpsideDown'], 'yes'), /yes or no/);
  assert.throws(() => changeOneSetting(SETTINGS, ['facePack'], 'x'.repeat(500)), /too long/);
  assert.throws(() => changeOneSetting(SETTINGS, ['notThere'], 1), /no setting/);
  assert.throws(() => changeOneSetting(SETTINGS, ['scripts'], 1), /no setting/);
  assert.throws(() => changeOneSetting(SETTINGS, ['__proto__', 'polluted'], 1), /no setting/);
  assert.throws(() => changeOneSetting(SETTINGS, 'facePack', 'robot'), /no setting/);
});

test('text from the settings file cannot break out of the page', () => {
  const html = drawSettingsPage({ facePack: '"><script>alert(1)</script>' });
  assert.doesNotMatch(html, /<script>alert/);
  assert.match(html, /&lt;script&gt;/);
});

test('saving writes settings.json only, readable again, and never the secrets', () => {
  const folder = mkdtempSync(join(tmpdir(), 'tictac-buddy-save-'));
  try {
    writeFileSync(join(folder, 'settings.json'), JSON.stringify({ minutesBeforeSleep: 10 }));
    writeFileSync(join(folder, 'secrets.json'), JSON.stringify({ apiKey: 'secret' }));
    assert.deepEqual(readSettingsFileOnly(folder), { minutesBeforeSleep: 10 });
    saveSettingsFile(folder, { minutesBeforeSleep: 5 });
    assert.deepEqual(readSettingsFileOnly(folder), { minutesBeforeSleep: 5 });
    assert.equal(readFileSync(join(folder, 'settings.json'), 'utf8'), '{\n  "minutesBeforeSleep": 5\n}\n');
    assert.deepEqual(JSON.parse(readFileSync(join(folder, 'secrets.json'), 'utf8')), { apiKey: 'secret' });
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

test('POST /settings passes the change on, explains a refused one, and only listens to its own page', async () => {
  const seen = [];
  const changeSetting = (changes) => changes.forEach(({ path, value }) => { if (value === 'bad') throw new Error('That must be a number.'); seen.push([path.join('.'), value]); });
  const server = await startLocalServer({ buddy: {}, port: 0, preview: null, changeSetting });
  const url = `http://127.0.0.1:${server.port}/settings`;
  const post = (body, headers = {}) => fetch(url, { method: 'POST', body: JSON.stringify(body), headers });
  assert.equal((await post({ path: ['minutesBeforeSleep'], value: 5 })).status, 200);
  const refused = await post({ path: ['minutesBeforeSleep'], value: 'bad' });
  assert.equal(refused.status, 400);
  assert.match((await refused.json()).message, /number/);
  assert.equal((await fetch(url, { method: 'POST', body: 'not json' })).status, 400);
  assert.equal((await post({ path: ['minutesBeforeSleep'], value: 1 }, { origin: 'https://some-other-site.example' })).status, 403);
  assert.equal((await post({ path: ['minutesBeforeSleep'], value: 2 }, { origin: `http://127.0.0.1:${server.port}` })).status, 200);
  assert.equal((await post({ changes: [{ path: ['a'], value: 1 }, { path: ['b'], value: 2 }] })).status, 200);
  assert.deepEqual(seen, [['minutesBeforeSleep', 5], ['minutesBeforeSleep', 2], ['a', 1], ['b', 2]]);
  await server.close();
  const without = await startLocalServer({ buddy: {}, port: 0, preview: null });
  assert.equal((await fetch(`http://127.0.0.1:${without.port}/settings`, { method: 'POST', body: '{}' })).status, 404);
  await without.close();
});
