import test from 'node:test';
import assert from 'node:assert/strict';
import { createDeviceLink } from '../../src/device/core/device-link.js';
import { createCappedLog } from '../../src/device/core/capped-log.js';
import { cobsDecode, TYPE_THE_BOARD_SENDS } from '../../src/device/core/message-format.js';
import { createProblemList } from '../../src/problems.js';
import { createFakeClock } from './fake-clock.js';
import { createPretendBoard, createPretendPorts } from './pretend-board.js';

const BOARD = '/dev/cu.usbmodem101';

function setUp() {
  const clock = createFakeClock();
  const ports = createPretendPorts(clock);
  let logText = '';
  const log = createCappedLog({ clock, file: { bytesInTheFileNow: () => logText.length, append(text) { logText += text; }, startANewFile() { logText = ''; } } });
  const link = createDeviceLink({ serialPorts: ports.serialPorts, clock, log, problems: createProblemList(), pressButton() {} });
  return { clock, ports, link, logText: () => logText };
}

async function connectedWithAPicture() {
  const setup = setUp();
  const board = setup.ports.plugInBoard(BOARD, createPretendBoard(setup.clock));
  setup.link.start();
  await setup.clock.advance(1000);
  assert.equal(setup.link.status().connected, true);
  setup.link.draw(aPicture(7));
  await setup.clock.advance(100);
  assert.deepEqual(board.picture, aPicture(7));
  return { ...setup, board };
}

function aPicture(number) {
  const pixels = new Uint8Array(1024);
  pixels[0] = number;
  return pixels;
}

const restartsLogged = (logText) => (logText.match(/board-restarted/g) ?? []).length;

test('the pretend board sends a zero and then an unasked I_AM when it powers on', () => {
  const clock = createFakeClock();
  const board = createPretendBoard(clock, { chip: 2 });
  const sent = [];
  board.send = (frame) => sent.push(Uint8Array.from(frame));
  board.powerOn();
  assert.deepEqual([...sent[0]], [0]);
  const body = cobsDecode(sent[1].subarray(0, -1));
  assert.equal(body[0], TYPE_THE_BOARD_SENDS.I_AM);
  assert.equal(body[9], 2);
  assert.equal(sent.length, 2);
});

test('a board that restarts twice within a second on an open port has its picture back within about a second', async () => {
  const { clock, link, board, logText } = await connectedWithAPicture();
  await clock.advance(3000);
  board.powerOn({ restartReason: 2 });
  await clock.advance(400);
  board.powerOn({ restartReason: 2 });
  assert.equal(board.picture, null);
  await clock.advance(1000);
  assert.deepEqual(board.picture, aPicture(7));
  assert.equal(restartsLogged(logText()), 2);
  assert.equal(board.framesHeard.SEND_LOG, 3);
  link.stop();
});

test('a restart told by I_AM is not told again by the seconds going down', async () => {
  const { clock, link, board, logText } = await connectedWithAPicture();
  await clock.advance(10_000);
  board.powerOn({ restartReason: 2 });
  await clock.advance(5000);
  assert.equal(restartsLogged(logText()), 1);
  assert.deepEqual(board.picture, aPicture(7));
  link.stop();
});

test('an unasked I_AM while the link waits for its answer counts as the answer', async () => {
  const { clock, ports, link, logText } = setUp();
  const board = ports.plugInBoard(BOARD, createPretendBoard(clock));
  board.silent = true;
  link.start();
  await clock.advance(100);
  assert.equal(board.framesHeard.WHO_ARE_YOU, 1);
  board.silent = false;
  board.powerOn();
  await clock.advance(10);
  assert.equal(link.status().connected, true);
  assert.equal(restartsLogged(logText()), 0);
  link.stop();
});

test('the answer to WHO_ARE_YOU arriving after the announcement is not taken for a restart', async () => {
  const { clock, ports, link, logText } = setUp();
  const board = ports.plugInBoard(BOARD, createPretendBoard(clock), { delayMs: 50 });
  link.start();
  await clock.advance(10);
  board.powerOn();
  await clock.advance(2000);
  assert.equal(link.status().connected, true);
  assert.equal(board.framesHeard.WHO_ARE_YOU, 1);
  assert.equal(restartsLogged(logText()), 0);
  link.stop();
});

test('a board that is simply plugged in and answers once is never taken for restarted', async () => {
  const { clock, link, logText } = await connectedWithAPicture();
  await clock.advance(20_000);
  assert.equal(restartsLogged(logText()), 0);
  link.stop();
});
