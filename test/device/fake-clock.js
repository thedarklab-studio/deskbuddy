// A clock for the device tests that only moves when a test moves it.
// It has the shape of src/device/ports/clock.js.
const letPromisesSettle = () => new Promise((resolve) => setImmediate(resolve));

export function createFakeClock(startsAt = Date.UTC(2026, 11, 20, 10, 0, 0)) {
  let now = startsAt;
  let timersMade = 0;
  const waiting = new Map();

  function nextTimerDueBy(time) {
    let next = null;
    for (const [number, timer] of waiting) {
      if (timer.at <= time && (next === null || timer.at < next.at || (timer.at === next.at && number < next.number))) next = { number, ...timer };
    }
    return next;
  }

  return {
    now: () => now,
    timeAsText: () => new Date(now).toISOString(),
    startTimer(milliseconds, doThis) {
      const number = timersMade;
      timersMade += 1;
      waiting.set(number, { at: now + Math.max(0, milliseconds), doThis });
      return () => { waiting.delete(number); };
    },
    timersWaiting: () => waiting.size,
    async advance(milliseconds) {
      const until = now + milliseconds;
      await letPromisesSettle();
      for (let timer = nextTimerDueBy(until); timer; timer = nextTimerDueBy(until)) {
        waiting.delete(timer.number);
        now = timer.at;
        timer.doThis();
        await letPromisesSettle();
      }
      now = until;
    },
  };
}
