// Loaded with `node --require` when the harness runs tictac buddy for a moment
// (see rules/14-starts-and-rests-on-idle.js). Tictac buddy itself is not
// changed. This file:
//   - moves it from its usual port to a spare one, because the real
//     tictac buddy may be running,
//   - keeps it off the internet, so a check never sends anything anywhere,
//   - sets the clock and makes time run faster, so a check takes a second
//     and never depends on the time of day.
// The harness passes the spare port, the clock and the speed in
// TICTACBUDDY_CHECK_PORT, TICTACBUDDY_CHECK_CLOCK and TICTACBUDDY_CHECK_SPEED.
const net = require('node:net');
const timers = require('node:timers');
const { syncBuiltinESMExports } = require('node:module');
const { promisify } = require('node:util');

const sparePort = Number(process.env.TICTACBUDDY_CHECK_PORT);
const speed = Number(process.env.TICTACBUDDY_CHECK_SPEED || 1);

const isThisComputer = (host) => !host || host === 'localhost' || host === '::1' || String(host).startsWith('127.');

// 1. The first server tictac buddy starts listens on the spare port, whatever
//    port it asked for (a person may have moved it off 4747).
const realListen = net.Server.prototype.listen;
let movedToTheSparePort = false;
net.Server.prototype.listen = function listenOnTheSparePort(...args) {
  const asksForAPort = (value) => /^\d+$/.test(String(value));
  if (!movedToTheSparePort && asksForAPort(args[0])) {
    args[0] = sparePort;
    movedToTheSparePort = true;
  } else if (!movedToTheSparePort && args[0] && typeof args[0] === 'object' && asksForAPort(args[0].port)) {
    args[0] = { ...args[0], port: sparePort };
    movedToTheSparePort = true;
  }
  return realListen.apply(this, args);
};

// 2. No internet. Connecting to another computer fails at once, as it does
//    when the wifi is off. Connections to this computer still work.
const realConnect = net.Socket.prototype.connect;
net.Socket.prototype.connect = function connectOnlyToThisComputer(...args) {
  const first = Array.isArray(args[0]) ? args[0][0] : args[0];
  const options = first && typeof first === 'object' ? first : { host: typeof args[1] === 'string' ? args[1] : undefined };
  const isLocalPipe = options.path !== undefined || (typeof first === 'string' && !/^\d+$/.test(first));
  if (isLocalPipe || isThisComputer(options.host)) return realConnect.apply(this, args);
  const offline = Object.assign(new Error(`connect ECONNREFUSED ${options.host} (the check runs tictac buddy with the internet off)`), { code: 'ECONNREFUSED' });
  process.nextTick(() => this.destroy(offline));
  return this;
};

const realFetch = globalThis.fetch;
globalThis.fetch = async function fetchOnlyFromThisComputer(resource, options) {
  const address = new URL(resource instanceof Request ? resource.url : String(resource));
  if (!isThisComputer(address.hostname.replace(/^\[|\]$/g, ''))) {
    throw new TypeError('fetch failed', { cause: new Error('the check runs tictac buddy with the internet off') });
  }
  return realFetch(resource, options);
};

// 3. The clock starts at TICTACBUDDY_CHECK_CLOCK and runs `speed` times faster.
const RealDate = Date;
const realStart = RealDate.now();
const clockStart = process.env.TICTACBUDDY_CHECK_CLOCK ? new RealDate(process.env.TICTACBUDDY_CHECK_CLOCK).getTime() : realStart;
const checkNow = () => clockStart + (RealDate.now() - realStart) * speed;
globalThis.Date = class CheckDate extends RealDate {
  constructor(...args) {
    if (args.length === 0) super(checkNow());
    else super(...args);
  }

  static now() { return checkNow(); }
};
if (speed !== 1) {
  const realSetTimeout = globalThis.setTimeout;
  const realSetInterval = globalThis.setInterval;
  const realWait = promisify(realSetTimeout);
  globalThis.setTimeout = (callback, ms = 0, ...rest) => realSetTimeout(callback, Number(ms) / speed, ...rest);
  globalThis.setInterval = (callback, ms = 0, ...rest) => realSetInterval(callback, Number(ms) / speed, ...rest);
  globalThis.setTimeout[promisify.custom] = (ms = 0, value) => realWait(Number(ms) / speed, value);
  timers.setTimeout = globalThis.setTimeout;
  timers.setInterval = globalThis.setInterval;
  syncBuiltinESMExports();
  runTheOtherClocksFast();
}

// Code can also time things with process.uptime(), performance.now() or
// process.hrtime(). They count from when tictac buddy started, at the same speed.
function runTheOtherClocksFast() {
  const fastSince = (realClock) => {
    const atStart = realClock();
    return () => atStart + (realClock() - atStart) * speed;
  };
  process.uptime = fastSince(process.uptime);
  performance.now = fastSince(performance.now.bind(performance));
  const realNanoseconds = process.hrtime.bigint;
  const nanosecondsAtStart = realNanoseconds();
  const fastNanoseconds = () => nanosecondsAtStart + BigInt(Math.round(Number(realNanoseconds() - nanosecondsAtStart) * speed));
  const fastHrtime = (earlier) => {
    const since = fastNanoseconds() - (earlier ? BigInt(earlier[0]) * 1_000_000_000n + BigInt(earlier[1]) : 0n);
    return [Number(since / 1_000_000_000n), Number(since % 1_000_000_000n)];
  };
  fastHrtime.bigint = fastNanoseconds;
  process.hrtime = fastHrtime;
}
