import test from 'node:test';
import assert from 'node:assert/strict';
import { createCappedLog, LOG_KINDS, MOST_BYTES_IN_ONE_FILE } from '../../src/device/core/capped-log.js';
import { createFakeClock } from './fake-clock.js';

/** A log file in memory, with the shape of src/device/ports/log-file.js. */
function createFileInMemory() {
  const file = { current: '', previous: '', newFilesStarted: 0 };
  return {
    file,
    port: {
      bytesInTheFileNow: () => file.current.length,
      append(text) { file.current += text; },
      startANewFile() {
        file.previous = file.current;
        file.current = '';
        file.newFilesStarted += 1;
      },
    },
  };
}

function aLog() {
  const clock = createFakeClock();
  const { file, port } = createFileInMemory();
  return { clock, file, log: createCappedLog({ file: port, clock }) };
}

test('a line is the time, the kind and its details', () => {
  const { file, log } = aLog();
  log.write('found', { port: '/dev/cu.usbmodem101', width: 128, height: 64 });
  log.write('lost');
  assert.equal(file.current, '2026-12-20T10:00:00.000Z  found  port=/dev/cu.usbmodem101 width=128 height=64\n2026-12-20T10:00:00.000Z  lost\n');
});

test('a kind that is not on the fixed list is refused', () => {
  const { log } = aLog();
  assert.ok(LOG_KINDS.includes('found'));
  assert.throws(() => log.write('anything I like', {}), /kind/);
});

test('a detail that is not a number, a name or a port path is written as a question mark', () => {
  const { file, log } = aLog();
  log.write('problem', { about: 'script', script: 'has spaces in it', problem: 'line one\nline two', count: Number.NaN, size: 3 });
  assert.equal(file.current, '2026-12-20T10:00:00.000Z  problem  about=script script=? problem=? count=? size=3\n');
});

test('identical lines within a second are written once, with how many more came', async () => {
  const { clock, file, log } = aLog();
  for (let time = 0; time < 50; time += 1) log.write('lost', { port: '/dev/ttyACM0', why: 'silent' });
  await clock.advance(1500);
  log.write('lost', { port: '/dev/ttyACM0', why: 'silent' });
  const lines = file.current.trim().split('\n');
  assert.deepEqual(lines, [
    '2026-12-20T10:00:00.000Z  lost  port=/dev/ttyACM0 why=silent',
    '2026-12-20T10:00:01.500Z  lost  port=/dev/ttyACM0 why=silent  (49 more like this within a second)',
    '2026-12-20T10:00:01.500Z  lost  port=/dev/ttyACM0 why=silent',
  ]);
});

test('finish writes how many identical lines are still waiting to be counted', () => {
  const { file, log } = aLog();
  log.write('lost', { why: 'silent' });
  log.write('lost', { why: 'silent' });
  log.finish();
  log.finish();
  assert.deepEqual(file.current.trim().split('\n').map((line) => line.slice(26)), ['lost  why=silent', 'lost  why=silent  (1 more like this within a second)']);
});

test('the log starts a new file before it would pass 1 MB, so the two files never pass 2 MB together', () => {
  const { file, log } = aLog();
  let lastNumber = 0;
  for (let number = 0; file.newFilesStarted < 2 || number < 60_000; number += 1) {
    log.write('board-log', { at: number, code: 'went-idle-after-silence', detail: number });
    lastNumber = number;
    assert.ok(file.current.length <= MOST_BYTES_IN_ONE_FILE);
  }
  assert.ok(file.newFilesStarted >= 2);
  assert.ok(file.current.length + file.previous.length <= 2 * MOST_BYTES_IN_ONE_FILE);
  assert.ok(file.current.endsWith(`at=${lastNumber} code=went-idle-after-silence detail=${lastNumber}\n`), 'the newest line is kept');
  assert.ok(file.previous.length > MOST_BYTES_IN_ONE_FILE * 0.9, 'the file before is kept whole');
});

test('a log that finds its file already nearly full starts a new one first', () => {
  const clock = createFakeClock();
  const { file, port } = createFileInMemory();
  file.current = 'x'.repeat(MOST_BYTES_IN_ONE_FILE - 10);
  createCappedLog({ file: port, clock }).write('found', { port: '/dev/ttyACM0' });
  assert.equal(file.newFilesStarted, 1);
  assert.match(file.current, /found {2}port=\/dev\/ttyACM0\n$/);
});
