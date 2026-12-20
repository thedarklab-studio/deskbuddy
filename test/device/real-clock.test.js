import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createRealClock } from '../../src/device/adapters/real-clock.js';

const CLOCK = new URL('../../src/device/adapters/real-clock.js', import.meta.url).href;

test('the real clock runs a timer once, and a stopped timer never runs', async () => {
  const clock = createRealClock();
  const ran = [];
  clock.startTimer(20, () => ran.push('kept'));
  const stop = clock.startTimer(10, () => ran.push('stopped'));
  stop();
  const startedAt = clock.now();
  const keepTheTestRunning = setTimeout(() => {}, 1000);
  await new Promise((resolve) => clock.startTimer(60, resolve));
  clearTimeout(keepTheTestRunning);
  assert.deepEqual(ran, ['kept']);
  assert.ok(clock.now() - startedAt >= 50);
  assert.match(clock.timeAsText(), /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/);
});

test('a timer that is waiting never keeps the program from exiting', () => {
  const program = `const { createRealClock } = await import(${JSON.stringify(CLOCK)}); createRealClock().startTimer(60000, () => {});`;
  const run = spawnSync(process.execPath, ['--input-type=module', '-e', program], { timeout: 10_000 });
  assert.equal(run.status, 0);
});
