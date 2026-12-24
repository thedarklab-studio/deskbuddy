import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { loadFacePack, listFacePacks, DEFAULT_FACE_PACK } from './load-faces.js';
import { whatIsWrongWithTheButtonInBothWords, whatTheButtonDoesNotUse } from './button.js';
import { createTheButtonsAnswers } from './button-answers.js';
import { problemInSettings } from './problem-in-settings.js';
import { loadIconsFromFolder } from './load-icons.js';
import { checkEvents } from './check-events.js';
import { findSwitchedOffPrograms } from './other-programs.js';
import { Buddy, IDLE } from './decide-what-is-on-screen.js';
import { startLocalServer, DEFAULT_PORT } from './local-server.js';
import { createBrowserPreview } from './browser-preview.js';
import { createScriptRunner } from './run-scripts.js';
import { createProblemList } from './problems.js';
import { watchForEdits } from './watch-for-edits.js';
import { createStore } from './store.js';
import { createNewVersionLookout } from './new-version.js';
import { sayThatItIsAlreadyRunning } from './already-running.js';
import { loadSettings, readSettingsFileOnly } from './load-settings.js';
import { drawSettingsPage } from './settings-page.js';
import { inTheWordsOfTheScripts, readTheWordsOfTheScripts } from './script-words.js';
import { createPageSettingsChanger } from './change-settings-from-the-page.js';
import { writeProblemsInTheLog } from './problems-in-the-log.js';
import { createCappedLog } from './device/core/capped-log.js';
import { createDeviceLink } from './device/core/device-link.js';
import { createLogFile } from './device/adapters/log-file.js';
import { createRealClock } from './device/adapters/real-clock.js';
import { serialPortsForThisComputer } from './device/adapters/serial-ports-on-mac-and-linux.js';
import { createSerialPortsOnWindows } from './device/adapters/serial-ports-on-windows.js';

const THE_BUTTON_IN_SETTINGS = 'The button in settings.json';
const WHAT_YOU_EDITED = 'What you edited';
const THE_LOG_FILE = 'The log file';

function listFoldersIn(folder) {
  if (!existsSync(folder)) return [];
  return readdirSync(folder, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort();
}

function checkEverything(root, settings) {
  const faces = loadFacePack(join(root, 'faces'), settings.facePack ?? DEFAULT_FACE_PACK);
  const icons = loadIconsFromFolder(join(root, 'icons'));
  if (!faces.has(IDLE)) throw new Error(`There must be a face called "${IDLE}": faces/${DEFAULT_FACE_PACK}/${IDLE}.json is missing.`);
  const wrongWithTheButton = whatIsWrongWithTheButtonInBothWords(settings.button);
  if (wrongWithTheButton) throw problemInSettings(`settings.json: under "button", ${wrongWithTheButton.forTheFile}`, wrongWithTheButton.onThePage);
  return { settings, faces, icons, events: checkEvents(settings.events, [...faces.keys()], [...icons.keys()]), switchedOffPrograms: findSwitchedOffPrograms(settings.otherPrograms) };
}

function startWatching(root, whenEdited, print) {
  try {
    return watchForEdits(root, { files: ['settings.json', 'secrets.json'], folders: ['scripts', 'faces', 'icons'] }, whenEdited);
  } catch (error) {
    print(`cannot notice files you edit while it runs (${error.message}). Stop and start tictac buddy after you edit one.`);
    return () => {};
  }
}

export const loadEverything = (root) => checkEverything(root, loadSettings(root));

/** Run tictac buddy until Ctrl+C. A setting changed on the page is checked, saved and used straight away: nothing else stops or starts again. */
export async function runTictacBuddy(root) {
  const print = (text) => console.error(`tictac buddy: ${text}`);
  const clock = createRealClock();
  const logFile = createLogFile({
    folder: join(root, 'logs'),
    whenItCannotWrite: (code) => problems.add(THE_LOG_FILE, `logs/tictac-buddy.log cannot be written (${code}), so tictac buddy carries on without its log.`),
  });
  const log = createCappedLog({ file: logFile, clock });
  const problems = createProblemList(print, writeProblemsInTheLog(log));
  const noteAnErrorInTictacBuddyItself = (error) => problems.add('Tictac buddy', `had an error: ${String(error?.stack ?? error).split('\n').slice(0, 2).join(' ')}`);
  let now = loadEverything(root);
  const newVersionLookout = createNewVersionLookout(root);
  const preview = createBrowserPreview({
    getWhatToTellYourAgent: newVersionLookout.whatToTellYourAgent,
    getEvents: () => [...now.events.keys()],
    getIcons: () => [...now.icons.keys()],
    getSettingsPage: () => drawSettingsPage(settingsFileOrNothing(), {
      scriptWords: wordsOfTheScripts(),
      problems: problems.list(),
      lastLogs: scripts.lastLogOfEachScript(),
      choices: { facePacks: listFacePacks(join(root, 'faces')), faces: [...now.faces.keys()], icons: [...now.icons.keys()], whatEachScriptDoesWithTheButton: scripts.whatEachScriptDoesWithTheButton() },
      otherPrograms: listFoldersIn(join(root, 'other-programs')),
    }),
  });
  const wordsOfTheScripts = () => readTheWordsOfTheScripts(join(root, 'scripts'), settingsFileOrNothing().scripts);
  const settingsFileOrNothing = () => {
    try {
      return readSettingsFileOnly(root);
    } catch {
      return {};
    }
  };
  const deviceLink = createDeviceLink({
    serialPorts: process.platform === 'win32' ? createSerialPortsOnWindows() : serialPortsForThisComputer(), clock, log, problems,
    pressButton: (heldSeconds) => pressButton(heldSeconds),
    whenStatusChanges: (status) => {
      console.log(status.text);
      preview.showDeviceStatus(status);
    },
  });
  preview.showDeviceStatus(deviceLink.status());
  const buddy = new Buddy({ ...now, displays: [preview, deviceLink] });
  const store = createStore(join(root, 'store.json'), (text) => problems.add('store.json', text));
  const scripts = createScriptRunner({ folder: join(root, 'scripts'), send: (event, details) => buddy.handleEvent(event, details), takeAway: (event, source) => buddy.takeAway(event, source), store, print, problems, whenTheScriptsChange: () => theButton.lookAgain() });
  buddy.whenSomethingHappens(scripts.tellWhatHappened);

  const lookAtTheButtonAgain = () => {
    const unused = whatTheButtonDoesNotUse(now.settings.button);
    if (unused) problems.add(THE_BUTTON_IN_SETTINGS, unused);
    else problems.solved(THE_BUTTON_IN_SETTINGS);
    theButton.lookAgain();
  };

  const use = (checked) => {
    now = checked;
    buddy.useSettings(now);
    scripts.useSettings(now.settings.scripts);
    lookAtTheButtonAgain();
  };
  const changeSettings = createPageSettingsChanger({ root, checkEverything: (settings) => checkEverything(root, settings), scripts, getSettingsInUse: () => now.settings, use });
  const changeSettingFromThePage = (changes) => changeSettings(changes).catch((error) => { throw new Error(inTheWordsOfTheScripts(error.message, wordsOfTheScripts())); });

  const scriptsEditedAndNotStartedAgain = new Set();
  const useWhatWasEditedByHand = (edited) => {
    for (const path of edited.filter((name) => name.startsWith('scripts/'))) scriptsEditedAndNotStartedAgain.add(path.split('/')[1].replace(/\.js$/, ''));
    try {
      now = loadEverything(root);
    } catch (error) {
      problems.add(WHAT_YOU_EDITED, `cannot be used, so tictac buddy keeps what it had. ${error.message}`);
      return;
    }
    problems.solved(WHAT_YOU_EDITED);
    buddy.useSettings(now);
    for (const name of scriptsEditedAndNotStartedAgain) scripts.startAgain(name, now.settings.scripts);
    scriptsEditedAndNotStartedAgain.clear();
    scripts.useSettings(now.settings.scripts);
    lookAtTheButtonAgain();
  };

  const theButton = createTheButtonsAnswers({ problems, scripts, getSettings: () => now.settings });
  const pressButton = theButton.press;
  const pressButtonFromThePage = (...press) => {
    const pressed = pressButton(...press);
    return { ...pressed, answer: inTheWordsOfTheScripts(pressed.answer, wordsOfTheScripts()) };
  };

  let server;
  try {
    server = await startLocalServer({ buddy, port: DEFAULT_PORT, preview, changeSetting: changeSettingFromThePage, pressButton: pressButtonFromThePage, getProblems: problems.list, getDeviceStatus: deviceLink.status, version: newVersionLookout.version });
  } catch (error) {
    if (error.code !== 'EADDRINUSE') throw error;
    console.error(await sayThatItIsAlreadyRunning(newVersionLookout.version, DEFAULT_PORT));
    return 1;
  }
  try {
    buddy.start();
    deviceLink.start();
    scripts.useSettings(now.settings.scripts);
    lookAtTheButtonAgain();
  } catch (error) {
    deviceLink.stop();
    await scripts.stopAll();
    await server.close();
    throw error;
  }
  const stopWatching = startWatching(root, useWhatWasEditedByHand, print);
  newVersionLookout.start();
  process.on('uncaughtException', noteAnErrorInTictacBuddyItself);
  process.on('unhandledRejection', noteAnErrorInTictacBuddyItself);
  console.log(`Tictac buddy is running. Open http://localhost:${DEFAULT_PORT} to see the face and change settings.`);
  console.log(`${deviceLink.status().text} Press Ctrl+C to stop.`);
  if (scripts.namesRunning().length) console.log(`Scripts running: ${scripts.namesRunning().join(', ')}. Switch them off on the preview page or in settings.json.`);

  await new Promise((resolve) => { process.once('SIGINT', resolve); });
  newVersionLookout.stop();
  stopWatching();
  await scripts.stopAll();
  buddy.stop();
  deviceLink.stop();
  log.finish();
  await server.close();
  return 0;
}
