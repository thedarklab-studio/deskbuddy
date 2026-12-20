// The computer's own clock, for the device core. Its timers never keep the program running.

/** A Clock (src/device/ports/clock.js). */
export function createRealClock() {
  return {
    now: () => Date.now(),
    timeAsText: () => new Date().toISOString(),
    startTimer(milliseconds, doThis) {
      const timer = setTimeout(doThis, milliseconds);
      timer.unref();
      return () => clearTimeout(timer);
    },
  };
}
