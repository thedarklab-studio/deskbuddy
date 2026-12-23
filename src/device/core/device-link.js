// The link to the board over USB: it looks for the board, keeps the newest
// picture on its screen, and lets go and looks again when the board is gone.
// It is one of the program's displays: draw(bytes) hands it each new picture.
// Time, the serial ports and the log all come in through its ports.
import { BOARD_LOG_CODE_NAMES, buildFrame, CHIP_NAMES, createFrameReader, crc16, FORMAT_VERSION, RESTART_REASON_NAMES } from './message-format.js';

export const NO_DEVICE_TEXT = 'No device found. Is the USB cable plugged in?';
const FACE_WIDTH = 128;
const FACE_HEIGHT = 64;
const LOOK_EVERY_MS = 1000;
const TRY_A_PORT_THAT_IS_NOT_THE_BOARD_AGAIN_AFTER_MS = 30_000;
const FAILED_TRIES_BEFORE_A_PORT_WAITS = 3;
const MISSED_CONFIRMATIONS_BEFORE_SLOWING_DOWN = 3;
const SEND_AN_UNCONFIRMED_PICTURE_AGAIN_EVERY_MS = 2000;
const WAIT_FOR_THE_ANSWER_MS = 700;
// The wait for SHOWING is twice the smoothed round trip of the pictures confirmed so far, within these bounds.
const SHORTEST_WAIT_FOR_SHOWING_MS = 300;
const LONGEST_WAIT_FOR_SHOWING_MS = 2000;
const EACH_ROUND_TRIP_COUNTS_FOR = 1 / 4;
const SAY_STILL_HERE_EVERY_MS = 1000;
const GONE_AFTER_SILENCE_MS = 3000;
const ABOUT_THE_BOARD = 'Your tictac buddy';
const A_FRESH_START = 0;

const nameOr = (names, value) => names[value] ?? value;

/**
 * The device link.
 *   serialPorts         SerialPorts (src/device/ports/serial-ports.js)
 *   clock               Clock (src/device/ports/clock.js)
 *   log                 the capped log (capped-log.js)
 *   problems            the program's problem list: add(about, text) and solved(about)
 *   pressButton         called with how many seconds the board's button was held
 *   whenStatusChanges   called with status() each time it changes
 */
export function createDeviceLink({ serialPorts, clock, log, problems, pressButton, whenStatusChanges = () => {} }) {
  const counters = { picturesSent: 0, picturesConfirmed: 0, missedConfirmations: 0, reconnects: 0, damagedFrames: 0 };
  const portsSeen = new Map();
  let running = false;
  let stopLooking = () => {};
  let lookingThroughPorts = false;
  let portsLeftToTry = [];
  let trying = null;
  let connected = null;
  let newestPicture = null;
  let everConnected = false;
  let statusTold = NO_DEVICE_TEXT;

  const status = () => (connected ? { connected: true, text: `Connected to your tictac buddy on ${connected.path}` } : { connected: false, text: NO_DEVICE_TEXT });

  function tellTheStatusIfItChanged() {
    const now = status();
    if (now.text === statusTold) return;
    statusTold = now.text;
    whenStatusChanges(now);
  }

  function send(attempt, frame) {
    try {
      attempt.port.write(frame);
    } catch {
      if (attempt === connected) letGo('write-failed');
    }
  }

  // Each port listed now: whether the board was ever on it, and its failed tries in a row.
  // A port that goes away is forgotten, so it starts fresh when it comes back.
  function rememberOnly(paths) {
    for (const path of portsSeen.keys()) if (!paths.includes(path)) portsSeen.delete(path);
    for (const path of paths) if (!portsSeen.has(path)) portsSeen.set(path, { wasTheBoard: false, failedInARow: 0, lastTriedAt: 0 });
  }

  function mayTryNow(path) {
    const seen = portsSeen.get(path);
    if (seen.wasTheBoard || seen.failedInARow < FAILED_TRIES_BEFORE_A_PORT_WAITS) return true;
    return clock.now() - seen.lastTriedAt >= TRY_A_PORT_THAT_IS_NOT_THE_BOARD_AGAIN_AFTER_MS;
  }

  function lookForTheBoard() {
    stopLooking();
    if (!running || connected) return;
    stopLooking = clock.startTimer(LOOK_EVERY_MS, lookForTheBoard);
    if (lookingThroughPorts) return;
    lookingThroughPorts = true;
    new Promise((resolve) => { resolve(serialPorts.listPortsThatMightBeTheBoard()); }).then((paths) => {
      if (!running || connected) return;
      rememberOnly(Array.isArray(paths) ? paths : []);
      portsLeftToTry = [...portsSeen.keys()].filter(mayTryNow);
      tryTheNextPort();
    }, () => { lookingThroughPorts = false; });
  }

  function tryTheNextPort() {
    if (!running || connected || portsLeftToTry.length === 0) {
      lookingThroughPorts = false;
      return;
    }
    const attempt = { path: portsLeftToTry.shift(), port: null, reader: createFrameReader(), stopWaiting: () => {} };
    trying = attempt;
    new Promise((resolve) => { resolve(serialPorts.openPort(attempt.path, whatThePortTells(attempt))); }).then((port) => {
      if (trying !== attempt) {
        port.close();
        return;
      }
      attempt.port = port;
      send(attempt, Uint8Array.from([A_FRESH_START, ...buildFrame({ type: 'WHO_ARE_YOU' })]));
      attempt.askedAt = clock.now();
      attempt.stopWaiting = clock.startTimer(WAIT_FOR_THE_ANSWER_MS, () => notTheBoard(attempt, 'no-answer'));
    }, () => notTheBoard(attempt, 'cannot-open'));
  }

  function notTheBoard(attempt, why) {
    if (trying !== attempt) return;
    attempt.stopWaiting();
    attempt.port?.close();
    trying = null;
    const seen = portsSeen.get(attempt.path);
    if (seen) Object.assign(seen, { failedInARow: seen.failedInARow + 1, lastTriedAt: clock.now() });
    log.write('not-the-board', { port: attempt.path, why });
    tryTheNextPort();
  }

  function whatThePortTells(attempt) {
    return {
      bytesArrived(bytes) {
        if (attempt !== trying && attempt !== connected) return;
        for (const note of attempt.reader.take(bytes)) {
          if (attempt === trying) hearWhileTrying(attempt, note);
          else if (attempt === connected) hearWhileConnected(note);
        }
      },
      portClosed(why) {
        if (attempt === trying) notTheBoard(attempt, why);
        else if (attempt === connected) letGo(why);
      },
    };
  }

  function hearWhileTrying(attempt, note) {
    if (attempt !== trying || note.meaning?.type !== 'I_AM') return;
    if (note.meaning.format !== FORMAT_VERSION) notTheBoard(attempt, 'wrong-answer');
    else becomeConnected(attempt, note.meaning);
  }

  function becomeConnected(attempt, iAm) {
    attempt.stopWaiting();
    trying = null;
    lookingThroughPorts = false;
    portsLeftToTry = [];
    stopLooking();
    portsSeen.set(attempt.path, { wasTheBoard: true, failedInARow: 0, lastTriedAt: clock.now() });
    connected = Object.assign(attempt, {
      lastGoodFrameAt: clock.now(), secondsSinceStart: null, lastSentCrc: null, pictureInFlightCrc: null,
      aNewerPictureIsWaiting: false, missedInARow: 0, stopWaitingForShowing: () => {},
      lastSentFirstAt: 0, smoothedRoundTripMs: null,
      anotherIAmMayBeTheAnswer: true,
    });
    if (everConnected) counters.reconnects += 1;
    everConnected = true;
    const firmware = `${iAm.firmware_major}.${iAm.firmware_minor}.${iAm.firmware_patch}`;
    log.write('found', { port: attempt.path, width: iAm.width, height: iAm.height, chip: nameOr(CHIP_NAMES, iAm.chip), firmware });
    useTheScreen(iAm);
    send(connected, buildFrame({ type: 'SEND_LOG' }));
    sendTheNewestPicture();
    sayStillHere();
    tellTheStatusIfItChanged();
  }

  function useTheScreen({ width, height }) {
    connected.screenFits = width === FACE_WIDTH && height === FACE_HEIGHT;
    if (connected.screenFits) {
      problems.solved(ABOUT_THE_BOARD);
      return;
    }
    log.write('wrong-screen-size', { port: connected.path, width, height });
    problems.add(ABOUT_THE_BOARD, `on ${connected.path} has a screen of ${width} x ${height} pixels, but the faces are ${FACE_WIDTH} x ${FACE_HEIGHT}, so it shows none of them. Use a ${FACE_WIDTH} x ${FACE_HEIGHT} screen.`);
  }

  function sayStillHere() {
    if (!connected) return;
    if (clock.now() - connected.lastGoodFrameAt >= GONE_AFTER_SILENCE_MS) {
      letGo('silent');
      return;
    }
    send(connected, buildFrame({ type: 'STILL_HERE' }));
    if (connected) connected.stopSayingStillHere = clock.startTimer(SAY_STILL_HERE_EVERY_MS, sayStillHere);
  }

  function waitForShowingMs() {
    const twiceTheRoundTrip = 2 * (connected?.smoothedRoundTripMs ?? 0);
    return Math.round(Math.min(LONGEST_WAIT_FOR_SHOWING_MS, Math.max(SHORTEST_WAIT_FOR_SHOWING_MS, twiceTheRoundTrip)));
  }

  function measureTheRoundTrip() {
    const roundTripMs = clock.now() - connected.lastSentFirstAt;
    const smoothed = connected.smoothedRoundTripMs;
    connected.smoothedRoundTripMs = smoothed === null ? roundTripMs : smoothed + (roundTripMs - smoothed) * EACH_ROUND_TRIP_COUNTS_FOR;
  }

  function sendTheNewestPicture() {
    if (!connected?.screenFits || !newestPicture) return;
    connected.stopWaitingForShowing();
    connected.pictureInFlightCrc = crc16(newestPicture);
    if (connected.pictureInFlightCrc !== connected.lastSentCrc || connected.lastSentIsConfirmed) connected.lastSentFirstAt = clock.now();
    connected.lastSentCrc = connected.pictureInFlightCrc;
    connected.lastSentIsConfirmed = false;
    connected.aNewerPictureIsWaiting = false;
    counters.picturesSent += 1;
    connected.stopWaitingForShowing = clock.startTimer(waitForShowingMs(), noShowingCame);
    send(connected, buildFrame({ type: 'PICTURE', width: FACE_WIDTH, height: FACE_HEIGHT, pixels: newestPicture }));
  }

  function noShowingCame() {
    counters.missedConfirmations += 1;
    connected.missedInARow += 1;
    connected.pictureInFlightCrc = null;
    if (connected.missedInARow === MISSED_CONFIRMATIONS_BEFORE_SLOWING_DOWN) {
      log.write('pictures-not-confirmed', { port: connected.path });
      problems.add(ABOUT_THE_BOARD, `on ${connected.path} is not confirming the pictures it is sent, so its screen may not be connected.`);
    }
    if (connected.missedInARow < MISSED_CONFIRMATIONS_BEFORE_SLOWING_DOWN || connected.aNewerPictureIsWaiting) {
      sendTheNewestPicture();
      return;
    }
    connected.stopWaitingForShowing = clock.startTimer(Math.max(0, SEND_AN_UNCONFIRMED_PICTURE_AGAIN_EVERY_MS - waitForShowingMs()), sendTheNewestPicture);
  }

  function sendTheNewestPictureWhenItIsFree() {
    if (connected.pictureInFlightCrc === null) sendTheNewestPicture();
    else connected.aNewerPictureIsWaiting = true;
  }

  function showing(crc) {
    if (crc !== connected.lastSentCrc || connected.lastSentIsConfirmed) return;
    connected.lastSentIsConfirmed = true;
    measureTheRoundTrip();
    connected.stopWaitingForShowing();
    connected.pictureInFlightCrc = null;
    counters.picturesConfirmed += 1;
    if (connected.missedInARow >= MISSED_CONFIRMATIONS_BEFORE_SLOWING_DOWN) problems.solved(ABOUT_THE_BOARD);
    connected.missedInARow = 0;
    if (connected.aNewerPictureIsWaiting) sendTheNewestPicture();
  }

  function stillHereToo(secondsSinceStart) {
    const restarted = connected.secondsSinceStart !== null && secondsSinceStart < connected.secondsSinceStart;
    connected.secondsSinceStart = secondsSinceStart;
    if (restarted) theBoardStartedAgain();
  }

  // The board sends I_AM unasked each time it starts. The link asks only once, while it
  // identifies the board, so an I_AM on a connected port is a restart, unless it may still be
  // the answer to that question: the board announced itself and then answered.
  function iAmWhileConnected(iAm) {
    useTheScreen(iAm);
    const mayBeTheAnswer = connected.anotherIAmMayBeTheAnswer && clock.now() - connected.askedAt < WAIT_FOR_THE_ANSWER_MS;
    connected.anotherIAmMayBeTheAnswer = false;
    if (mayBeTheAnswer) return;
    connected.secondsSinceStart = null;
    theBoardStartedAgain();
  }

  // Whatever the board was drawing or confirming is gone, so the picture goes again at once.
  function theBoardStartedAgain() {
    log.write('board-restarted', { port: connected.path });
    send(connected, buildFrame({ type: 'SEND_LOG' }));
    sendTheNewestPicture();
  }

  function writeTheBoardsLog({ restart_reason: reason, seconds_since_start: seconds, entries }) {
    log.write('board-started', { reason: nameOr(RESTART_REASON_NAMES, reason), 'seconds-since-start': seconds });
    for (const entry of entries) log.write('board-log', { at: entry.at_seconds, code: nameOr(BOARD_LOG_CODE_NAMES, entry.code), detail: entry.detail });
  }

  function hearWhileConnected(note) {
    if (!connected) return;
    if (!note.meaning) {
      counters.damagedFrames += 1;
      return;
    }
    connected.lastGoodFrameAt = clock.now();
    const { meaning } = note;
    if (meaning.type === 'SHOWING') showing(meaning.crc);
    if (meaning.type === 'WENT_IDLE') sendTheNewestPictureWhenItIsFree();
    if (meaning.type === 'BUTTON') pressButton(meaning.held_milliseconds / 1000);
    if (meaning.type === 'LOG') writeTheBoardsLog(meaning);
    if (meaning.type === 'STILL_HERE_TOO') stillHereToo(meaning.seconds_since_start);
    if (meaning.type === 'I_AM') iAmWhileConnected(meaning);
  }

  function closeTheConnection() {
    const was = connected;
    connected = null;
    was.stopSayingStillHere?.();
    was.stopWaitingForShowing();
    was.port.close();
    problems.solved(ABOUT_THE_BOARD);
    return was;
  }

  function letGo(why) {
    const was = closeTheConnection();
    log.write('lost', { port: was.path, why });
    tellTheStatusIfItChanged();
    lookForTheBoard();
  }

  return {
    draw(bytes) {
      newestPicture = Uint8Array.from(bytes);
      if (connected?.screenFits) sendTheNewestPictureWhenItIsFree();
    },
    status,
    counters: () => ({
      ...counters,
      confirmationWaitMs: waitForShowingMs(),
      smoothedRoundTripMs: connected?.smoothedRoundTripMs == null ? null : Math.round(connected.smoothedRoundTripMs),
    }),
    whatItHolds: () => ({ portsRemembered: portsSeen.size, bytesWaitingInTheReader: (connected ?? trying)?.reader.bytesKept() ?? 0 }),
    start() {
      if (running) return;
      running = true;
      lookForTheBoard();
    },
    stop() {
      running = false;
      stopLooking();
      lookingThroughPorts = false;
      portsLeftToTry = [];
      if (trying) {
        trying.stopWaiting();
        trying.port?.close();
        trying = null;
      }
      if (connected) {
        const was = closeTheConnection();
        log.write('lost', { port: was.path, why: 'stopped' });
      }
      statusTold = NO_DEVICE_TEXT;
    },
  };
}
