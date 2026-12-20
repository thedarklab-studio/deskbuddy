import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { readJson } from '../read-the-project.js';

export const EXPECTED_TESTS_FILE = 'harness/expected-tests.json';
const TEST_NAME = /^\s*test\(\s*(['"`])(.+?)\1\s*,/gm;

/** The test files in a folder of the project and the folders inside it, like test/device/device-link.test.js. */
export function findTestFiles(root, folder) {
  return readdirSync(join(root, folder), { recursive: true }).map(String).filter((name) => name.endsWith('.test.js')).sort().map((name) => join(folder, name));
}

/** The name of every test in the project's test/ folder, and the folders inside it. */
export function findTestNames(root) {
  return findTestFiles(root, 'test').flatMap((path) => [...readFileSync(join(root, path), 'utf8').matchAll(TEST_NAME)].map((match) => match[2]));
}

export const rule = {
  id: 'tests-were-not-removed',
  says: 'Every test that existed before still exists. Adding tests is always fine.',
  why: 'The easy way to make a failing test pass is to delete it. This makes that visible.',
  async check({ root }) {
    const expected = readJson(root, EXPECTED_TESTS_FILE);
    if (expected.error) return [{ where: EXPECTED_TESTS_FILE, problem: expected.error, fix: 'Restore the file from git.' }];
    const present = new Set(findTestNames(root));
    return expected.data.filter((name) => !present.has(name)).map((name) => ({
      where: 'test/',
      problem: `the test "${name}" is gone`,
      fix: 'Put it back and make it pass by fixing the code. Only a person can let a test go. If the person asked you to remove it, stop and tell them the check refuses it.',
    }));
  },
};
