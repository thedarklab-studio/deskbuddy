import test from 'node:test';
import assert from 'node:assert/strict';
import { Buddy } from '../src/decide-what-is-on-screen.js';
import { checkAndPrepareFace } from '../src/load-faces.js';
import { checkEvents } from '../src/check-events.js';
import { startLocalServer } from '../src/local-server.js';
import { PREVIEW_PAGE_SENDER } from '../src/browser-preview.js';
import { findSwitchedOffPrograms } from '../src/other-programs.js';

const FACES = ['idle', 'working', 'waiting'];
const face = (name) => checkAndPrepareFace(name, { frames: [{ ms: 50, shapes: [{ rect: [0, 0, 1, 1] }] }] });
const faces = new Map(FACES.map((name) => [name, face(name)]));
const icons = new Map(['claude', 'opencode'].map((name) => [name, { name, rows: Array(11).fill('...........') }]));
const events = checkEvents({ working: { face: 'working' }, 'needs-you': { face: 'waiting', urgent: true }, busy: { topRow: 'claude' } }, FACES, [...icons.keys()]);
const settingsWith = (otherPrograms) => ({ faces, icons, events, switchedOffPrograms: findSwitchedOffPrograms(otherPrograms) });

async function startABuddy(t, otherPrograms) {
  const buddy = new Buddy({ ...settingsWith(otherPrograms), displays: [] });
  buddy.start();
  const server = await startLocalServer({ buddy, port: 0 });
  t.after(async () => { buddy.stop(); await server.close(); });
  const send = async (message) => {
    const response = await fetch(`http://127.0.0.1:${server.port}/event`, { method: 'POST', body: JSON.stringify(message) });
    return { status: response.status, ...await response.json() };
  };
  return { buddy, send, faceNow: () => buddy.whatIsShowing().face };
}

test('a program that is switched off shows nothing, and gets a normal answer that says why', async (t) => {
  const { send, faceNow } = await startABuddy(t, { claude: { on: false }, opencode: { on: false } });
  for (const message of [{ icon: 'claude', source: 'claude:one' }, { source: 'claude' }, { icon: 'opencode' }]) {
    const reply = await send({ event: 'needs-you', ...message });
    assert.equal(reply.status, 200);
    assert.equal(reply.ok, true);
    assert.match(reply.answer, /is switched off on the settings page/);
    assert.equal(faceNow(), 'idle');
  }
});

test('switching a program off takes away all its sessions at once, and nothing else', async (t) => {
  const { buddy, send, faceNow } = await startABuddy(t, { claude: { on: true } });
  await send({ event: 'working', source: 'my-build', icon: 'claude' });
  await send({ event: 'needs-you', source: 'claude:one' });
  await send({ event: 'needs-you', source: 'claude:two' });
  await send({ event: 'busy', source: 'claude:two' });
  assert.equal(faceNow(), 'waiting');
  buddy.useSettings(settingsWith({ claude: { on: false } }));
  assert.equal(faceNow(), 'working');
  assert.deepEqual(buddy.whatIsShowing().topRow, []);
});

test('a program that is switched on again shows from its next message', async (t) => {
  const { buddy, send, faceNow } = await startABuddy(t, { claude: { on: false } });
  await send({ event: 'working', source: 'claude:one' });
  buddy.useSettings(settingsWith({ claude: { on: true } }));
  assert.equal(faceNow(), 'idle');
  await send({ event: 'working', source: 'claude:one' });
  assert.equal(faceNow(), 'working');
});

test('others that use the same icon still show: the page, another program, and a script with the same name', async (t) => {
  const { buddy, send, faceNow } = await startABuddy(t, { claude: { on: false } });
  for (const source of [PREVIEW_PAGE_SENDER, 'my-build', 'claude-helper']) {
    await send({ event: 'working', source, icon: 'claude' });
    assert.equal(faceNow(), 'working', source);
    await send({ event: 'idle', source });
  }
  buddy.handleEvent('working', { source: 'claude', fromAScript: true });
  buddy.useSettings(settingsWith({ claude: { on: false } }));
  assert.equal(faceNow(), 'working');
});

test('scripts do not hear about a message from a program that is switched off', async (t) => {
  const { buddy, send } = await startABuddy(t, { claude: { on: false } });
  const heard = [];
  buddy.whenSomethingHappens((event, { source }) => heard.push(source));
  await send({ event: 'working', source: 'claude:one' });
  await send({ event: 'working', source: 'my-build' });
  assert.deepEqual(heard, ['my-build']);
});

test('without a line for a program in settings.json, it shows', async (t) => {
  for (const otherPrograms of [undefined, {}, { opencode: { on: false } }]) {
    const { send, faceNow } = await startABuddy(t, otherPrograms);
    await send({ event: 'working', source: 'claude:one' });
    assert.equal(faceNow(), 'working');
  }
});
