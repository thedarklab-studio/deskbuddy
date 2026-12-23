import test from 'node:test';
import assert from 'node:assert/strict';
import { createDeviceLink, NO_DEVICE_TEXT } from '../../src/device/core/device-link.js';
import { createCappedLog } from '../../src/device/core/capped-log.js';
import { frameOf, TYPE_THE_BOARD_SENDS } from '../../src/device/core/message-format.js';
import { createProblemList } from '../../src/problems.js';
import { createFakeClock } from './fake-clock.js';
import { createPretendBoard, createPretendPorts } from './pretend-board.js';

const BOARD = '/dev/cu.usbmodem101';

/** The same clock, counting the timers the link itself has waiting. */
function countTheLinksTimers(clock) {
  const waiting = new Set();
  return {
    ...clock,
    startTimer(milliseconds, doThis) {
      const timer = {};
      waiting.add(timer);
      const stop = clock.startTimer(milliseconds, () => { waiting.delete(timer); doThis(); });
      return () => { waiting.delete(timer); stop(); };
    },
    timersWaiting: () => waiting.size,
  };
}

function aPicture(number) {
  const pixels = new Uint8Array(1024);
  pixels[0] = number % 256;
  pixels[1] = Math.floor(number / 256) % 256;
  pixels[1023] = 0x80;
  return pixels;
}

function setUp({ random } = {}) {
  const clock = createFakeClock();
  const ports = createPretendPorts(clock, { random });
  let logText = '';
  const log = createCappedLog({ clock, file: { bytesInTheFileNow: () => logText.length, append(text) { logText += text; }, startANewFile() { logText = ''; } } });
  const problems = createProblemList();
  const pressed = [];
  const statuses = [];
  const linkClock = countTheLinksTimers(clock);
  const link = createDeviceLink({
    serialPorts: ports.serialPorts, clock: linkClock, log, problems,
    pressButton: (heldSeconds) => pressed.push(heldSeconds),
    whenStatusChanges: (status) => statuses.push(status),
  });
  return { clock, ports, link, problems, pressed, statuses, linkClock, logText: () => logText };
}

async function connectedToABoard(options = {}) {
  const setup = setUp(options);
  const board = setup.ports.plugInBoard(BOARD, createPretendBoard(setup.clock, options.board));
  setup.link.start();
  await setup.clock.advance(1000);
  assert.equal(setup.link.status().connected, true, 'connected to the board');
  return { ...setup, board };
}

function seededRandom(seed) {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

test('with nothing plugged in the link says no device was found', async () => {
  const { clock, link } = setUp();
  link.start();
  await clock.advance(5000);
  assert.deepEqual(link.status(), { connected: false, text: NO_DEVICE_TEXT });
  assert.equal(NO_DEVICE_TEXT, 'No device found. Is the USB cable plugged in?');
  link.stop();
});

test('the link finds the board among a port that cannot be opened and one that answers with text', async () => {
  const { clock, ports, link, statuses, logText } = setUp();
  ports.plugInSomethingThatCannotBeOpened('/dev/cu.usbmodem1');
  ports.plugInSomethingThatAnswersWithText('/dev/cu.usbmodem2');
  ports.plugInBoard('/dev/cu.usbmodem3', createPretendBoard(clock));
  link.start();
  await clock.advance(3000);
  assert.deepEqual(link.status(), { connected: true, text: 'Connected to your tictac buddy on /dev/cu.usbmodem3' });
  assert.deepEqual(statuses, [{ connected: true, text: 'Connected to your tictac buddy on /dev/cu.usbmodem3' }]);
  assert.equal(ports.isOpen('/dev/cu.usbmodem2'), false, 'the port that answered with text is closed again');
  assert.match(logText(), /not-the-board {2}port=\/dev\/cu\.usbmodem1 why=cannot-open/);
  assert.match(logText(), /not-the-board {2}port=\/dev\/cu\.usbmodem2 why=no-answer/);
  assert.match(logText(), /found {2}port=\/dev\/cu\.usbmodem3 width=128 height=64 chip=SSD1306 firmware=0\.1\.0/);
  link.stop();
});

test('a port that is not the board is tried again only after 30 seconds', async () => {
  const { clock, ports, link } = setUp();
  ports.plugInSomethingThatAnswersWithText('/dev/cu.usbmodem2');
  link.start();
  await clock.advance(2500);
  assert.equal(ports.traffic.opens, 3, 'three tries in a row, one a second');
  await clock.advance(29_000);
  assert.equal(ports.traffic.opens, 3);
  await clock.advance(2000);
  assert.equal(ports.traffic.opens, 4);
  await clock.advance(29_000);
  assert.equal(ports.traffic.opens, 4, 'and then once every 30 seconds');
  await clock.advance(2000);
  assert.equal(ports.traffic.opens, 5);
  link.stop();
});

test('a picture drawn before the board is found is sent when it connects, and the board confirms it', async () => {
  const setup = setUp();
  const board = setup.ports.plugInBoard(BOARD, createPretendBoard(setup.clock));
  setup.link.draw(aPicture(7), { face: 'idle' });
  setup.link.start();
  await setup.clock.advance(1000);
  assert.deepEqual(board.picture, aPicture(7));
  assert.equal(setup.link.counters().picturesSent, 1);
  assert.equal(setup.link.counters().picturesConfirmed, 1);
  setup.link.stop();
});

test('under a burst of 100 pictures the newest ends on the board, with at most one in flight', async () => {
  const { clock, ports, link, board } = await connectedToABoard();
  for (let number = 0; number < 100; number += 1) link.draw(aPicture(number));
  await clock.advance(500);
  assert.deepEqual(board.picture, aPicture(99));
  for (let number = 100; number < 200; number += 1) {
    link.draw(aPicture(number));
    await clock.advance(1);
  }
  await clock.advance(500);
  assert.deepEqual(board.picture, aPicture(199));
  assert.equal(ports.traffic.mostPicturesInFlight, 1);
  assert.ok(link.counters().picturesSent < 200, `sent ${link.counters().picturesSent} of 200`);
  assert.equal(link.counters().missedConfirmations, 0);
  link.stop();
});

test('a picture the board never confirms is sent again after 300 ms and counted as missed', async () => {
  const { clock, link, board } = await connectedToABoard();
  board.ignoresTheNextPicture = true;
  link.draw(aPicture(1));
  await clock.advance(250);
  assert.equal(board.picture, null);
  await clock.advance(200);
  assert.deepEqual(board.picture, aPicture(1));
  assert.equal(link.counters().missedConfirmations, 1);
  assert.equal(link.counters().picturesConfirmed, 1);
  link.stop();
});

test('a write the port refuses because it is full is dropped, and the picture still arrives once it has room', async () => {
  const { clock, ports, link, board } = await connectedToABoard();
  ports.plug(BOARD).full = true;
  link.draw(aPicture(3));
  await clock.advance(1000);
  assert.equal(board.picture, null);
  ports.plug(BOARD).full = false;
  await clock.advance(2500);
  assert.deepEqual(board.picture, aPicture(3));
  assert.equal(link.status().connected, true);
  link.stop();
});

test('unplugged with a picture in flight and plugged back in, the link reconnects and shows the picture again', async () => {
  const { clock, ports, link, board, statuses, logText } = await connectedToABoard();
  link.draw(aPicture(5));
  ports.unplug(BOARD);
  await clock.advance(2000);
  assert.deepEqual(link.status(), { connected: false, text: NO_DEVICE_TEXT });
  assert.equal(board.picture, null);
  ports.plugBackIn(BOARD);
  await clock.advance(1500);
  assert.equal(link.status().connected, true);
  assert.deepEqual(board.picture, aPicture(5));
  assert.equal(link.counters().reconnects, 1);
  assert.deepEqual(statuses.map((status) => status.connected), [true, false, true]);
  assert.match(logText(), /lost {2}port=\/dev\/cu\.usbmodem101 why=closed/);
  link.stop();
});

test('a board that says nothing for 3 seconds is let go, and found again once it answers', async () => {
  const { clock, link, board, logText } = await connectedToABoard();
  board.silent = true;
  await clock.advance(2500);
  assert.equal(link.status().connected, true);
  await clock.advance(1600);
  assert.equal(link.status().connected, false);
  assert.match(logText(), /lost {2}port=\/dev\/cu\.usbmodem101 why=silent/);
  board.silent = false;
  await clock.advance(31_000);
  assert.equal(link.status().connected, true);
  assert.equal(link.counters().reconnects, 1);
  link.stop();
});

test('when the board goes idle the link sends the current picture again', async () => {
  const { clock, link, board } = await connectedToABoard();
  link.draw(aPicture(9));
  await clock.advance(100);
  board.picture = null;
  board.send(frameOf(TYPE_THE_BOARD_SENDS.WENT_IDLE));
  await clock.advance(100);
  assert.deepEqual(board.picture, aPicture(9));
  assert.equal(board.picturesShown, 2);
  link.stop();
});

test('after the board restarts with its port still open, the link sends the picture and asks for the log again', async () => {
  const { clock, link, board, logText } = await connectedToABoard();
  link.draw(aPicture(4));
  await clock.advance(5000);
  board.powerOn({ restartReason: 2 });
  await clock.advance(2000);
  assert.deepEqual(board.picture, aPicture(4));
  assert.equal(board.framesHeard.SEND_LOG, 2);
  assert.match(logText(), /board-restarted {2}port=\/dev\/cu\.usbmodem101/);
  assert.match(logText(), /board-started {2}reason=watchdog/);
  link.stop();
});

test('a button press on the board reaches pressButton with how many seconds it was held', async () => {
  const { clock, link, board, pressed } = await connectedToABoard();
  board.pressTheButton(1500);
  board.pressTheButton(40);
  await clock.advance(10);
  assert.deepEqual(pressed, [1.5, 0.04]);
  link.stop();
});

test('with two boards plugged in, the link uses one and stays with it', async () => {
  const setup = setUp();
  const first = setup.ports.plugInBoard('/dev/cu.usbmodem1', createPretendBoard(setup.clock));
  const second = setup.ports.plugInBoard('/dev/cu.usbmodem2', createPretendBoard(setup.clock));
  setup.link.start();
  for (let second_ = 0; second_ < 120; second_ += 1) {
    setup.link.draw(aPicture(second_));
    await setup.clock.advance(1000);
    assert.equal(setup.link.status().text, 'Connected to your tictac buddy on /dev/cu.usbmodem1');
  }
  assert.deepEqual(first.picture, aPicture(119));
  assert.equal(second.framesHeard.WHO_ARE_YOU, 0);
  assert.equal(second.framesHeard.PICTURE, 0);
  setup.link.stop();
});

test('a board whose screen is not 128 x 64 gets no pictures, and one problem says why', async () => {
  const { clock, ports, link, board, problems, logText } = await connectedToABoard({ board: { width: 128, height: 32 } });
  link.draw(aPicture(1));
  await clock.advance(3000);
  assert.equal(board.framesHeard.PICTURE, 0);
  assert.equal(link.status().connected, true);
  assert.equal(problems.list().length, 1);
  assert.match(problems.list()[0].text, /128 x 32/);
  assert.match(problems.list()[0].text, /128 x 64/);
  assert.match(logText(), /wrong-screen-size {2}port=\/dev\/cu\.usbmodem101 width=128 height=32/);
  ports.unplug(BOARD);
  await clock.advance(100);
  assert.deepEqual(problems.list(), []);
  link.stop();
});

test('damaged frames from the board are counted and skipped, and the link carries on', async () => {
  const { clock, ports, link, board, pressed } = await connectedToABoard({ random: seededRandom(3) });
  ports.plug(BOARD).corruptsOneByteIn = 1;
  await clock.advance(1000);
  ports.plug(BOARD).corruptsOneByteIn = 0;
  const broken = frameOf(TYPE_THE_BOARD_SENDS.STILL_HERE_TOO, [1, 0, 0, 0]);
  broken[2] ^= 0xff;
  board.send(broken);
  await clock.advance(1000);
  assert.ok(link.counters().damagedFrames >= 2, `${link.counters().damagedFrames} damaged frames`);
  assert.equal(link.status().connected, true);
  board.pressTheButton(100);
  link.draw(aPicture(2));
  await clock.advance(500);
  assert.deepEqual(pressed, [0.1]);
  assert.deepEqual(board.picture, aPicture(2));
  link.stop();
});

test('the board\'s log entries are written to the log when it connects', async () => {
  const setup = setUp();
  setup.ports.plugInBoard(BOARD, createPretendBoard(setup.clock, {
    restartReason: 2,
    logEntries: [{ at_seconds: 12, code: 5, detail: 1023 }, { at_seconds: 3590, code: 6, detail: 5 }, { at_seconds: 3600, code: 99, detail: 0 }],
  }));
  setup.link.start();
  await setup.clock.advance(1000);
  const text = setup.logText();
  assert.match(text, /board-started {2}reason=watchdog seconds-since-start=0/);
  assert.match(text, /board-log {2}at=12 code=wrong-picture-size detail=1023/);
  assert.match(text, /board-log {2}at=3590 code=went-idle-after-silence detail=5/);
  assert.match(text, /board-log {2}at=3600 code=99 detail=0/);
  setup.link.stop();
});

test('stop closes the port and leaves no timer: connected, looking, or just after it starts', async () => {
  const connected = await connectedToABoard();
  connected.link.draw(aPicture(1));
  connected.link.stop();
  assert.equal(connected.linkClock.timersWaiting(), 0);
  assert.equal(connected.ports.isOpen(BOARD), false);
  assert.deepEqual(connected.link.status(), { connected: false, text: NO_DEVICE_TEXT });

  const looking = setUp();
  looking.link.start();
  await looking.clock.advance(2500);
  looking.link.stop();
  assert.equal(looking.linkClock.timersWaiting(), 0);

  const justStarted = setUp();
  justStarted.ports.plugInBoard(BOARD, createPretendBoard(justStarted.clock));
  justStarted.link.start();
  justStarted.link.stop();
  await justStarted.clock.advance(5000);
  assert.equal(justStarted.linkClock.timersWaiting(), 0);
  assert.equal(justStarted.ports.isOpen(BOARD), false);
});

test('a simulated day of unplugs, damage and silences ends connected, with the newest picture and nothing grown', async () => {
  const random = seededRandom(20261220);
  const { clock, ports, link, board, linkClock } = await connectedToABoard({ random });
  ports.plugInSomethingThatAnswersWithText('/dev/cu.usbmodem9');
  const DAY_MS = 24 * 60 * 60 * 1000;
  const startedAt = clock.now();
  let pictureNumber = 0;
  let mostHeld = { portsRemembered: 0, bytesWaitingInTheReader: 0 };
  while (clock.now() - startedAt < DAY_MS - 120_000) {
    const what = random();
    if (what < 0.02) {
      ports.unplug(BOARD);
      await clock.advance(1000 + random() * 20_000);
      ports.plugBackIn(BOARD, { restartReason: 1 });
    } else if (what < 0.04) {
      ports.plug(BOARD).corruptsOneByteIn = 50;
      await clock.advance(random() * 5000);
      ports.plug(BOARD).corruptsOneByteIn = 0;
    } else if (what < 0.05) {
      board.silent = true;
      await clock.advance(random() * 10_000);
      board.silent = false;
    } else if (what < 0.06) {
      board.pressTheButton(Math.floor(random() * 4000));
    } else {
      pictureNumber += 1;
      link.draw(aPicture(pictureNumber));
    }
    await clock.advance(random() * 10_000);
    const held = link.whatItHolds();
    mostHeld = {
      portsRemembered: Math.max(mostHeld.portsRemembered, held.portsRemembered),
      bytesWaitingInTheReader: Math.max(mostHeld.bytesWaitingInTheReader, held.bytesWaitingInTheReader),
    };
    assert.ok(linkClock.timersWaiting() <= 3, `the link has ${linkClock.timersWaiting()} timers waiting`);
  }
  pictureNumber += 1;
  link.draw(aPicture(pictureNumber));
  await clock.advance(60_000);
  assert.equal(link.status().connected, true);
  assert.deepEqual(board.picture, aPicture(pictureNumber));
  assert.ok(link.counters().reconnects > 10, `${link.counters().reconnects} reconnects`);
  assert.ok(link.counters().damagedFrames > 10, `${link.counters().damagedFrames} damaged frames`);
  assert.ok(mostHeld.portsRemembered <= 2, `remembered ${mostHeld.portsRemembered} ports`);
  assert.ok(mostHeld.bytesWaitingInTheReader <= 1105);
  assert.ok(board.bytesKept() <= 1105);
  link.stop();
});
