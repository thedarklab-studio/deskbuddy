import { parentPort, workerData } from 'node:worker_threads';

const { fileAddress, settings, stored } = workerData;
const LONGEST_TEXT = 1000;
const tellDeskBuddy = (message) => parentPort.postMessage(message);
const asShortText = (text) => String(text ?? '').slice(0, LONGEST_TEXT);
const sayWhatWentWrong = (error) => tellDeskBuddy({ kind: 'error', text: String(error?.message ?? error) });
let doWhenButtonIsPressed = null;
let doWhenSomethingHappens = null;

process.on('uncaughtException', sayWhatWentWrong);

const whatAScriptGets = {
  settings,
  send: (event, details = {}) => tellDeskBuddy({ kind: 'send', event: String(event), text: asShortText(details.text), picture: details.picture ?? null }),
  takeAway: (event) => tellDeskBuddy({ kind: 'take away', event: String(event) }),
  whenButtonIsPressed(doThis) {
    doWhenButtonIsPressed = doThis;
    tellDeskBuddy({ kind: 'uses the button' });
  },
  whenSomethingHappens(doThis) { doWhenSomethingHappens = doThis; },
  store: {
    get: (name) => stored[name],
    set(name, value) {
      try {
        if (JSON.stringify(value) === undefined) throw new Error('nothing to keep');
      } catch {
        throw new Error(`store.set("${name}", ...) can only keep text, numbers, true or false, and lists or objects of those.`);
      }
      stored[name] = value;
      tellDeskBuddy({ kind: 'store', name: String(name), value });
    },
  },
  log: (text) => tellDeskBuddy({ kind: 'log', text: asShortText(text) }),
};

async function run(doThis, ...details) {
  try {
    await doThis?.(...details);
  } catch (error) {
    sayWhatWentWrong(error);
  }
}

parentPort.on('message', (message) => {
  if (message.kind === 'still there?') tellDeskBuddy({ kind: 'still here' });
  if (message.kind === 'button') run(doWhenButtonIsPressed, message.press, message.heldSeconds);
  if (message.kind === 'event') run(doWhenSomethingHappens, message.event, { text: message.text, source: message.source });
});

async function loadTheScript() {
  const script = await import(fileAddress);
  if (typeof script.start !== 'function') throw new Error('it does not export start(). Add: export function start({ settings, send }) { ... }');
  return script.start;
}

/** Runs start(). When it fails, also an async one that fails at once, the script did not start. */
async function startTheScript(start) {
  try {
    const finished = start(whatAScriptGets);
    await Promise.race([finished, new Promise((resolve) => { setImmediate(resolve); })]);
    Promise.resolve(finished).catch(sayWhatWentWrong);
  } catch (error) {
    tellDeskBuddy({ kind: 'start failed', text: String(error?.message ?? error) });
    return;
  }
  tellDeskBuddy({ kind: 'started' });
}

const start = await loadTheScript().catch((error) => {
  tellDeskBuddy({ kind: 'could not start', text: String(error?.message ?? error) });
  return null;
});
if (start) await startTheScript(start);
