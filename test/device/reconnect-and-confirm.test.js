import test from 'node:test';
import assert from 'node:assert/strict';
import { createDeviceLink } from '../../src/device/core/device-link.js';
import { createCappedLog } from '../../src/device/core/capped-log.js';
import { createProblemList } from '../../src/problems.js';
import { createFakeClock } from './fake-clock.js';
import { createPretendBoard, createPretendPorts } from './pretend-board.js';

const BOARD = '/dev/cu.usbmodem101';

function setUp() {
  const clock = createFakeClock();
  const ports = createPretendPorts(clock);
  let logText = '';
  const log = createCappedLog({ clock, file: { bytesInTheFileNow: () => logText.length, append(text) { logText += text; }, startANewFile() { logText = ''; } } });
  const problems = createProblemList();
  const link = createDeviceLink({ serialPorts: ports.serialPorts, clock, log, problems, pressButton() {} });
  return { clock, ports, link, problems, logText: () => logText };
}

async function connected() {
  const setup = setUp();
  const board = setup.ports.plugInBoard(BOARD, createPretendBoard(setup.clock));
  setup.link.start();
  await setup.clock.advance(1000);
  assert.equal(setup.link.status().connected, true);
  return { ...setup, board };
}

function aPicture(number) {
  const pixels = new Uint8Array(1024);
  pixels[0] = number;
  return pixels;
}

test('a board that was connected, went silent and answers again is found within about 2 seconds', async () => {
  const { clock, link, board } = await connected();
  board.silent = true;
  await clock.advance(20_000);
  assert.equal(link.status().connected, false);
  board.silent = false;
  await clock.advance(2000);
  assert.equal(link.status().connected, true);
  link.stop();
});

test('a board unplugged for a minute is found within about 2 seconds of being plugged back in', async () => {
  const { clock, ports, link } = await connected();
  ports.unplug(BOARD);
  await clock.advance(60_000);
  ports.plugBackIn(BOARD);
  await clock.advance(2000);
  assert.equal(link.status().connected, true);
  link.stop();
});

test('a board that misses its first answers is not made to wait', async () => {
  const setup = setUp();
  setup.ports.plugInBoard(BOARD, createPretendBoard(setup.clock), { delayMs: 800 });
  setup.link.start();
  await setup.clock.advance(1800);
  assert.equal(setup.link.status().connected, false);
  setup.ports.plug(BOARD).delayMs = 1;
  await setup.clock.advance(700);
  assert.equal(setup.link.status().connected, true);
  setup.link.stop();
});

test('a port that goes away and comes back starts fresh, with no wait', async () => {
  const { clock, ports, link } = setUp();
  ports.plugInSomethingThatAnswersWithText(BOARD);
  link.start();
  await clock.advance(5000);
  ports.unplug(BOARD);
  await clock.advance(1000);
  ports.plugInBoard(BOARD, createPretendBoard(clock));
  await clock.advance(1500);
  assert.equal(link.status().connected, true);
  link.stop();
});

test('after 3 missed confirmations in a row the same picture is sent only every 2 seconds, with one problem and one log line', async () => {
  const { clock, link, board, problems, logText } = await connected();
  board.confirmsPictures = false;
  link.draw(aPicture(1));
  await clock.advance(1000);
  assert.equal(board.framesHeard.PICTURE, 3);
  assert.equal(problems.list().length, 1);
  assert.match(problems.list()[0].text, /not confirming/);
  const before = board.framesHeard.PICTURE;
  await clock.advance(10_000);
  const resent = board.framesHeard.PICTURE - before;
  assert.ok(resent >= 4 && resent <= 6, `sent again ${resent} times in 10 seconds`);
  assert.equal(logText().match(/pictures-not-confirmed/g).length, 1);
  link.stop();
});

test('a new picture is still sent at once while the board is not confirming, and a confirmation clears the problem', async () => {
  const { clock, link, board, problems, logText } = await connected();
  board.confirmsPictures = false;
  link.draw(aPicture(1));
  await clock.advance(1500);
  const before = board.framesHeard.PICTURE;
  link.draw(aPicture(2));
  await clock.advance(5);
  assert.equal(board.framesHeard.PICTURE, before + 1);
  board.confirmsPictures = true;
  await clock.advance(2500);
  assert.deepEqual(board.picture, aPicture(2));
  assert.deepEqual(problems.list(), []);
  board.confirmsPictures = false;
  link.draw(aPicture(3));
  await clock.advance(7000);
  assert.equal(logText().match(/pictures-not-confirmed/g).length, 2, 'a new stretch is logged again, after 3 waits that may each be up to 2 seconds');
  link.stop();
});
