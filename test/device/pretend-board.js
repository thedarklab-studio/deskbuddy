// Serial ports in memory for the device tests, with the shape of
// src/device/ports/serial-ports.js, and a board on them that behaves like the
// firmware (device/firmware/core/buddy.c): it powers on with a 0x00 and an unasked
// I_AM, which reach the link only if the port is open. Everything runs on the fake clock:
// bytes take DELIVERY_MS to cross the cable, each way.
import { cobsDecode, crc16, frameOf, pictureByteCount, TYPE_THE_BOARD_SENDS, TYPE_THE_PROGRAM_SENDS } from '../../src/device/core/message-format.js';

const DELIVERY_MS = 1;
const GOES_IDLE_AFTER_SILENCE_MS = 5000;
const LONGEST_ENCODED = 1105;
const littleEndian = (value, size) => Array.from({ length: size }, (_, index) => Math.floor(value / 256 ** index) % 256);
const readLittleEndian = (bytes, at, size) => [...bytes.subarray(at, at + size)].reduce((value, byte, index) => value + byte * 256 ** index, 0);

/** The body of a good frame from the program, or null. */
function bodyOf(encoded) {
  const body = cobsDecode(encoded);
  if (body === null || body.length < 3) return null;
  const crc = readLittleEndian(body, body.length - 2, 2);
  return crc16(body.subarray(0, body.length - 2)) === crc ? body.subarray(0, body.length - 2) : null;
}

/** A board like the firmware. send(frame) is how it talks back; the ports give it one while it is plugged in. */
export function createPretendBoard(clock, { width = 128, height = 64, chip = 1, restartReason = 1, logEntries = [{ at_seconds: 0, code: 1, detail: 0 }] } = {}) {
  const board = {
    width, height, chip, restartReason, logEntries,
    send: () => {},
    picture: null,
    picturesShown: 0,
    framesHeard: { WHO_ARE_YOU: 0, PICTURE: 0, STILL_HERE: 0, SEND_LOG: 0, SET_SCREEN_CHIP: 0 },
    silent: false,
    ignoresTheNextPicture: false,
    confirmsPictures: true,
    poweredOnAt: clock.now(),
    damagedFramesHeard: 0,
  };
  let frame = [];
  let stopGoingIdle = () => {};

  const secondsSinceStart = () => Math.floor((clock.now() - board.poweredOnAt) / 1000);
  const answer = (type, payload) => { if (!board.silent) board.send(frameOf(type, payload)); };

  function goIdleLater() {
    stopGoingIdle();
    stopGoingIdle = clock.startTimer(GOES_IDLE_AFTER_SILENCE_MS, () => {
      board.picture = null;
      answer(TYPE_THE_BOARD_SENDS.WENT_IDLE);
    });
  }

  function iAm() {
    answer(TYPE_THE_BOARD_SENDS.I_AM, [1, 0, 1, 0, ...littleEndian(board.width, 2), ...littleEndian(board.height, 2), board.chip, ...littleEndian(1100, 2)]);
  }

  function takePicture(payload) {
    const pictureWidth = readLittleEndian(payload, 0, 2);
    const pictureHeight = readLittleEndian(payload, 2, 2);
    const pixels = payload.subarray(4);
    if (pixels.length !== pictureByteCount(pictureWidth, pictureHeight) || pictureWidth !== board.width || pictureHeight !== board.height) return;
    if (!board.confirmsPictures) return;
    if (board.ignoresTheNextPicture) {
      board.ignoresTheNextPicture = false;
      return;
    }
    board.picture = Uint8Array.from(pixels);
    board.picturesShown += 1;
    answer(TYPE_THE_BOARD_SENDS.SHOWING, littleEndian(crc16(board.picture), 2));
  }

  function act(body) {
    const type = body[0];
    const name = Object.keys(TYPE_THE_PROGRAM_SENDS).find((key) => TYPE_THE_PROGRAM_SENDS[key] === type);
    if (!name) return;
    board.framesHeard[name] += 1;
    if (board.silent) return;
    goIdleLater();
    if (name === 'WHO_ARE_YOU') iAm();
    if (name === 'STILL_HERE') answer(TYPE_THE_BOARD_SENDS.STILL_HERE_TOO, littleEndian(secondsSinceStart(), 4));
    if (name === 'SEND_LOG') {
      const entries = board.logEntries.flatMap((entry) => [...littleEndian(entry.at_seconds, 4), entry.code, ...littleEndian(entry.detail, 2)]);
      answer(TYPE_THE_BOARD_SENDS.LOG, [board.restartReason, ...littleEndian(secondsSinceStart(), 4), board.logEntries.length, ...entries]);
    }
    if (name === 'PICTURE') takePicture(body.subarray(1));
    if (name === 'SET_SCREEN_CHIP') {
      board.chip = body[1];
      iAm();
    }
  }

  board.hear = (bytes) => {
    for (const byte of bytes) {
      if (byte !== 0) {
        if (frame.length < LONGEST_ENCODED) frame.push(byte);
        continue;
      }
      const body = frame.length ? bodyOf(Uint8Array.from(frame)) : null;
      if (frame.length && !body) board.damagedFramesHeard += 1;
      if (body) act(body);
      frame = [];
    }
  };
  board.pressTheButton = (heldMilliseconds) => answer(TYPE_THE_BOARD_SENDS.BUTTON, littleEndian(heldMilliseconds, 4));
  board.powerOff = () => {
    stopGoingIdle();
    frame = [];
  };
  board.powerOn = ({ restartReason: reason = 1 } = {}) => {
    stopGoingIdle();
    frame = [];
    board.picture = null;
    board.poweredOnAt = clock.now();
    board.restartReason = reason;
    if (board.silent) return;
    board.send([0]);
    iAm();
  };
  board.bytesKept = () => frame.length;
  return board;
}

/** Something on a serial port that is not the board: it answers anything with a line of text. */
function createSomethingThatAnswersWithText() {
  const thing = { send: () => {} };
  thing.hear = () => thing.send(new TextEncoder().encode('OK, ready.\r\n'));
  return thing;
}

/**
 * The serial ports. Plug things in by path and pull them out again.
 * serialPorts is what the link is given.
 */
export function createPretendPorts(clock, { random = Math.random } = {}) {
  const plugs = new Map();
  const traffic = { mostPicturesInFlight: 0, picturesWritten: 0, showingsArrived: 0, opens: 0 };

  function connect(plug, tellTheLink) {
    const connection = { open: true };
    plug.connection = connection;
    const reachesTheLink = (bytes) => clock.startTimer(plug.delayMs, () => {
      if (!connection.open) return;
      if (bytes[0] !== 0 && cobsDecode(bytes.subarray(0, -1))?.[0] === TYPE_THE_BOARD_SENDS.SHOWING) traffic.showingsArrived += 1;
      tellTheLink.bytesArrived(bytes);
    });
    plug.thing.send = (frame) => {
      if (!connection.open) return;
      const bytes = Uint8Array.from(frame);
      if (plug.corruptsOneByteIn > 0 && random() * plug.corruptsOneByteIn < bytes.length) bytes[Math.floor(random() * bytes.length)] ^= 0x5a;
      reachesTheLink(bytes);
    };
    connection.portClosed = (why) => {
      if (!connection.open) return;
      connection.open = false;
      clock.startTimer(0, () => tellTheLink.portClosed(why));
    };
    return {
      write(bytes) {
        if (!connection.open || plug.full) return false;
        const copy = Uint8Array.from(bytes);
        if (cobsDecode(copy.subarray(copy.indexOf(0) === 0 ? 1 : 0, -1))?.[0] === TYPE_THE_PROGRAM_SENDS.PICTURE) {
          traffic.picturesWritten += 1;
          traffic.mostPicturesInFlight = Math.max(traffic.mostPicturesInFlight, traffic.picturesWritten - traffic.showingsArrived);
        }
        clock.startTimer(plug.delayMs, () => { if (connection.open) plug.thing.hear(copy); });
        return true;
      },
      close() { connection.open = false; },
    };
  }

  const plugIn = (path, thing, options = {}) => {
    plugs.set(path, { thing, plugged: true, opens: options.opens ?? true, delayMs: options.delayMs ?? DELIVERY_MS, corruptsOneByteIn: 0, full: false, connection: null });
    return thing;
  };

  return {
    serialPorts: {
      listPortsThatMightBeTheBoard: () => [...plugs].filter(([, plug]) => plug.plugged).map(([path]) => path),
      openPort(path, tellTheLink) {
        const plug = plugs.get(path);
        traffic.opens += 1;
        if (!plug?.plugged || !plug.opens) return Promise.reject(new Error(`cannot open ${path}`));
        return Promise.resolve(connect(plug, tellTheLink));
      },
    },
    traffic,
    plugInBoard: (path, board, options) => plugIn(path, board, options),
    plugInSomethingThatAnswersWithText: (path) => plugIn(path, createSomethingThatAnswersWithText()),
    plugInSomethingThatCannotBeOpened: (path) => plugIn(path, { hear() {} }, { opens: false }),
    plug: (path) => plugs.get(path),
    isOpen: (path) => Boolean(plugs.get(path)?.connection?.open),
    unplug(path) {
      const plug = plugs.get(path);
      plug.plugged = false;
      plug.thing.powerOff?.();
      plug.connection?.portClosed('closed');
    },
    plugBackIn(path, { restartReason = 1 } = {}) {
      const plug = plugs.get(path);
      plug.plugged = true;
      plug.thing.powerOn?.({ restartReason });
    },
  };
}
