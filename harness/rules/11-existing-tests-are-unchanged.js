import { spawnSync } from 'node:child_process';

const runGit = (root, args) => spawnSync('git', args, { cwd: root, encoding: 'utf8' });

export const rule = {
  id: 'existing-tests-are-unchanged',
  says: 'Every test file that was in the last commit is unchanged. New test files are always fine. (Skipped when the project is not in a git repository.)',
  why: 'Rewriting a test can make broken code pass, and keeping the test\'s name hides it. Sometimes a test must change because the person asked for different behaviour, so the person sees the change and commits it.',
  async check({ root, beforeCommit = false }) {
    const status = runGit(root, ['status', '--porcelain', '--', 'test']);
    if (status.status !== 0) return []; // not a git repository: nothing to compare with
    const prefix = runGit(root, ['rev-parse', '--show-prefix']).stdout.trim();
    return status.stdout.split('\n').filter(Boolean)
      .filter((line) => !line.startsWith('??') && !line.startsWith('A')) // a new file, added to git or not: always fine
      .filter((line) => !beforeCommit || line[1] !== ' ') // staged: the person is committing it
      .map((line) => ({
        where: line.slice(3).replace(prefix, ''),
        problem: line.slice(0, 2).includes('D') ? 'was deleted' : 'was changed since the last commit',
        fix: 'Undo it with: git checkout -- test. To add tests, put them in a new file in test/. If the person asked for a change that this test checks, tell them which test you changed and why: the check passes once they commit it.',
      }));
  },
};
