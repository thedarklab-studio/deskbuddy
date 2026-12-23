import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Worker } from 'node:worker_threads';
import { IDLE } from './decide-what-is-on-screen.js';

const RUN_ONE_SCRIPT_APART = new URL('./run-one-script-apart.js', import.meta.url);
const MOST_MESSAGES_IN_ONE_SECOND = 200;
const ASK_IF_STILL_THERE_EVERY_MS = 10_000;
const UNANSWERED_ASKS_BEFORE_IT_IS_STUCK = 3;
const LONGEST_START_MS = 10_000;

/** What a running script does with the button: the one answer for both the presses and the choices on the page. */
const whatItDoesWithTheButton = (script) => {
  if (!script.hasStarted) return 'starting';
  return script.usesTheButton ? 'uses the button' : 'does not use the button';
};

const withAFullStop = (text) => (/[.!?]$/.test(text) ? text : `${text}.`);

export function findScriptFile(folder, name) {
  return [join(folder, `${name}.js`), join(folder, name, `${name}.js`)].find((file) => existsSync(file)) ?? null;
}

export function listScriptNames(folder) {
  if (!existsSync(folder)) return [];
  const nameOf = (entry) => {
    if (entry.isDirectory()) return entry.name;
    return entry.name.endsWith('.js') ? entry.name.slice(0, -'.js'.length) : null;
  };
  return readdirSync(folder, { withFileTypes: true }).map(nameOf).filter((name) => name && findScriptFile(folder, name)).sort();
}

/**
 * Runs the scripts that are switched on, each apart from the rest (in a
 * worker), so a script that fails, hangs or loops cannot take tictac buddy with
 * it, and stopping a script stops everything it started.
 */
export function createScriptRunner({ folder, send, takeAway, store, print, problems, whenTheScriptsChange = () => {} }) {
  const running = new Map();
  const about = (name) => `The script "${name}"`;

  function stop(name, why = '') {
    const script = running.get(name);
    if (!script) return Promise.resolve();
    running.delete(name);
    clearInterval(script.askingIfStillThere);
    send(IDLE, { source: name, fromAScript: true });
    if (why) problems.add(about(name), why);
    whenTheScriptsChange();
    return script.worker.terminate();
  }

  const pressTheButtonInside = (script) => {
    for (const pressed of script.pressesWhileStarting) script.worker.postMessage({ kind: 'button', ...pressed });
    script.pressesWhileStarting = [];
  };

  function isFlooding(script) {
    const now = performance.now();
    if (now - script.secondStartedAt >= 1000 || now < script.secondStartedAt) {
      script.secondStartedAt = now;
      script.messagesThisSecond = 0;
    }
    script.messagesThisSecond += 1;
    return script.messagesThisSecond > MOST_MESSAGES_IN_ONE_SECOND;
  }

  function takeAMessage(name, script, message) {
    const stillRunning = running.get(name) === script;
    if (message.kind === 'store' && (stillRunning || !running.has(name))) store.set(`${name}.${message.name}`, message.value);
    if (!stillRunning) return;
    if (message.kind === 'still here') {
      script.unansweredAsks = 0;
      return;
    }
    if (isFlooding(script)) {
      stop(name, `sent, saved or logged more than ${MOST_MESSAGES_IN_ONE_SECOND} times in one second, so it was stopped. Look for a loop, or a timer that runs far too often.`);
      return;
    }
    if (message.kind === 'uses the button') {
      script.usesTheButton = true;
      if (script.hasStarted) pressTheButtonInside(script);
      whenTheScriptsChange();
    }
    if (message.kind === 'log') {
      script.lastLog = { text: message.text, at: new Date() };
      print(`${name}: ${message.text}`);
    }
    if (message.kind === 'error') problems.add(about(name), `had an error: ${message.text}`);
    if (message.kind === 'started') {
      script.hasStarted = true;
      if (script.usesTheButton) pressTheButtonInside(script);
      whenTheScriptsChange();
    }
    if (message.kind === 'could not start') stop(name, `could not start: ${message.text}`);
    if (message.kind === 'start failed') stop(name, `had an error: ${withAFullStop(message.text)} It did not start, so it is not running.`);
    if (message.kind === 'send') sendForAScript(name, script, message);
    if (message.kind === 'take away') takeAway(message.event, name);
  }

  function sendForAScript(name, script, { event, text, picture }) {
    const result = send(event, { text, picture, source: name, fromAScript: true });
    if (result?.ok === false) problems.add(about(name), result.message);
  }

  function startAWorker(name, file, settings) {
    const worker = new Worker(RUN_ONE_SCRIPT_APART, { workerData: { fileAddress: pathToFileURL(file).href, settings, stored: store.everythingStartingWith(`${name}.`) } });
    const script = { worker, settingsAsText: JSON.stringify(settings), lastLog: null, usesTheButton: false, hasStarted: false, pressesWhileStarting: [], messagesThisSecond: 0, secondStartedAt: 0, unansweredAsks: 0, waitingToTakeOver: null };
    const whenItEnds = (why) => {
      if (script.waitingToTakeOver) script.waitingToTakeOver.ended(why);
      else if (running.get(name) === script) stop(name, why);
    };
    worker.on('message', (message) => (script.waitingToTakeOver ? script.waitingToTakeOver.take(message) : takeAMessage(name, script, message)));
    worker.on('error', (error) => whenItEnds(`stopped with an error: ${error.message}`));
    worker.on('exit', () => whenItEnds('stopped by itself. A script must not call process.exit().'));
    return script;
  }

  function run(name, script) {
    problems.solved(about(name));
    running.set(name, script);
    script.askingIfStillThere = setInterval(() => {
      script.unansweredAsks += 1;
      if (script.unansweredAsks > UNANSWERED_ASKS_BEFORE_IT_IS_STUCK) stop(name, 'stopped answering, so it was stopped. It is probably stuck in a loop that never ends.');
      else script.worker.postMessage({ kind: 'still there?' });
    }, ASK_IF_STILL_THERE_EVERY_MS);
    script.askingIfStillThere.unref();
  }

  function start(name, settings) {
    const file = findScriptFile(folder, name);
    if (!file) {
      problems.add(about(name), `is switched on in settings.json, but there is no scripts/${name}.js or scripts/${name}/${name}.js. Check the spelling.`);
      return;
    }
    run(name, startAWorker(name, file, settings));
  }

  /**
   * Starts a script with new settings beside the one that runs, which carries
   * on. What the new one says is held back until it takes over. Gives
   * { name, script, heldBack, whyNot }: whyNot is '' once its start() has
   * finished without an error, or what went wrong.
   */
  function startBeside(name, settings) {
    const script = startAWorker(name, findScriptFile(folder, name), settings);
    const heldBack = [];
    return new Promise((resolve) => {
      const decided = (whyNot) => {
        clearTimeout(givingUp);
        resolve({ name, script, heldBack, whyNot });
      };
      const givingUp = setTimeout(() => decided(`it did not finish starting within ${LONGEST_START_MS / 1000} seconds.`), LONGEST_START_MS);
      script.waitingToTakeOver = {
        take(message) {
          heldBack.push(message);
          if (message.kind === 'started') decided('');
          if (message.kind === 'could not start' || message.kind === 'start failed') decided(message.text);
        },
        ended: decided,
      };
    });
  }

  function takeOver({ name, script, heldBack }) {
    stop(name);
    script.waitingToTakeOver = null;
    run(name, script);
    for (const message of heldBack) takeAMessage(name, script, message);
  }

  return {
    namesRunning: () => [...running.keys()],
    whatEachScriptDoesWithTheButton: () => Object.fromEntries([...running].map(([name, script]) => [name, whatItDoesWithTheButton(script)])),
    lastLogOfEachScript: () => Object.fromEntries([...running].filter(([, script]) => script.lastLog).map(([name, script]) => [name, script.lastLog])),

    useSettings(scripts = {}) {
      const scriptsThereAre = new Set([...Object.keys(scripts), ...listScriptNames(folder)]);
      for (const problem of problems.list()) {
        const name = problem.about.match(/^The script "(.+)"$/)?.[1];
        if (name && !scriptsThereAre.has(name)) problems.solved(problem.about);
      }
      for (const name of running.keys()) {
        if (!scripts[name]?.on || running.get(name).settingsAsText !== JSON.stringify(scripts[name])) stop(name);
      }
      for (const [name, settings] of Object.entries(scripts)) {
        if (settings?.on && !running.has(name)) start(name, settings);
        if (!settings?.on) problems.solved(about(name));
      }
      for (const name of listScriptNames(folder).filter((scriptName) => !(scriptName in scripts))) {
        problems.add(about(name), `is in the scripts folder but not in settings.json, so it never runs. Add "${name}": { "on": true } under "scripts".`);
      }
    },

    /**
     * Before settings changed on the page are saved: each script that is on
     * and gets new settings starts with them beside the one that runs. Only
     * when every one has started do they take over. Gives '' then, or why
     * not in the script's own words, and the ones that run carry on as they were.
     */
    async startTheChangedOnesFirst(before = {}, after = {}) {
      const isChanged = (name) => after[name]?.on === true && JSON.stringify(before[name]) !== JSON.stringify(after[name]) && findScriptFile(folder, name);
      const started = await Promise.all(Object.keys(after).filter(isChanged).map((name) => startBeside(name, after[name])));
      const failed = started.find(({ whyNot }) => whyNot);
      if (!failed) {
        for (const one of started) takeOver(one);
        return '';
      }
      for (const { script } of started) script.worker.terminate();
      return `Not saved: the script "${failed.name}" cannot start with that. It says: ${failed.whyNot}`;
    },

    startAgain(name, scripts = {}) {
      stop(name);
      if (scripts[name]?.on) start(name, scripts[name]);
    },

    pressButtonFor(name, press, heldSeconds = 0) {
      const script = running.get(name);
      if (!script) return 'not running';
      const doesWithTheButton = whatItDoesWithTheButton(script);
      if (doesWithTheButton === 'starting') {
        script.pressesWhileStarting.push({ press, heldSeconds });
        return 'pressed';
      }
      if (doesWithTheButton === 'does not use the button') return doesWithTheButton;
      script.worker.postMessage({ kind: 'button', press, heldSeconds });
      return 'pressed';
    },

    tellWhatHappened(event, { text = '', source = '' } = {}) {
      for (const [name, script] of running) if (name !== source) script.worker.postMessage({ kind: 'event', event, text, source });
    },

    stopAll: () => Promise.all([...running.keys()].map((name) => stop(name))),
  };
}
