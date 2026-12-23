import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createLogFile } from '../../src/device/adapters/log-file.js';
import { createCappedLog, MOST_BYTES_IN_ONE_FILE } from '../../src/device/core/capped-log.js';
import { createFakeClock } from './fake-clock.js';

function inAFreshFolder(doThis) {
  const folder = mkdtempSync(join(tmpdir(), 'tictac-buddy-log-'));
  try {
    return doThis(folder);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

test('the log file goes in logs/ and starts again past 1 MB, so the two files stay under 2 MB with the newest lines kept', () => inAFreshFolder((root) => {
  const folder = join(root, 'logs');
  const log = createCappedLog({ clock: createFakeClock(), file: createLogFile({ folder, whenItCannotWrite: () => assert.fail('it could write') }) });
  let number = 0;
  for (; number < 70_000; number += 1) log.write('board-log', { at: number, code: 'started', detail: number });
  assert.deepEqual(readdirSync(folder).sort(), ['tictac-buddy.log', 'tictac-buddy.log.1']);
  const current = statSync(join(folder, 'tictac-buddy.log')).size;
  const before = statSync(join(folder, 'tictac-buddy.log.1')).size;
  assert.ok(current <= MOST_BYTES_IN_ONE_FILE && before <= MOST_BYTES_IN_ONE_FILE);
  assert.ok(current + before <= 2 * MOST_BYTES_IN_ONE_FILE);
  assert.ok(readFileSync(join(folder, 'tictac-buddy.log'), 'utf8').endsWith(`at=${number - 1} code=started detail=${number - 1}\n`));
}));

test('a log opened again carries on in the same file, counting what is already in it', () => inAFreshFolder((root) => {
  const folder = join(root, 'logs');
  const clock = createFakeClock();
  createCappedLog({ clock, file: createLogFile({ folder, whenItCannotWrite() {} }) }).write('found', { port: '/dev/ttyACM0' });
  createCappedLog({ clock, file: createLogFile({ folder, whenItCannotWrite() {} }) }).write('lost', { port: '/dev/ttyACM0' });
  assert.equal(readFileSync(join(folder, 'tictac-buddy.log'), 'utf8').split('\n').length, 3);
}));

test('a log that cannot be written never throws, and says so once', () => inAFreshFolder((root) => {
  writeFileSync(join(root, 'logs'), 'a file where the folder should be');
  const told = [];
  const file = createLogFile({ folder: join(root, 'logs'), whenItCannotWrite: (code) => told.push(code) });
  const log = createCappedLog({ clock: createFakeClock(), file });
  for (let number = 0; number < 20; number += 1) log.write('found', { port: `/dev/ttyACM${number}` });
  file.startANewFile();
  assert.equal(told.length, 1);
  assert.match(told[0], /^E[A-Z]+$/);
}));
