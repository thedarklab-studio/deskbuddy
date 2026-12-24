// Focus timer
// Press the button to start it: time to focus, then a break. Press again to stop it.
// focusMinutes: Minutes to focus
// breakMinutes: Minutes of break. 0 for no break.

const ONE_MINUTE_MS = 60 * 1000;
const LOOK_AT_THE_CLOCK_EVERY_MS = 15 * 1000;

export function start({ settings, send, whenButtonIsPressed }) {
  if (typeof settings.focusMinutes !== 'number' || settings.focusMinutes <= 0) throw new Error('settings.json needs "focusMinutes" for focus-timer: a number above 0.');
  if (typeof settings.breakMinutes !== 'number' || settings.breakMinutes < 0) throw new Error('settings.json needs "breakMinutes" for focus-timer: 0 or more.');
  let timerIsRunning = false;
  let lookingAtTheClock = null;

  function stopTheTimer() {
    timerIsRunning = false;
    clearInterval(lookingAtTheClock);
    send('idle');
  }

  function startTheTimer() {
    timerIsRunning = true;
    const startedAt = Date.now();
    const showWhereWeAre = () => {
      const minutesPassed = Math.floor((Date.now() - startedAt) / ONE_MINUTE_MS);
      const focusLeft = settings.focusMinutes - minutesPassed;
      const breakLeft = focusLeft + settings.breakMinutes;
      if (focusLeft > 0) send('focus', { text: `${focusLeft} min` });
      else if (breakLeft > 0) send('break', { text: `${breakLeft} min` });
      else stopTheTimer();
    };
    showWhereWeAre();
    lookingAtTheClock = setInterval(showWhereWeAre, LOOK_AT_THE_CLOCK_EVERY_MS);
  }

  whenButtonIsPressed(() => (timerIsRunning ? stopTheTimer() : startTheTimer()));
}
