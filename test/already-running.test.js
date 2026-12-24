import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startLocalServer } from '../src/local-server.js';
import { sayThatItIsAlreadyRunning } from '../src/already-running.js';

const buddy = { whatIsShowing: () => ({ face: 'idle' }), isResting: () => true };

async function whatIsSaidNextTo(version, startedVersion) {
  const server = await startLocalServer({ buddy, port: 0, version });
  try {
    return await sayThatItIsAlreadyRunning(startedVersion, server.port);
  } finally {
    await server.close();
  }
}

test('state says which version is running', async () => {
  const server = await startLocalServer({ buddy, port: 0, version: '0.2.0' });
  const state = await (await fetch(`http://localhost:${server.port}/state`)).json();
  await server.close();
  assert.equal(state.version, '0.2.0');
});

test('next to the same version, the one that runs is left running', async () => {
  assert.match(await whatIsSaidNextTo('0.2.0', '0.2.0'), /already running.*Leave it running/);
});

test('after an update, the one from before it must be stopped first', async () => {
  const said = await whatIsSaidNextTo('0.1.9', '0.2.0');
  assert.match(said, /another version.*Stop that one/);
  assert.doesNotMatch(said, /Leave it running/);
});

test('one from before versions were told is another version too', async () => {
  assert.match(await whatIsSaidNextTo(undefined, '0.2.0'), /Stop that one/);
});

test('when what holds the port does not answer, it says what it always said', async () => {
  assert.match(await sayThatItIsAlreadyRunning('0.2.0', 1), /already running.*Leave it running/);
});
