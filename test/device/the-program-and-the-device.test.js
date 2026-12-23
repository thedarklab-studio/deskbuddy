import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createBrowserPreview } from '../../src/browser-preview.js';
import { createCappedLog } from '../../src/device/core/capped-log.js';
import { startLocalServer } from '../../src/local-server.js';
import { createProblemList } from '../../src/problems.js';
import { writeProblemsInTheLog } from '../../src/problems-in-the-log.js';
import { createScriptRunner } from '../../src/run-scripts.js';
import { createStore } from '../../src/store.js';
import { createFakeClock } from './fake-clock.js';

const VALUE_FROM_SECRETS_JSON = 'example-only-7f3a9c2e5b1d';
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const until = async (isSo, limitMs = 5000) => { for (let waited = 0; waited < limitMs && !isSo(); waited += 20) await sleep(20); };

function aLogInMemory() {
  const file = { text: '' };
  const log = createCappedLog({ clock: createFakeClock(), file: { bytesInTheFileNow: () => file.text.length, append(text) { file.text += text; }, startANewFile() { file.text = ''; } } });
  return { file, log };
}

test('a problem goes in the log as what it is about, the script and a fixed kind of problem, never its words', () => {
  const { file, log } = aLogInMemory();
  const problems = createProblemList(() => {}, writeProblemsInTheLog(log));
  problems.add('The script "tea-timer"', 'had an error: TypeError: cannot read the kettle');
  problems.add('The script "tea-timer"', 'had an error: TypeError: cannot read the kettle');
  problems.add('The button', 'is set to start "tea-timer" on a hold, but that script is not running.');
  problems.add('What you edited', 'cannot be used, so tictac buddy keeps what it had. Bad JSON');
  problems.add('The script "my script"', 'stopped answering, so it was stopped.');
  const lines = file.text.trim().split('\n').map((line) => line.slice(26));
  assert.deepEqual(lines, [
    'problem  about=script script=tea-timer kind=had-an-error',
    'problem  about=button kind=not-running',
    'problem  about=edited-files kind=cannot-be-used',
    'problem  about=script script=? kind=stopped-answering',
  ]);
});

test('a value from secrets.json that a script says, sends and throws never reaches the log', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'tictac-buddy-secret-'));
  try {
    mkdirSync(join(folder, 'scripts'));
    writeFileSync(join(folder, 'scripts', 'leaky.js'), [
      'export function start({ settings, send, log }) {',
      '  log(settings.secretValue);',
      "  send(`event-${settings.secretValue}`, { text: settings.secretValue });",
      '  throw new Error(settings.secretValue);',
      '}',
    ].join('\n'));
    const { file, log } = aLogInMemory();
    const problems = createProblemList(() => {}, writeProblemsInTheLog(log));
    const send = (event) => ({ ok: false, message: `There is no event called "${event}" in settings.json.` });
    const runner = createScriptRunner({ folder: join(folder, 'scripts'), send, takeAway() {}, store: createStore(join(folder, 'store.json')), print() {}, problems });
    runner.useSettings({ leaky: { on: true, secretValue: VALUE_FROM_SECRETS_JSON } });
    await until(() => problems.list().some((problem) => problem.text.startsWith('had an error')));
    await runner.stopAll();
    assert.ok(problems.list().some((problem) => problem.text.includes(VALUE_FROM_SECRETS_JSON)), 'the page still shows the whole problem');
    assert.match(file.text, /problem {2}about=script script=leaky kind=sent-an-unknown-event/);
    assert.match(file.text, /problem {2}about=script script=leaky kind=had-an-error/);
    assert.ok(!file.text.includes(VALUE_FROM_SECRETS_JSON), file.text);
    assert.ok(!file.text.includes('7f3a9c2e5b1d'), file.text);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

test('GET /state says whether the desk buddy is connected, when the program gives it a device', async () => {
  const buddy = { whatIsShowing: () => ({ face: 'idle' }), isResting: () => true };
  const device = { connected: false, text: 'No device found. Is the USB cable plugged in?' };
  const server = await startLocalServer({ buddy, port: 0, preview: null, getDeviceStatus: () => device });
  const state = await (await fetch(`http://127.0.0.1:${server.port}/state`)).json();
  assert.deepEqual(state, { face: 'idle', resting: true, problems: [], device });
  await server.close();
});

async function readStreamUntil(response, isEnough) {
  const reader = response.body.getReader();
  let text = '';
  while (!isEnough(text)) {
    const { value, done } = await reader.read();
    if (done) return text;
    text += new TextDecoder().decode(value);
  }
  await reader.cancel();
  return text;
}

test('the page shows the line about the desk buddy near the face, and it changes when the link does', async () => {
  const preview = createBrowserPreview({});
  preview.showDeviceStatus({ connected: false, text: 'No device found. Is the USB cable plugged in?' });
  preview.draw(new Uint8Array(1024), { face: 'idle', text: '' });
  const server = await startLocalServer({ buddy: { whatIsShowing: () => ({}), isResting: () => true }, port: 0, preview });
  try {
    const page = await (await fetch(`http://127.0.0.1:${server.port}/`)).text();
    assert.match(page, /id="device"/);
    const stream = await fetch(`http://127.0.0.1:${server.port}/stream`);
    const told = readStreamUntil(stream, (text) => text.includes('Connected to your tictac buddy'));
    await sleep(50);
    preview.showDeviceStatus({ connected: true, text: 'Connected to your tictac buddy on /dev/cu.usbmodem101' });
    const messages = (await told).split('\n\n').filter(Boolean).map((message) => JSON.parse(message.slice('data: '.length)));
    assert.deepEqual(messages.map((message) => message.device), ['No device found. Is the USB cable plugged in?', 'Connected to your tictac buddy on /dev/cu.usbmodem101']);
    assert.equal(messages[1].face, 'idle');
  } finally {
    await server.close();
  }
});
