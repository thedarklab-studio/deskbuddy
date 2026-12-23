// Runs tictac buddy itself for a moment, in a copy of the project, and looks at
// the screen. The other rules read files. This one finds what only shows
// when the program runs: it does not start, it will not stop, something
// covers the idle face when nothing has happened, or a script has an error
// when it is used. It uses every script the way a person would: it presses
// the button, sends an event and lets a minute pass.
import { spawn } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readJson } from '../read-the-project.js';

const RUN_APART = join(dirname(fileURLToPath(import.meta.url)), '..', 'run-tictac-buddy-apart.cjs');
const LEAVE_OUT = ['.git', 'node_modules', 'secrets.json', 'store.json']; // like a fresh install
const IDLE = 'idle';
const SPEED = 30; // tictac buddy's clock runs 30 times faster while it is checked
const LOOK_AFTER_SECONDS = 30; // on tictac buddy's clock, so one real second
const USE_FOR_SECONDS = 75; // on tictac buddy's clock: long enough for a once-a-minute timer to run
const START_LIMIT_MS = 5000;
const STOP_LIMIT_MS = 3000;
const CAN_PRESS_CTRL_C = process.platform !== 'win32'; // Windows cannot send Ctrl+C to another program
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const COVERS_IDLE_FIX = 'When nothing has happened, the face must be free. Look at the event this shows and pick what it is. A moment (a new video, a goal) gets "seconds" in settings.json, so it shows and then steps back. Something that is simply true for a long time (it is raining, someone is live, the time) gets "topRow" to sit in the corner, or "onlyWhenNothingElse": true to show only while nothing else does.';

/** The scripts: every name under "scripts" in settings.json. */
const findScripts = (root) => Object.keys(readJson(root, 'settings.json').data?.scripts ?? {});

/** 10:00 tomorrow, so the check never depends on the time of day (a night mode, say). */
function tomorrowAtTen() {
  const clock = new Date();
  clock.setDate(clock.getDate() + 1);
  clock.setHours(10, 0, 0, 0);
  return clock.toISOString();
}

function findSparePort() {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

/** A copy of the project like a fresh install, with only these scripts switched on. */
function copyWithScriptsOn(root, scriptsOn) {
  const copy = mkdtempSync(join(tmpdir(), 'tictac-buddy-check-'));
  cpSync(root, copy, { recursive: true, filter: (path) => !LEAVE_OUT.includes(basename(path)) });
  const settings = readJson(copy, 'settings.json').data ?? {};
  const scripts = Object.fromEntries(Object.entries(settings.scripts ?? {}).map(([name, options]) => [name, { ...options, on: scriptsOn.includes(name) }]));
  writeFileSync(join(copy, 'settings.json'), JSON.stringify({ ...settings, scripts }, null, 2));
  return copy;
}

/** Ask a running tictac buddy what is on its screen: { face, text, icon }, or null when it does not answer. */
async function askWhatIsShowing(port) {
  try {
    const response = await fetch(`http://127.0.0.1:${port}/state`, { signal: AbortSignal.timeout(500) });
    return await response.json();
  } catch {
    return null;
  }
}

/** Start tictac buddy in the copy. What it prints, and when it exits, is written down as it happens. */
function startInCopy(copy, port) {
  const child = spawn(process.execPath, ['--require', RUN_APART, join('bin', 'tictac-buddy.js'), 'start'], {
    cwd: copy,
    env: { ...process.env, TICTACBUDDY_CHECK_PORT: String(port), TICTACBUDDY_CHECK_CLOCK: tomorrowAtTen(), TICTACBUDDY_CHECK_SPEED: String(SPEED) },
  });
  const running = { child, output: '', exitCode: undefined };
  child.stdout.on('data', (chunk) => { running.output += chunk; });
  child.stderr.on('data', (chunk) => { running.output += chunk; });
  running.exited = new Promise((resolve) => {
    child.once('exit', (code, signal) => { running.exitCode = code ?? signal; resolve(); });
    child.once('error', (error) => { running.output += `${error.message}\n`; running.exitCode = 'error'; resolve(); });
  });
  return running;
}

async function waitUntilItAnswers(running, port) {
  const giveUpAt = Date.now() + START_LIMIT_MS;
  while (Date.now() < giveUpAt && running.exitCode === undefined) {
    if (await askWhatIsShowing(port)) return true;
    await sleep(100);
  }
  return false;
}

/** Press Ctrl+C: 'stopped', 'stopped with an error' or 'did not stop'. */
async function pressCtrlC(running) {
  if (!CAN_PRESS_CTRL_C) return 'stopped';
  running.child.kill('SIGINT');
  await Promise.race([running.exited, sleep(STOP_LIMIT_MS)]);
  if (running.exitCode === undefined) return 'did not stop';
  return running.exitCode === 0 ? 'stopped' : 'stopped with an error';
}

const post = (port, path, body) => fetch(`http://127.0.0.1:${port}${path}`, { method: 'POST', body: JSON.stringify(body), signal: AbortSignal.timeout(500) }).catch(() => null);

/** Use it the way a person would: each kind of button press, and an event from another program. */
async function useIt(port, button) {
  for (const heldSeconds of [0, button?.holdAfterSeconds ?? 1]) await post(port, '/button', { heldSeconds });
  await post(port, '/button', { heldSeconds: 0, twice: true });
  await post(port, '/event', { event: 'working', source: 'the-check' });
  await post(port, '/event', { event: IDLE, source: 'the-check' });
}

/** Wait until it answers, look at the screen a moment later, use it, then press Ctrl+C. */
async function watchItRun(running, port, button) {
  if (!(await waitUntilItAnswers(running, port))) return { outcome: 'did not run', exitCode: running.exitCode };
  await Promise.race([sleep((LOOK_AFTER_SECONDS * 1000) / SPEED), running.exited]);
  const showing = await askWhatIsShowing(port);
  await useIt(port, button);
  await Promise.race([sleep((USE_FOR_SECONDS * 1000) / SPEED), running.exited]);
  const afterUse = await askWhatIsShowing(port);
  if (running.exitCode !== undefined || !afterUse) return { outcome: 'did not run', exitCode: running.exitCode };
  return { outcome: 'ran', showing, listed: afterUse.problems ?? [], stopping: await pressCtrlC(running) };
}

/** Where in the project an error came from, like scripts/x.js:3, read from its stack. */
function findWhereInTheProject(lines, copyName) {
  for (const line of lines) {
    const at = line.indexOf(copyName);
    const place = at < 0 ? null : line.slice(at + copyName.length + 1).replace(/\?start=\d+/, '').match(/^([^\s):]+:\d+)/)?.[1];
    if (place && !place.startsWith('harness')) return place.replaceAll('\\', '/');
  }
  return null;
}

/** The error tictac buddy printed, in one line, and where it came from. */
function describeTheError(output, copyName) {
  const lines = output.split('\n').map((line) => line.trim()).filter(Boolean);
  const thrown = lines.filter((line) => /^(\[cause\]: )?\w*Error\b/.test(line)).slice(0, 2).map((line) => line.replace(/^\[cause\]: \w*Error: /, 'cause: '));
  const logged = lines.filter((line) => line.startsWith('tictac buddy: ')).at(-1);
  const message = (thrown.length ? thrown.join(', ') : logged ?? lines.at(-1) ?? 'it printed nothing').slice(0, 300);
  return { message, where: findWhereInTheProject(lines, copyName) };
}

/** Run tictac buddy in a fresh copy with these scripts on, look at it, stop it, and clean up. */
async function runForAMoment(root, scriptsOn) {
  const copy = copyWithScriptsOn(root, scriptsOn);
  const port = await findSparePort();
  const running = startInCopy(copy, port);
  try {
    const seen = await watchItRun(running, port, readJson(copy, 'settings.json').data?.button);
    return { ...seen, error: describeTheError(running.output, basename(copy)) };
  } finally {
    if (running.exitCode === undefined) running.child.kill('SIGKILL');
    await running.exited;
    rmSync(copy, { recursive: true, force: true });
  }
}

const describeScreen = (showing) => (showing ? `the ${showing.face} face${showing.text ? ` with "${showing.text}"` : ''}` : 'nothing (it stopped answering)');

function whyItDidNotRun({ exitCode, error }) {
  const where = error.where ?? 'node bin/tictac-buddy.js start';
  if (exitCode === undefined) {
    return { where, problem: `did not answer within ${START_LIMIT_MS / 1000} seconds of starting (it printed: ${error.message})`, fix: 'Once it has started, tictac buddy must answer GET /state. Read what it printed and fix the code it points to.' };
  }
  return { where, problem: `stopped by itself: ${error.message}`, fix: 'Fix the code it points to. The check runs tictac buddy with the internet off, so every request fails: a script must catch that and log() it.' };
}

function whyItDidNotStop({ stopping, error }) {
  return {
    where: error.where ?? 'node bin/tictac-buddy.js start',
    problem: stopping === 'did not stop' ? `was still running ${STOP_LIMIT_MS / 1000} seconds after Ctrl+C` : `stopped with an error on Ctrl+C: ${error.message}`,
    fix: 'Tictac buddy stops every script by itself, so this is in src/: read what it printed and fix the code it points to.',
  };
}

/** What tictac buddy listed under Problems while it was used, as problems of the check. */
function whatItListed(listed) {
  return listed.map(({ about, text }) => {
    const script = about.match(/^The script "(.+)"$/)?.[1];
    return {
      where: script ? `scripts/${script}.js` : about,
      problem: `${about} ${text}`,
      fix: script
        ? 'Fix the script. The check starts it, presses the button, sends an event and lets a minute pass, with the internet off: so every request fails, and the script must catch that and log() it. The check also runs with no secrets.json: a script that has no key yet must say what it needs with log() and return, not throw.'
        : 'Do what it says.',
    };
  });
}

/** Something covers idle. Run again to find what: tictac buddy with no script on, then each script alone. */
async function findWhatCoversIdle(root, scripts) {
  const withEveryScriptOff = await runForAMoment(root, []);
  if (!withEveryScriptOff.showing?.resting) {
    return [{ where: 'src/', problem: `with every script off, tictac buddy shows ${describeScreen(withEveryScriptOff.showing)} ${LOOK_AFTER_SECONDS} seconds after it starts, though nothing was sent to it`, fix: COVERS_IDLE_FIX }];
  }
  const alone = await Promise.all(scripts.map(async (name) => ({ name, run: await runForAMoment(root, [name]) })));
  const culprits = alone.filter(({ run }) => !run.showing?.resting);
  if (culprits.length === 0) {
    return [{ where: 'scripts/', problem: 'together, the scripts keep tictac buddy off the idle face though nothing has happened', fix: COVERS_IDLE_FIX }];
  }
  return culprits.map(({ name, run }) => ({
    where: `scripts/${name}.js`,
    problem: `makes tictac buddy show ${describeScreen(run.showing)} ${LOOK_AFTER_SECONDS} seconds after it starts, though nothing has happened`,
    fix: COVERS_IDLE_FIX,
  }));
}

export const rule = {
  id: 'starts-and-rests-on-idle',
  runsTictacBuddy: true,
  says: `Tictac buddy starts, leaves the face free ${LOOK_AFTER_SECONDS} seconds later when nothing was sent to it, lists no problem when the button is pressed, an event arrives and a minute passes, and stops on Ctrl+C. It runs in a copy of the project, like a fresh install: every script on, no secrets.json, the internet off, the clock at 10:00 and running fast.`,
  why: 'The other rules read files. Some mistakes only show when tictac buddy runs: it does not start, a script has an error when a request fails or the button is pressed, or a script covers the idle face for good, so the buddy looks busy when nothing is happening.',
  async check({ root }) {
    const scripts = findScripts(root);
    const run = await runForAMoment(root, scripts);
    if (run.outcome !== 'ran') return [whyItDidNotRun(run)];
    const problems = run.showing?.resting ? [] : await findWhatCoversIdle(root, scripts);
    problems.push(...whatItListed(run.listed));
    if (run.stopping !== 'stopped') problems.push(whyItDidNotStop(run));
    return problems;
  },
};
