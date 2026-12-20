import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { readJson } from '../read-the-project.js';

// Not searched: git's own files, installed packages, files that never leave
// this computer (secrets.json, store.json), and the harness (it holds
// made-up keys on purpose, to prove this rule works).
const NOT_SEARCHED = new Set(['.git', 'node_modules', 'secrets.json', 'store.json', 'harness']);
const NAMED_LIKE_A_KEY = /(key|token|secret|password|passwd)$/i;
const NAME_AND_VALUE = /["']?([A-Za-z_][\w-]*)["']?\s*[:=]\s*["'`]([^"'`\s]{12,})["'`]/g;
const PLACEHOLDER = /your|example|placeholder|changeme|xxxx|\.\.\./i;
const looksLikeAKey = (value) => /\d/.test(value) && /[A-Za-z]/.test(value) && !PLACEHOLDER.test(value);
const MOVE_IT = 'Move it to secrets.json (same shape as settings.json; git ignores it, so it never leaves this computer). The code reads it from settings as before. In READMEs and examples write "..." instead.';

function allTextFiles(root, folder = root) {
  return readdirSync(folder).flatMap((name) => {
    if (NOT_SEARCHED.has(name)) return [];
    const path = join(folder, name);
    if (statSync(path).isDirectory()) return allTextFiles(root, path);
    const text = statSync(path).size < 1_000_000 ? readFileSync(path, 'utf8') : '';
    return text.includes('\u0000') ? [] : [{ path: relative(root, path).split(sep).join('/'), text }];
  });
}

/** Every text value in secrets.json long enough to be a key. */
function valuesInSecrets(root) {
  const secrets = readJson(root, 'secrets.json');
  const values = [];
  const collect = (value) => {
    if (typeof value === 'string' && value.length >= 8) values.push(value);
    else if (value && typeof value === 'object') Object.values(value).forEach(collect);
  };
  collect(secrets.data);
  return values;
}

export const rule = {
  id: 'keys-stay-in-secrets',
  says: 'Keys, tokens and passwords are only in secrets.json: never in code, READMEs, tests or settings.json.',
  why: 'Everything but secrets.json gets shared with the project. A key that is shared can be used by anyone who sees it.',
  async check({ root }) {
    const secretValues = valuesInSecrets(root);
    const problems = [];
    for (const file of allTextFiles(root)) {
      if (secretValues.some((value) => file.text.includes(value))) problems.push({ where: file.path, problem: 'contains a value from secrets.json', fix: MOVE_IT });
      for (const [, name, value] of file.text.matchAll(NAME_AND_VALUE)) {
        if (NAMED_LIKE_A_KEY.test(name) && looksLikeAKey(value)) problems.push({ where: file.path, problem: `has what looks like a key in "${name}"`, fix: MOVE_IT });
      }
    }
    return problems;
  },
};
