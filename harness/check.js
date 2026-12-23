#!/usr/bin/env node
// The harness: one command that says whether the project is still sound.
//
//   node harness/check.js                          run every rule, then every test
//   node harness/check.js --rules                  list the rules and why they exist
//   node harness/check.js --skip-tests             rules only (faster)
//   node harness/check.js --accept-current-tests   a person lets tests go (asks first)
//   node harness/check.js --before-commit          what the git hook runs
//
// It exits with 0 when everything is fine and 1 when something is wrong,
// and every problem comes with where it is and how to fix it.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { EXPECTED_TESTS_FILE, findTestFiles, findTestNames } from './rules/09-tests-were-not-removed.js';

const HARNESS = dirname(fileURLToPath(import.meta.url));
const PROJECT = join(HARNESS, '..');

/** Load every rule in harness/rules/, in file-name order. */
export async function loadRules() {
  const files = readdirSync(join(HARNESS, 'rules')).filter((name) => name.endsWith('.js')).sort();
  return Promise.all(files.map(async (name) => (await import(pathToFileURL(join(HARNESS, 'rules', name)).href)).rule));
}

/** Run every rule against a project. Returns [{ rule, problems, skipped }]. */
export async function runRules(root, options = {}) {
  const results = [];
  for (const rule of await loadRules()) {
    // A rule that runs tictac buddy waits until the rules before it pass: a
    // broken file would only stop tictac buddy from starting, the same problem twice.
    if (rule.runsTictacBuddy && results.some((result) => result.problems.length)) {
      results.push({ rule, problems: [], skipped: true });
      continue;
    }
    let problems;
    try {
      problems = await rule.check({ root, ...options });
    } catch (error) {
      problems = [{ where: `harness rule ${rule.id}`, problem: `could not run (${error.message})`, fix: 'Something it needs is missing or broken. Fix the problems above first, then run the check again.' }];
    }
    results.push({ rule, problems });
  }
  return results;
}

function printResults(results) {
  for (const { rule, problems, skipped } of results) {
    if (skipped) {
      console.log(`skip  ${rule.id} (runs once the rules above pass)`);
      continue;
    }
    console.log(`${problems.length ? 'FAIL' : ' ok '}  ${rule.id}`);
    for (const { where, problem, fix } of problems) {
      console.log(`        ${where}: ${problem}`);
      console.log(`        Fix: ${fix}`);
    }
    if (problems.length) console.log(`        Why this rule exists: ${rule.why}`);
  }
}

/** The test files the check runs: test/ and the folders inside it, and with alsoProveTheHarness harness/tests/ too. */
export const testFilesToRun = (root, alsoProveTheHarness) => [...findTestFiles(root, 'test'), ...(alsoProveTheHarness ? findTestFiles(root, join('harness', 'tests')) : [])];

// The harness's own proof tests copy the project and expect the copy to be
// sound. While a rule is failing they would all fail too and bury the real
// problem, so they only run once every rule passes.
function runTheTests(root, alsoProveTheHarness) {
  const run = spawnSync(process.execPath, ['--test', ...testFilesToRun(root, alsoProveTheHarness)], { cwd: root, encoding: 'utf8' });
  const output = `${run.stdout}${run.stderr}`;
  const count = (label) => Number(output.match(new RegExp(`^# ${label} (\\d+)`, 'm'))?.[1] ?? 0);
  const failed = [...output.matchAll(/^not ok \d+ - (.+)$/gm)].map((match) => match[1]);
  return { passed: count('pass'), failed, ok: run.status === 0 };
}

// Only a person may decide that a test can go. Coding agents run commands
// with no keyboard attached, so this refuses unless someone is typing.
async function acceptCurrentTests() {
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    console.log('Refused: only a person at the keyboard can let tests go.');
    console.log('If you are a coding agent: do not remove tests. Put them back and fix the code, or stop and tell the person which tests fail and why.');
    return 1;
  }
  const file = join(PROJECT, EXPECTED_TESTS_FILE);
  const before = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : [];
  const now = findTestNames(PROJECT);
  const gone = before.filter((name) => !now.includes(name));
  console.log(gone.length ? `These ${gone.length} tests will no longer be required:` : 'No test is missing.');
  for (const name of gone) console.log(`  - ${name}`);
  const keyboard = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await keyboard.question('Type yes to record the tests that exist now: ');
  keyboard.close();
  if (answer.trim().toLowerCase() !== 'yes') {
    console.log('Nothing changed.');
    return 1;
  }
  writeFileSync(file, `${JSON.stringify(now, null, 2)}\n`);
  console.log(`Recorded ${now.length} tests. Now commit ${EXPECTED_TESTS_FILE}: until you do, the check fails on purpose.`);
  return 0;
}

async function main(args) {
  if (args.includes('--rules')) {
    for (const rule of await loadRules()) console.log(`${rule.id}\n    ${rule.says}\n    Why: ${rule.why}\n`);
    return 0;
  }
  if (args.includes('--accept-current-tests')) return acceptCurrentTests();
  const results = await runRules(PROJECT, { beforeCommit: args.includes('--before-commit') });
  printResults(results);
  const brokenRules = results.filter((result) => result.problems.length).length;
  let testsOk = true;
  if (!args.includes('--skip-tests')) {
    const tests = runTheTests(PROJECT, brokenRules === 0);
    testsOk = tests.ok;
    console.log(`${tests.ok ? ' ok ' : 'FAIL'}  the tests (${tests.passed} passed${tests.failed.length ? `, ${tests.failed.length} failed` : ''})`);
    for (const name of tests.failed) console.log(`        failed: ${name}`);
    if (!tests.ok) console.log('        Fix: run "node --test" to see the details. Fix the code, not the test.');
  }
  const ok = brokenRules === 0 && testsOk;
  console.log(ok ? '\nAll good. The project is sound.' : '\nNot done. Fix every FAIL above, then run this again.');
  return ok ? 0 : 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) process.exit(await main(process.argv.slice(2)));
