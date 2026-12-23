// Proof that the harness guards itself: changing it fails the check, and
// only a person at a keyboard can accept a shorter list of tests.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runRules } from '../check.js';

const PROJECT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const LEAVE_OUT = ['node_modules', '.git', 'store.json'];

/** Copy the project into its own fresh git repository, with everything committed. */
function copyWithItsOwnGit() {
  const root = mkdtempSync(join(tmpdir(), 'tictac-buddy-harness-git-'));
  cpSync(PROJECT, root, { recursive: true, filter: (path) => !LEAVE_OUT.includes(basename(path)) });
  const git = (...args) => spawnSync('git', ['-c', 'user.name=test', '-c', 'user.email=test@example.com', ...args], { cwd: root, encoding: 'utf8' });
  git('init', '-q', '.');
  git('add', '-A');
  git('commit', '-qm', 'start');
  return { root, git, remove: () => rmSync(root, { recursive: true, force: true }) };
}
const failingRules = async (root, options) => (await runRules(root, options)).filter((result) => result.problems.length).map((result) => result.rule.id);

test('a clean copy in its own git repository passes every rule', async () => {
  const copy = copyWithItsOwnGit();
  try {
    assert.deepEqual(await failingRules(copy.root), []);
  } finally {
    copy.remove();
  }
});

test('shortening the list of expected tests by hand is caught', async () => {
  const copy = copyWithItsOwnGit();
  try {
    const file = join(copy.root, 'harness/expected-tests.json');
    writeFileSync(file, JSON.stringify(JSON.parse(readFileSync(file, 'utf8')).slice(3), null, 2));
    assert.deepEqual(await failingRules(copy.root), ['harness-is-unchanged']);
  } finally {
    copy.remove();
  }
});

test('a new file in the harness is caught; once staged it passes only in the before-commit check', async () => {
  const copy = copyWithItsOwnGit();
  try {
    writeFileSync(join(copy.root, 'harness/rules/99-anything.js'), '// added by someone\n');
    assert.deepEqual(await failingRules(copy.root), ['harness-is-unchanged']);
    copy.git('add', 'harness');
    assert.deepEqual(await failingRules(copy.root, { beforeCommit: true }), []);
    assert.deepEqual(await failingRules(copy.root), ['harness-is-unchanged']);
  } finally {
    copy.remove();
  }
});

test('rewriting an existing test is caught; a new test file is fine; a staged change passes before a commit', async () => {
  const copy = copyWithItsOwnGit();
  try {
    writeFileSync(join(copy.root, 'test/my-new.test.js'), "import test from 'node:test';\ntest('new', () => {});\n");
    assert.deepEqual(await failingRules(copy.root), []);
    copy.git('add', 'test/my-new.test.js');
    assert.deepEqual(await failingRules(copy.root), [], 'a new test file is still fine once it is added to git');
    const file = join(copy.root, 'test/check-events.test.js');
    writeFileSync(file, readFileSync(file, 'utf8').replace(/assert\./g, '// assert.'));
    assert.deepEqual(await failingRules(copy.root), ['existing-tests-are-unchanged']);
    copy.git('add', 'test');
    assert.deepEqual(await failingRules(copy.root, { beforeCommit: true }), []);
  } finally {
    copy.remove();
  }
});

test('accepting the current tests is refused when no person is at the keyboard', () => {
  const copy = copyWithItsOwnGit();
  try {
    const file = join(copy.root, 'harness/expected-tests.json');
    const before = readFileSync(file, 'utf8');
    const run = spawnSync(process.execPath, ['harness/check.js', '--accept-current-tests'], { cwd: copy.root, encoding: 'utf8', input: 'yes\n' });
    assert.equal(run.status, 1);
    assert.match(run.stdout, /person at the keyboard/);
    assert.equal(readFileSync(file, 'utf8'), before);
  } finally {
    copy.remove();
  }
});
