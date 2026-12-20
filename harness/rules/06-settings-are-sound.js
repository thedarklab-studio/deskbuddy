// settings.json is the one place that says everything, so this is the one
// rule that reads it: the face pack, the button, the events and the scripts.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { importFromProject, listFolders, readJson } from '../read-the-project.js';

const NEEDED_EVENTS = ['working', 'needs-you', 'done'];
const BUILT_IN_EVENT = 'idle';
const EVENT_NAME = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;
const BUTTON_PRESSES = ['shortPress', 'doublePress', 'hold'];
const BUTTON_DOES_NOTHING = 'nothing';
const SEND_WITH_A_NAME = /(?<![.\w])send\(\s*['"]([\w-]+)['"]/g;
const namesOf = (group) => Object.keys(group !== null && typeof group === 'object' ? group : {});

function checkTheFacePack(root, settings) {
  const packs = listFolders(root, 'faces');
  const pack = settings.facePack ?? 'default';
  return packs.includes(pack) ? [] : [{ where: 'settings.json', problem: `asks for the face pack "${pack}", which does not exist`, fix: `Use one of: ${packs.join(', ')}.` }];
}

async function checkTheEvents(root, settings) {
  const { loadFacesFromFolder, DEFAULT_FACE_PACK } = await importFromProject(root, 'src/load-faces.js');
  const { loadIconsFromFolder } = await importFromProject(root, 'src/load-icons.js');
  const { checkEvents, EVENT_OPTIONS } = await importFromProject(root, 'src/check-events.js');
  const problems = [];
  try {
    checkEvents(settings.events, [...loadFacesFromFolder(join(root, 'faces', DEFAULT_FACE_PACK)).keys()], [...loadIconsFromFolder(join(root, 'icons')).keys()]);
  } catch (error) {
    problems.push({ where: 'settings.json', problem: error.message, fix: 'Do what it says, in settings.json.' });
  }
  for (const [event, value] of Object.entries(settings.events ?? {})) {
    const where = `settings.json, the event "${event}"`;
    if (!EVENT_NAME.test(event)) problems.push({ where, problem: 'is not a lowercase-with-dashes name', fix: 'Rename it like "needs-you".' });
    if (value === null || typeof value !== 'object') {
      problems.push({ where, problem: 'is not written as { "face": "..." }', fix: `Write it like "${event}": { "face": "<a face in faces/default/>", "label": "<a word or two>" }.` });
      continue;
    }
    for (const option of Object.keys(value).filter((name) => !(name in EVENT_OPTIONS))) {
      problems.push({ where, problem: `has an unknown option "${option}"`, fix: `Check the spelling. The options are: ${Object.entries(EVENT_OPTIONS).map(([name, means]) => `"${name}" (${means})`).join('; ')}.` });
    }
    if (value.urgent === true && value.onlyWhenNothingElse === true) problems.push({ where, problem: 'is both "urgent" and "onlyWhenNothingElse"', fix: 'Keep one: urgent shows above everything, onlyWhenNothingElse below everything.' });
  }
  for (const event of NEEDED_EVENTS.filter((name) => !namesOf(settings.events).includes(name))) {
    problems.push({ where: 'settings.json', problem: `has no event called "${event}"`, fix: `Put "${event}" back under "events". Other programs send it.` });
  }
  return problems;
}

/** Every .js file of one script: the file itself, or everything in its folder. */
function readTheFilesOf(root, scriptFile) {
  const folder = dirname(scriptFile);
  const files = folder.endsWith('scripts') ? [scriptFile] : readdirSync(folder).filter((name) => name.endsWith('.js')).map((name) => join(folder, name));
  return files.map((file) => readFileSync(file, 'utf8')).join('\n');
}

async function checkTheScripts(root, settings) {
  const { findScriptFile, listScriptNames } = await importFromProject(root, 'src/run-scripts.js');
  const folder = join(root, 'scripts');
  const problems = [];
  for (const name of namesOf(settings.scripts)) {
    const file = findScriptFile(folder, name);
    if (!file) {
      problems.push({ where: 'settings.json', problem: `lists the script "${name}", but there is no scripts/${name}.js or scripts/${name}/${name}.js`, fix: 'Fix the name, or remove the entry.' });
      continue;
    }
    const code = await importFromProject(root, file.slice(root.length + 1)).catch((error) => ({ error }));
    if (code.error) problems.push({ where: `scripts/${name}.js`, problem: `does not load (${code.error.message})`, fix: 'Fix the error. Scripts use only what comes with Node.' });
    else if (typeof code.start !== 'function') problems.push({ where: `scripts/${name}.js`, problem: 'does not export start()', fix: 'Add: export function start({ settings, send }) { ... }' });
    for (const [, event] of readTheFilesOf(root, file).matchAll(SEND_WITH_A_NAME)) {
      if (event !== BUILT_IN_EVENT && !namesOf(settings.events).includes(event)) problems.push({ where: `scripts/${name}.js`, problem: `sends "${event}", but settings.json has no event called that`, fix: `Add "${event}" under "events" in settings.json and say where it shows: { "face": "<a face in faces/default/>", "label": "<a word or two>" }, or { "topRow": "<an icon in icons/>" }, or { "bigText": true }.` });
    }
  }
  for (const name of listScriptNames(folder).filter((scriptName) => !namesOf(settings.scripts).includes(scriptName))) {
    problems.push({ where: `scripts/${name}.js`, problem: 'is not in settings.json, so it never runs', fix: `Add "${name}": { "on": true } under "scripts" in settings.json.` });
  }
  return problems;
}

function checkTheButton(root, settings) {
  const problems = [];
  for (const press of BUTTON_PRESSES) {
    const name = settings.button?.[press];
    if (name === undefined || name === BUTTON_DOES_NOTHING || namesOf(settings.scripts).includes(name)) continue;
    problems.push({ where: `settings.json, the button's "${press}"`, problem: `is set to "${name}", which is not a script in settings.json`, fix: `Use "${BUTTON_DOES_NOTHING}" or one of: ${namesOf(settings.scripts).join(', ')}.` });
  }
  return problems;
}

export const rule = {
  id: 'settings-are-sound',
  says: `settings.json is valid. The face pack exists. Every event says where it shows (a face, a "topRow" icon or "bigText") and uses only known options, and the standard events (${NEEDED_EVENTS.join(', ')}) are there. Every script in it has its file, every script file is in it, and a script only sends events that are in it. The button names real scripts.`,
  why: 'settings.json is the one place that says everything. A wrong name in it does nothing and shows no error: a script that never runs, an event that never shows, a press that starts nothing.',
  async check({ root }) {
    const file = readJson(root, 'settings.json');
    if (file.error) return [{ where: 'settings.json', problem: file.error, fix: 'Fix the JSON.' }];
    if (!existsSync(join(root, 'scripts'))) return [{ where: 'scripts/', problem: 'is missing', fix: 'Put the scripts folder back.' }];
    return [...checkTheFacePack(root, file.data), ...await checkTheEvents(root, file.data), ...await checkTheScripts(root, file.data), ...checkTheButton(root, file.data)];
  },
};
