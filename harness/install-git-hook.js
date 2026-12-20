#!/usr/bin/env node
// Make git run the check before every commit, so broken work cannot be
// committed by you or by a coding agent.
//   node harness/install-git-hook.js
// To remove it again, delete the file it names when it finishes.
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const HARNESS = dirname(fileURLToPath(import.meta.url));
const git = spawnSync('git', ['rev-parse', '--show-toplevel', '--git-path', 'hooks'], { cwd: HARNESS, encoding: 'utf8' });
if (git.status !== 0) {
  console.error('This folder is not in a git repository yet. Run "git init" in the project folder first.');
  process.exit(1);
}
const [repository, hooksPath] = git.stdout.trim().split('\n');
const hookFile = join(hooksPath.startsWith('/') ? hooksPath : join(HARNESS, hooksPath), 'pre-commit');
if (existsSync(hookFile)) {
  console.error(`There is already a pre-commit hook at ${hookFile}. Add this line to it yourself:\n  node ${relative(repository, join(HARNESS, 'check.js'))}`);
  process.exit(1);
}
writeFileSync(hookFile, `#!/bin/sh\n# Added by harness/install-git-hook.js: refuse a commit while the check fails.\nexec node "${relative(repository, join(HARNESS, 'check.js'))}" --before-commit\n`);
chmodSync(hookFile, 0o755);
console.log(`Done. git now runs the check before every commit.\nTo remove it, delete ${hookFile}`);
