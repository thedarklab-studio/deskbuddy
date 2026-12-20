import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { whatThePressStarts, whichPressItWas } from '../src/button.js';
import { startLocalServer } from '../src/local-server.js';
import { start as startFocusTimer } from '../scripts/focus-timer.js';

const BUTTON = { shortPress: 'focus-timer', hold: 'nothing', holdAfterSeconds: 1 };

test('how long the button was held decides which press it was', () => {
  assert.equal(whichPressItWas(BUTTON, 0), 'shortPress');
  assert.equal(whichPressItWas(BUTTON, 0.9), 'shortPress');
  assert.equal(whichPressItWas(BUTTON, 1), 'hold');
  assert.equal(whichPressItWas(BUTTON, 2.9), 'hold');
  assert.equal(whichPressItWas(BUTTON, 3), 'hold');
  assert.equal(whichPressItWas({ ...BUTTON, holdAfterSeconds: 2 }, 1.5), 'shortPress');
  assert.equal(whichPressItWas(undefined, 5), 'hold');
  assert.equal(whichPressItWas(BUTTON, 'nonsense'), 'shortPress');
});

test('a press starts the script it is set to, or nothing', () => {
  assert.equal(whatThePressStarts(BUTTON, 0), 'focus-timer');
  assert.equal(whatThePressStarts(BUTTON, 1.5), null);
  assert.equal(whatThePressStarts({ ...BUTTON, hold: 'sleep' }, 4), 'sleep');
  assert.equal(whatThePressStarts(undefined, 0), null);
});

test('POST /button passes on how long it was held and says what started', async () => {
  const held = [];
  const pressButton = (seconds) => { held.push(seconds); return { press: 'shortPress', started: 'focus-timer' }; };
  const server = await startLocalServer({ buddy: {}, port: 0, preview: null, pressButton });
  const post = (body) => fetch(`http://127.0.0.1:${server.port}/button`, { method: 'POST', body });
  assert.deepEqual(await (await post(JSON.stringify({ heldSeconds: 1.5 }))).json(), { ok: true, press: 'shortPress', started: 'focus-timer' });
  assert.equal((await post('')).status, 200);
  assert.equal((await post(JSON.stringify({ heldSeconds: 'long' }))).status, 200);
  assert.deepEqual(held, [1.5, 0, 0]);
  await server.close();
});

test('GET /state says what is showing and what is wrong', async () => {
  const buddy = { whatIsShowing: () => ({ face: 'idle', text: '', icon: '', topRow: [] }), isResting: () => true };
  const server = await startLocalServer({ buddy, port: 0, preview: null, getProblems: () => [{ about: 'The script "x"', text: 'could not start' }] });
  const state = await (await fetch(`http://127.0.0.1:${server.port}/state`)).json();
  assert.deepEqual(state, { face: 'idle', text: '', icon: '', topRow: [], resting: true, problems: [{ about: 'The script "x"', text: 'could not start' }] });
  await server.close();
});

function startTimerForTest(t, settings = { focusMinutes: 2, breakMinutes: 1 }) {
  t.mock.timers.enable({ apis: ['setInterval', 'Date'] });
  const sent = [];
  const sendOnceWhenItChanges = (line) => { if (sent.at(-1) !== line) sent.push(line); };
  let pressTheButton;
  startFocusTimer({ settings, send: (event, details) => sendOnceWhenItChanges(details?.text ? `${event} ${details.text}` : event), whenButtonIsPressed: (doThis) => { pressTheButton = doThis; } });
  return { sent, press: () => pressTheButton(), minute: () => t.mock.timers.tick(60_000), laptopSleepsFor: (minutes) => t.mock.timers.setTime(Date.now() + minutes * 60_000) };
}

test('the focus timer counts down the focus, then the break, then goes back to normal', (t) => {
  const timer = startTimerForTest(t);
  assert.deepEqual(timer.sent, [], 'nothing shows until the button is pressed');
  timer.press();
  for (let i = 0; i < 5; i++) timer.minute();
  assert.deepEqual(timer.sent, ['focus 2 min', 'focus 1 min', 'break 1 min', 'idle']);
});

test('pressing the button while the focus timer runs stops it, and a press after that starts over', (t) => {
  const timer = startTimerForTest(t);
  timer.press();
  timer.minute();
  timer.press();
  timer.minute();
  timer.minute();
  assert.deepEqual(timer.sent, ['focus 2 min', 'focus 1 min', 'idle']);
  timer.press();
  assert.equal(timer.sent.at(-1), 'focus 2 min');
});

test('the focus timer goes by the clock, so it is right after the laptop has slept', (t) => {
  const timer = startTimerForTest(t, { focusMinutes: 30, breakMinutes: 5 });
  timer.press();
  timer.laptopSleepsFor(20);
  t.mock.timers.tick(15_000);
  assert.equal(timer.sent.at(-1), 'focus 10 min');
});

test('the focus timer says what is missing from its settings', () => {
  assert.throws(() => startFocusTimer({ settings: {}, send() {}, whenButtonIsPressed() {} }), /needs "focusMinutes"/);
});

test('with no break minutes the focus timer has no break', (t) => {
  const timer = startTimerForTest(t, { focusMinutes: 1, breakMinutes: 0 });
  timer.press();
  timer.minute();
  assert.deepEqual(timer.sent, ['focus 1 min', 'idle']);
});

test('the settings that ship: a short press starts the focus timer, and its events are there', () => {
  const settings = JSON.parse(readFileSync(new URL('../settings.json', import.meta.url), 'utf8'));
  assert.equal(whatThePressStarts(settings.button, 0), 'focus-timer');
  assert.equal(settings.scripts['focus-timer'].on, true);
  assert.equal(settings.scripts['focus-timer'].focusMinutes, 30);
  assert.ok(settings.events.focus && settings.events.break);
});

test('a double press starts its own script, and a short press still starts its own after a moment', async () => {
  const { createButton } = await import('../src/button.js');
  const started = [];
  const settings = { shortPress: 'focus-timer', doublePress: 'water', doublePressWithinSeconds: 0.05 };
  const press = createButton(() => settings, (which, heldSeconds) => { started.push(which); return { press: which, started: settings[which], heldSeconds }; });
  assert.deepEqual(press(0), { press: 'shortPress', started: 'focus-timer', waitsToSeeIfItIsADoublePress: true });
  assert.deepEqual(started, [], 'the short press waits to see if a second one follows');
  assert.equal(press(0).press, 'doublePress');
  await new Promise((resolve) => setTimeout(resolve, 120));
  assert.deepEqual(started, ['doublePress'], 'the first press of a double press starts nothing by itself');
  press(0);
  await new Promise((resolve) => setTimeout(resolve, 120));
  assert.deepEqual(started, ['doublePress', 'shortPress']);
  assert.equal(press(0, { twice: true }).press, 'doublePress');
  assert.equal(press(1.5).press, 'hold');
});

test('with the double press set to nothing, a short press starts at once', async () => {
  const { createButton, whatIsWrongWithTheButton } = await import('../src/button.js');
  const started = [];
  const press = createButton(() => ({ shortPress: 'focus-timer', doublePress: 'nothing' }), (which) => { started.push(which); return { press: which }; });
  press(0);
  press(0);
  assert.deepEqual(started, ['shortPress', 'shortPress']);
  assert.match(whatIsWrongWithTheButton({ doublePressWithinSeconds: 0 }), /double press can never happen/);
});
