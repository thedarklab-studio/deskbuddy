import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { watchForEdits } from '../src/watch-for-edits.js';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

test('edits by hand are reported, and only for the files asked about', async () => {
  const root = mkdtempSync(join(tmpdir(), 'watch-'));
  mkdirSync(join(root, 'scripts'));
  writeFileSync(join(root, 'settings.json'), '{}');
  const reports = [];
  const stop = watchForEdits(root, { files: ['settings.json'], folders: ['scripts', 'no-such-folder'] }, (edited) => reports.push(edited.sort()));
  await sleep(100);
  writeFileSync(join(root, 'settings.json'), '{"a":1}');
  writeFileSync(join(root, 'scripts/tea.js'), 'export function start() {}');
  writeFileSync(join(root, 'store.json'), '{}');
  for (let waited = 0; waited < 5000 && reports.length === 0; waited += 50) await sleep(50);
  await sleep(500);
  stop();
  const everythingReported = [...new Set(reports.flat())].sort();
  assert.deepEqual(everythingReported, ['scripts/tea.js', 'settings.json']);
  assert.ok(reports.length <= 2, 'edits made together are reported together');
});
