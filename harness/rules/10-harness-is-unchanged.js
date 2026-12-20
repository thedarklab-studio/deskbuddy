import { spawnSync } from 'node:child_process';

const runGit = (root, args) => spawnSync('git', args, { cwd: root, encoding: 'utf8' });

export const rule = {
  id: 'harness-is-unchanged',
  says: 'Nothing in harness/ differs from the last commit, the list of expected tests included. (Skipped when the project is not in a git repository.)',
  why: 'The harness is the referee. A coding agent that changes it can make the check say "All good" while something is broken, so only a person changes it, and commits that change on purpose.',
  async check({ root, beforeCommit = false }) {
    const status = runGit(root, ['status', '--porcelain', '--untracked-files=all', '--', 'harness']);
    if (status.status !== 0) return []; // not a git repository: nothing to compare with
    const prefix = runGit(root, ['rev-parse', '--show-prefix']).stdout.trim();
    return status.stdout.split('\n').filter(Boolean)
      // Just before a commit (the git hook), what is staged is what a person is committing.
      .filter((line) => !beforeCommit || line[1] !== ' ')
      .map((line) => ({
        where: line.slice(3).replace(prefix, ''),
        problem: line.startsWith('??') ? 'is new in harness/' : 'was changed since the last commit',
        fix: 'Undo it with: git checkout -- harness (and delete any new file there). A coding agent never changes the harness. If you are a person and changed it on purpose, commit the change.',
      }));
  },
};
