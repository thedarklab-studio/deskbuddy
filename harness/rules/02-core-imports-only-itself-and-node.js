import { findImports, readCoreFiles, readJson } from '../read-the-project.js';

const allowed = ({ target, inProject }) => target.startsWith('node:') || /^src\/[\w/-]+\.js$/.test(inProject ?? '');

export const rule = {
  id: 'core-imports-only-itself-and-node',
  says: 'The core uses only what comes with Node and its own files. No packages to install, and nothing from scripts/, other-programs/ or harness/.',
  why: 'Nothing to install means nothing to break on a beginner\'s computer. And the core must run with every script and the harness deleted.',
  async check({ root }) {
    const problems = readCoreFiles(root).flatMap((file) => findImports(file).filter((found) => !allowed(found)).map(({ line, target }) => ({
      where: `${file.path} line ${line}`,
      problem: `imports "${target}"`,
      fix: 'Use something built into Node (it starts with "node:") or a file in src/. If a script needs it, the code belongs in that script\'s folder.',
    })));
    const packageFile = readJson(root, 'package.json');
    if (packageFile.error) return [...problems, { where: 'package.json', problem: packageFile.error, fix: 'Restore package.json.' }];
    const added = ['dependencies', 'devDependencies'].filter((key) => Object.keys(packageFile.data[key] ?? {}).length > 0);
    return [...problems, ...added.map((key) => ({
      where: 'package.json',
      problem: `has "${key}"`,
      fix: 'Remove it and the code that needs it. Write the small piece you need with Node\'s built-in modules.',
    }))];
  },
};
