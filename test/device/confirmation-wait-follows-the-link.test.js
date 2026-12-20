import test from 'node:test';
import assert from 'node:assert/strict';
import { createDeviceLink } from '../../src/device/core/device-link.js';
import { createCappedLog } from '../../src/device/core/capped-log.js';
import { createProblemList } from '../../src/problems.js';
import { createFakeClock } from './fake-clock.js';
import { createPretendBoard, createPretendPorts } from './pretend-board.js';

const BOARD = '/dev/cu.usbmodem101';

async function connectedWithARoundTripOf(roundTripMs) {
  const clock = createFakeClock();
  const ports = createPretendPorts(clock);
  let logText = '';
  const log = createCappedLog({ clock, file: { bytesInTheFileNow: () => logText.length, append(text) { logText += text; }, startANewFile() { logText = ''; } } });
  const problems = createProblemList();
  const link = createDeviceLink({ serialPorts: ports.serialPorts, clock, log, problems, pressButton() {} });
  const board = ports.plugInBoard(BOARD, createPretendBoard(clock), { delayMs: roundTripMs / 2 });
  link.start();
  await clock.advance(2000);
  assert.equal(link.status().connected, true);
  return { clock, ports, link, board, problems, logText: () => logText };
}

function aPicture(number) {
  const pixels = new Uint8Array(1024);
  pixels[0] = number % 256;
  pixels[1] = Math.floor(number / 256);
  return pixels;
}

async function drawPictures(setup, from, count, apartMs) {
  for (let number = from; number < from + count; number += 1) {
    setup.link.draw(aPicture(number));
    await setup.clock.advance(apartMs);
  }
}

test('a board that confirms after 20 ms keeps the wait at 300 ms', async () => {
  const setup = await connectedWithARoundTripOf(20);
  await drawPictures(setup, 1, 10, 500);
  const counters = setup.link.counters();
  assert.equal(counters.confirmationWaitMs, 300);
  assert.ok(counters.smoothedRoundTripMs >= 15 && counters.smoothedRoundTripMs <= 25, `smoothed ${counters.smoothedRoundTripMs} ms`);
  assert.equal(counters.missedConfirmations, 0);
  setup.link.stop();
});

test('a board that confirms after 600 ms makes the wait rise to about 1200 ms, and then nothing is missed', async () => {
  const setup = await connectedWithARoundTripOf(600);
  await drawPictures(setup, 1, 3, 2500);
  const warm = setup.link.counters();
  assert.ok(warm.confirmationWaitMs >= 1100 && warm.confirmationWaitMs <= 1300, `wait ${warm.confirmationWaitMs} ms`);
  await drawPictures(setup, 4, 10, 2500);
  const after = setup.link.counters();
  assert.equal(after.missedConfirmations, warm.missedConfirmations);
  assert.equal(after.picturesSent - warm.picturesSent, 10, 'each picture sent once');
  assert.equal(after.picturesConfirmed - warm.picturesConfirmed, 10);
  assert.deepEqual(setup.problems.list(), []);
  setup.link.stop();
});

test('a board that speeds up again brings the wait back down to 300 ms', async () => {
  const setup = await connectedWithARoundTripOf(600);
  await drawPictures(setup, 1, 4, 2500);
  assert.ok(setup.link.counters().confirmationWaitMs > 1000);
  setup.ports.plug(BOARD).delayMs = 10;
  await drawPictures(setup, 5, 12, 500);
  assert.equal(setup.link.counters().confirmationWaitMs, 300);
  setup.link.stop();
});

test('a slow board never pushes the wait past 2000 ms', async () => {
  const setup = await connectedWithARoundTripOf(20);
  setup.ports.plug(BOARD).delayMs = 900;
  await drawPictures(setup, 1, 8, 6000);
  assert.equal(setup.link.counters().confirmationWaitMs, 2000);
  setup.link.stop();
});

test('a board that never confirms keeps the 2-second resend and reports the problem once', async () => {
  const setup = await connectedWithARoundTripOf(20);
  setup.board.confirmsPictures = false;
  setup.link.draw(aPicture(1));
  await setup.clock.advance(1000);
  const before = setup.board.framesHeard.PICTURE;
  await setup.clock.advance(10_000);
  const resent = setup.board.framesHeard.PICTURE - before;
  assert.ok(resent >= 4 && resent <= 6, `sent again ${resent} times in 10 seconds`);
  assert.equal(setup.link.counters().confirmationWaitMs, 300);
  assert.equal(setup.problems.list().length, 1);
  assert.equal(setup.logText().match(/pictures-not-confirmed/g).length, 1);
  setup.link.stop();
});

test('a reconnect starts the wait at 300 ms again', async () => {
  const setup = await connectedWithARoundTripOf(600);
  await drawPictures(setup, 1, 4, 2500);
  assert.ok(setup.link.counters().confirmationWaitMs > 1000);
  setup.ports.unplug(BOARD);
  await setup.clock.advance(5000);
  setup.ports.plugBackIn(BOARD);
  await setup.clock.advance(2000);
  assert.equal(setup.link.status().connected, true);
  assert.equal(setup.link.counters().confirmationWaitMs, 300);
  assert.equal(setup.link.counters().smoothedRoundTripMs, null);
  setup.link.stop();
});
