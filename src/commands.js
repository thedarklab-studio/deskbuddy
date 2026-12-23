import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { listFacePacks } from './load-faces.js';
import { DEFAULT_PORT } from './local-server.js';
import { loadEverything, runTictacBuddy } from './run-tictac-buddy.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SEND_TIMEOUT_MS = 1500;

const RUN = 'node bin/tictac-buddy.js';

const HELP = `tictac buddy: an open source buddy for your desk that is easy to extend and customize.

  ${RUN} start
      Start it. Opens a preview at http://localhost:${DEFAULT_PORT}, with the settings.
  ${RUN} send <event>
      Tell it something happened, e.g. ${RUN} send working
      --text "..."     show a line of text with the face
      --icon <name>    show an icon beside the text (see: ${RUN} icons)
      --source <name>  say who is speaking (without it: the icon's name)
      --quiet          print nothing, for when another program runs this
  ${RUN} press
      Press the button. --held <seconds> holds it, e.g. --held 3. --twice is a double press
  ${RUN} events | faces | icons | packs
      List the events it can show, the faces, the icons or the face packs.
  ${RUN} help
      Show this.

Faces live in faces/<pack name>/. Everything else is in settings.json. See README.md.`;

async function sendEvent(event, { text = '', icon = '', source = '', quiet = false }) {
  const say = (text) => { if (!quiet) console.error(text); };
  if (!event) {
    say(`Say which event, e.g. ${RUN} send working. See them with: ${RUN} events`);
    return quiet ? 0 : 1;
  }
  try {
    const response = await fetch(`http://127.0.0.1:${DEFAULT_PORT}/event`, {
      method: 'POST', body: JSON.stringify({ event, text, icon, source }), signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
    });
    const result = await response.json();
    if (!result.ok) say(result.message);
    else if (!quiet) console.log(result.answer);
    if (result.warning) say(result.warning);
    return result.ok || quiet ? 0 : 1;
  } catch {
    say(`Tictac buddy is not running. Start it first with: ${RUN} start`);
    return quiet ? 0 : 1;
  }
}

async function pressTheButton(heldSeconds, twice = false) {
  try {
    const response = await fetch(`http://127.0.0.1:${DEFAULT_PORT}/button`, { method: 'POST', body: JSON.stringify({ heldSeconds: Number(heldSeconds) || 0, twice }), signal: AbortSignal.timeout(SEND_TIMEOUT_MS) });
    const { started } = await response.json();
    console.log(started ? `The button started "${started}".` : 'That press is set to nothing. Change it on the preview page or under "button" in settings.json.');
    return 0;
  } catch {
    console.error(`Tictac buddy is not running. Start it first with: ${RUN} start`);
    return 1;
  }
}

export async function runCommand(args) {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    strict: false,
    options: { text: { type: 'string' }, icon: { type: 'string' }, source: { type: 'string' }, quiet: { type: 'boolean' }, held: { type: 'string' }, twice: { type: 'boolean' } },
  });
  const [command, event] = positionals;
  try {
    if (command === 'start') return await runTictacBuddy(ROOT);
    if (command === 'send') return await sendEvent(event, values);
    if (command === 'press') return await pressTheButton(values.held, values.twice === true);
    if (command === 'events') { console.log([...loadEverything(ROOT).events.keys()].join('\n')); return 0; }
    if (command === 'faces') {
      for (const face of loadEverything(ROOT).faces.values()) console.log(face.name.padEnd(14) + face.description);
      return 0;
    }
    if (command === 'packs') { console.log(listFacePacks(join(ROOT, 'faces')).join('\n')); return 0; }
    if (command === 'icons') {
      for (const item of loadEverything(ROOT).icons.values()) console.log(item.name.padEnd(14) + item.description);
      return 0;
    }
    console.log(HELP);
    return command && command !== 'help' ? 1 : 0;
  } catch (error) {
    console.error(`tictac buddy: ${error.message}`);
    return 1;
  }
}
