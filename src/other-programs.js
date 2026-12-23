import { isGroupOfSettings } from './load-settings.js';
import { problemInSettings } from './problem-in-settings.js';

/** The name a program sends itself under: "some-tool" for the source "some-tool:session-1", or its icon when it sends no source. */
export const nameOfTheProgram = (source, icon) => (source || icon).split(':')[0];

/** The names of the programs that are switched off under "otherPrograms" in settings.json. */
export function findSwitchedOffPrograms(otherPrograms = {}) {
  if (!isGroupOfSettings(otherPrograms)) throw problemInSettings('settings.json: "otherPrograms" must be a list of programs, like "otherPrograms": { "<name>": { "on": true } }.', 'The list of other programs cannot be read.');
  for (const [name, program] of Object.entries(otherPrograms)) {
    if (typeof program?.on !== 'boolean') throw problemInSettings(`settings.json: under "otherPrograms", "${name}" must be { "on": true } or { "on": false }.`, `The switch of "${name}" must be on or off.`);
  }
  return new Set(Object.keys(otherPrograms).filter((name) => !otherPrograms[name].on));
}

export const answerWhenSwitchedOff = (name) => `${name} is switched off on the settings page, so its messages do not show.`;
