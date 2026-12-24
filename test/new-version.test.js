import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createNewVersionLookout, isNewerVersion } from '../src/new-version.js';

const TELL_YOUR_AGENT = 'Update it for me.';
const A_DAY_IN_MS = 24 * 60 * 60 * 1000;
const until = async (isSo, limitMs = 5000) => { for (let waited = 0; waited < limitMs && !isSo(); waited += 10) await new Promise((resolve) => { setTimeout(resolve, 10); }); };

/** A folder with only a package.json, gone when the test ends. */
function folderWith(context, packageFile) {
  const root = mkdtempSync(join(tmpdir(), 'tictac-buddy-version-'));
  context.after(() => rmSync(root, { recursive: true, force: true }));
  if (packageFile !== null) writeFileSync(join(root, 'package.json'), typeof packageFile === 'string' ? packageFile : JSON.stringify(packageFile));
  return root;
}

/** A server on this computer in the place of the internet. */
async function serverThat(context, answer) {
  const requests = [];
  const server = createServer((request, response) => {
    requests.push(request);
    answer(response, requests.length);
  });
  await new Promise((resolve) => { server.listen(0, '127.0.0.1', resolve); });
  context.after(() => new Promise((resolve) => { server.closeAllConnections?.(); server.close(resolve); }));
  return { requests, address: `http://127.0.0.1:${server.address().port}/package.json` };
}

async function lookoutThatAsks(context, answer, { version = '0.2.0', ...options } = {}) {
  const { requests, address } = await serverThat(context, answer);
  const root = folderWith(context, { version, newVersion: { lookAt: address, tellYourAgent: TELL_YOUR_AGENT } });
  const lookout = createNewVersionLookout(root, options);
  context.after(() => lookout.stop());
  return { lookout, requests };
}

const sayVersion = (version) => (response) => response.end(JSON.stringify({ name: 'tictac-buddy', version }));

test('versions are compared as numbers, not as text', () => {
  assert.equal(isNewerVersion('0.10.0', '0.9.0'), true);
  assert.equal(isNewerVersion('0.9.0', '0.10.0'), false);
  assert.equal(isNewerVersion('1.0.0', '0.99.99'), true);
  assert.equal(isNewerVersion('0.2.1', '0.2.0'), true);
  assert.equal(isNewerVersion('0.2.0', '0.2.0'), false);
  assert.equal(isNewerVersion('0.1.9', '0.2.0'), false);
});

test('anything that is not a plain version like 1.2.3 is never newer', () => {
  for (const strange of ['9.9', 'v9.9.9', '9.9.9-beta', '9.9.9\n', ' 9.9.9', '9.9.9<b>', '9.9.9.9', '1e9.0.0', '', null, undefined, 9, ['9.9.9'], { version: '9.9.9' }, `${'9'.repeat(400)}.0.0`]) {
    assert.equal(isNewerVersion(strange, '0.2.0'), false, JSON.stringify(strange));
    assert.equal(isNewerVersion('9.9.9', strange), false, JSON.stringify(strange));
  }
});

test('a newer version gives the message from package.json', async (context) => {
  const { lookout } = await lookoutThatAsks(context, sayVersion('0.10.0'), { version: '0.9.0' });
  assert.equal(lookout.whatToTellYourAgent(), '');
  await lookout.look();
  assert.equal(lookout.whatToTellYourAgent(), TELL_YOUR_AGENT);
});

test('the same version, an older one or a strange answer gives no message', async (context) => {
  const answers = {
    same: sayVersion('0.2.0'),
    older: sayVersion('0.1.0'),
    'not a plain version': sayVersion('9.9.9 <script>alert(1)</script>'),
    'a list': sayVersion(['9.9.9']),
    'no version': (response) => response.end('{}'),
    nothing: (response) => response.end('null'),
    'a page to sign in to the wifi': (response) => response.end('<html>Sign in</html>'),
    'not there': (response) => { response.statusCode = 404; response.end('{"version":"9.9.9"}'); },
    'cut off': (response) => { response.write('{"version":'); response.destroy(); },
    'far too long': (response) => response.end(JSON.stringify({ version: '9.9.9', more: 'x'.repeat(200_000) })),
  };
  for (const [name, answer] of Object.entries(answers)) {
    const { lookout } = await lookoutThatAsks(context, answer);
    await lookout.look();
    assert.equal(lookout.whatToTellYourAgent(), '', name);
  }
});

test('no internet gives no message and no error', async (context) => {
  const root = folderWith(context, { version: '0.2.0', newVersion: { lookAt: 'http://127.0.0.1:1/package.json', tellYourAgent: TELL_YOUR_AGENT } });
  const lookout = createNewVersionLookout(root);
  await lookout.look();
  assert.equal(lookout.whatToTellYourAgent(), '');
});

test('an answer that never comes is given up on', async (context) => {
  const { lookout } = await lookoutThatAsks(context, () => {}, { giveUpAfterMs: 50 });
  await lookout.look();
  assert.equal(lookout.whatToTellYourAgent(), '');
});

test('stopping ends a look that is still waiting', async (context) => {
  const { lookout, requests } = await lookoutThatAsks(context, () => {});
  const looking = lookout.look();
  await until(() => requests.length > 0);
  lookout.stop();
  await looking;
  assert.equal(lookout.whatToTellYourAgent(), '');
});

test('it looks at once and then once a day, and one failed look does not take the message away', async (context) => {
  context.mock.method(globalThis, 'setInterval', (doThis, ms) => {
    everyDay = { doThis, ms };
    return { unref() { everyDay.unrefed = true; } };
  });
  let everyDay = null;
  const { lookout, requests } = await lookoutThatAsks(context, (response, count) => {
    if (count === 2) response.destroy();
    else sayVersion(count === 1 ? '0.3.0' : '0.2.0')(response);
  });
  lookout.start();
  assert.equal(everyDay.ms, A_DAY_IN_MS);
  assert.equal(everyDay.unrefed, true, 'waiting a day never keeps the program open');
  await until(() => lookout.whatToTellYourAgent() !== '');
  assert.equal(lookout.whatToTellYourAgent(), TELL_YOUR_AGENT);
  await everyDay.doThis();
  assert.equal(requests.length, 2);
  assert.equal(lookout.whatToTellYourAgent(), TELL_YOUR_AGENT);
  await everyDay.doThis();
  assert.equal(lookout.whatToTellYourAgent(), '', 'the newest version is no longer newer');
});

test('it asks with nothing about the person or the computer', async (context) => {
  const { lookout, requests } = await lookoutThatAsks(context, sayVersion('0.3.0'));
  await lookout.look();
  const [request] = requests;
  assert.equal(request.method, 'GET');
  assert.equal(request.url, '/package.json');
  assert.deepEqual(Object.keys(request.headers).filter((name) => ['cookie', 'authorization', 'referer', 'origin', 'from'].includes(name)), []);
  assert.doesNotMatch(JSON.stringify(request.headers), /0\.2\.0|darwin|linux|win32|mac/i);
});

test('without the key in package.json, or without a package.json that can be read, it never looks', async (context) => {
  const asked = context.mock.method(globalThis, 'fetch', async () => { throw new Error('it asked'); });
  const packageFiles = [{ version: '0.2.0' }, { version: '0.2.0', newVersion: null }, { version: '0.2.0', newVersion: { lookAt: 'http://127.0.0.1:1/' } }, { version: '0.2.0', newVersion: { tellYourAgent: 'x' } }, 'not json', 'null', null];
  for (const packageFile of packageFiles) {
    const lookout = createNewVersionLookout(folderWith(context, packageFile));
    lookout.start();
    await lookout.look();
    lookout.stop();
    assert.equal(lookout.whatToTellYourAgent(), '');
  }
  assert.equal(asked.mock.callCount(), 0);
});

test('package.json has the address to look at and the message for the agent', () => {
  const { version, newVersion } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  assert.equal(isNewerVersion(version, '0.1.0'), true);
  assert.deepEqual(newVersion, {
    lookAt: 'https://raw.githubusercontent.com/thedarklab-studio/tictac-buddy/main/package.json',
    tellYourAgent: 'Update my tictac buddy to the newest version from GitHub. Keep my settings and my own scripts, then start it again.',
  });
});
