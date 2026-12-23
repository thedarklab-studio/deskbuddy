// Proof that the rules about src/device/ work: each test copies the project,
// makes the mistake, and checks that the right rule catches it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync, cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runRules, testFilesToRun } from '../check.js';
import { findTestNames } from '../rules/09-tests-were-not-removed.js';

const PROJECT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const LEAVE_OUT = ['node_modules', '.git', 'store.json', 'logs'];
const CORE = 'src/device/core/capped-log.js';
const ADAPTER = 'src/device/adapters/real-clock.js';

async function afterMistake(mistake) {
  const root = mkdtempSync(join(tmpdir(), 'tictac-buddy-harness-device-'));
  cpSync(PROJECT, root, { recursive: true, filter: (path) => !LEAVE_OUT.includes(basename(path)) });
  try {
    mistake(root);
    const results = await runRules(root);
    return Object.fromEntries(results.filter((result) => result.problems.length).map(({ rule, problems }) => [rule.id, problems]));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}
const adding = (path, line) => (root) => appendFileSync(join(root, path), `${line}\n`);

test('a device core file that imports from Node, an adapter, a port or the rest of src/ is caught', async () => {
  for (const line of ["import { readFileSync } from 'node:fs';", "import '../adapters/real-clock.js';", "import '../ports/clock.js';", "import { IDLE } from '../../decide-what-is-on-screen.js';", "const clock = await import('../adapters/real-clock.js');"]) {
    const failed = await afterMistake(adding(CORE, line));
    assert.ok(failed['device-core-stays-inside'], `${line} is caught`);
    assert.match(failed['device-core-stays-inside'][0].where, /src\/device\/core\/capped-log\.js line \d+/);
  }
  assert.deepEqual(Object.keys(await afterMistake(adding(CORE, "import { crc16 } from './message-format.js';"))), [], 'another core file is fine');
});

test('a device core file that reads the time, starts a timer or uses process or console is caught; a comment about them is not', async () => {
  for (const line of ['const startedAt = Date.now();', 'const today = new Date();', 'setTimeout(() => {}, 10);', 'setInterval(() => {}, 10);', 'process.exitCode = 1;', "console.log('hello');"]) {
    const failed = await afterMistake(adding(CORE, line));
    assert.deepEqual(Object.keys(failed), ['device-core-stays-inside'], `${line} is caught`);
  }
  const mentioned = await afterMistake(adding(CORE, "// Date and setTimeout come from the clock port.\nconst why = 'the process and the console are not here';"));
  assert.deepEqual(Object.keys(mentioned), []);
});

test('only src/run-tictac-buddy.js may import a device adapter', async () => {
  const fromStore = await afterMistake(adding('src/store.js', "import { createRealClock } from './device/adapters/real-clock.js';"));
  assert.deepEqual(Object.keys(fromStore), ['only-run-tictac-buddy-uses-device-adapters']);
  assert.match(fromStore['only-run-tictac-buddy-uses-device-adapters'][0].where, /src\/store\.js line \d+/);
  const fromBin = await afterMistake(adding('bin/tictac-buddy.js', "await import('../src/device/adapters/real-clock.js');"));
  assert.deepEqual(Object.keys(fromBin), ['only-run-tictac-buddy-uses-device-adapters']);
  const fromAnotherAdapter = await afterMistake(adding('src/device/adapters/log-file.js', "import './real-clock.js';"));
  assert.deepEqual(Object.keys(fromAnotherAdapter), ['only-run-tictac-buddy-uses-device-adapters']);
});

test('the core rules look inside src/device too', async () => {
  const tooLong = await afterMistake(adding(CORE, '\n'.repeat(400)));
  assert.deepEqual(Object.keys(tooLong), ['core-files-stay-small']);
  const named = await afterMistake(adding(ADAPTER, '// read the time like YouTube does'));
  assert.deepEqual(Object.keys(named), ['core-names-no-tool-or-service']);
  const aPackage = await afterMistake(adding(ADAPTER, "import chalk from 'chalk';"));
  assert.deepEqual(Object.keys(aPackage), ['core-imports-only-itself-and-node']);
  const outsideSrc = await afterMistake(adding(ADAPTER, "import '../../../scripts/focus-timer.js';"));
  assert.deepEqual(Object.keys(outsideSrc), ['core-imports-only-itself-and-node']);
  const everyNetwork = await afterMistake(adding(ADAPTER, "export const EVERYWHERE = '0.0.0.0';"));
  assert.deepEqual(Object.keys(everyNetwork), ['server-stays-on-this-computer']);
});

test('tests in a folder inside test/ count: they are run, and removing one is caught', async () => {
  assert.ok(testFilesToRun(PROJECT, false).includes(join('test', 'device', 'device-link.test.js')));
  assert.ok(testFilesToRun(PROJECT, true).includes(join('harness', 'tests', 'device-rules-catch-their-mistakes.test.js')));
  const failed = await afterMistake((root) => {
    writeFileSync(join(root, 'harness/expected-tests.json'), JSON.stringify(findTestNames(root), null, 2));
    const file = join(root, 'test/device/capped-log.test.js');
    writeFileSync(file, readFileSync(file, 'utf8').replace("test('a kind that is not on the fixed list is refused'", "test.skip('gone'"));
  });
  assert.deepEqual(Object.keys(failed), ['tests-were-not-removed']);
  assert.match(failed['tests-were-not-removed'][0].problem, /a kind that is not on the fixed list is refused/);
});
