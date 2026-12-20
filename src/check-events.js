import { IDLE } from './decide-what-is-on-screen.js';
import { problemInSettings } from './problem-in-settings.js';

export const EVENT_OPTION_WHEN_LEFT_OUT = { face: '', topRow: '', bigText: false, label: '', seconds: 0, urgent: false, onlyWhenNothingElse: false, icon: '', showText: true, showIcon: true };

export const EVENT_OPTIONS = {
  face: 'The face that takes the screen',
  topRow: 'The icon that sits in the top row, over whatever face is showing',
  bigText: 'The text it is sent with fills the screen',
  label: 'A word on the bottom line. With text it reads "Working: Bash"',
  seconds: 'How long it shows. 0 means it stays until something else is sent',
  urgent: 'It needs you: nothing else covers it',
  onlyWhenNothingElse: 'Shows only while nothing else is going on',
  icon: 'The icon beside the bottom line. None means the one that is sent with it',
  showText: 'Show the text it is sent with',
  showIcon: 'Show an icon beside the bottom line',
};

function fillInEveryOption(options) {
  return {
    face: options.face || null,
    topRow: options.topRow || null,
    bigText: options.bigText === true,
    seconds: options.seconds > 0 ? options.seconds : null,
    icon: options.icon || null,
    showText: options.showText !== false,
    showIcon: options.showIcon !== false,
    urgent: options.urgent === true,
    onlyWhenNothingElse: options.onlyWhenNothingElse === true,
    label: typeof options.label === 'string' ? options.label.trim() : '',
  };
}

const hasSensibleSeconds = (options) => options.seconds === undefined || (typeof options.seconds === 'number' && options.seconds >= 0);

/** What is wrong with one event, said for settings.json and for the page, or null. */
function whatIsWrongWithAnEvent(name, options, look, faceNames, iconNames) {
  const about = `settings.json: the event "${name}"`;
  const iconsYouHave = iconNames.join(', ') || 'none yet';
  const places = [look.face !== null && '"face"', look.topRow !== null && '"topRow"', look.bigText && '"bigText"'].filter(Boolean);
  const choices = `"face": "<one of: ${faceNames.join(', ')}>", or "topRow": "<one of: ${iconNames.join(', ') || 'no icons yet'}>", or both, or "bigText": true`;
  if (name === IDLE) return problemInSettings(`${about} is built in: sending "${IDLE}" takes away what its source was showing. Take "${IDLE}" out of "events". When nothing is going on the face is ${IDLE}.json in the face pack.`, `There is an event called "${IDLE}", but ${IDLE} is built in. Take that event out first.`);
  if (!hasSensibleSeconds(options)) return problemInSettings(`${about} has "seconds": ${JSON.stringify(options.seconds)}. Give it a number of seconds, 0 or more: 0 means it stays until something else is sent.`, 'Seconds must be 0 or more: 0 means it stays until something else is sent.');
  if (places.length === 0) return problemInSettings(`${about} does not say where it shows. Give it ${choices}.`, 'An event has to show somewhere. Switch on another place first.');
  if (look.bigText && places.length > 1) return problemInSettings(`${about} has ${places.join(' and ')}. "bigText" fills the whole screen, so it stands alone. Keep "bigText" by itself, or take it out: "face" and "topRow" may go together.`, 'Big text fills the whole screen, so it goes alone. Switch big text off first.');
  if (look.urgent && look.onlyWhenNothingElse) return problemInSettings(`${about} has "urgent": true and "onlyWhenNothingElse": true. They say the opposite: urgent covers everything, the other waits until nothing else is going on. Set one of them to false.`, 'An event cannot be urgent and also wait until nothing else is going on. Switch one of them off.');
  if (look.face !== null && !faceNames.includes(look.face)) return problemInSettings(`${about} wants the face "${look.face}", but there is no ${look.face}.json in the faces folder. Faces you have: ${faceNames.join(', ')}.`, `There is no face called "${look.face}". Pick one from the list.`);
  if (look.topRow !== null && !iconNames.includes(look.topRow)) return problemInSettings(`${about} wants the icon "${look.topRow}" in the top row, but there is no ${look.topRow}.json in the icons folder. Icons you have: ${iconsYouHave}.`, `There is no icon called "${look.topRow}". Pick one from the list.`);
  if (look.icon !== null && !iconNames.includes(look.icon)) return problemInSettings(`${about} wants the icon "${look.icon}", but there is no ${look.icon}.json in the icons folder. Icons you have: ${iconsYouHave}.`, `There is no icon called "${look.icon}". Pick one from the list.`);
  return null;
}

export function checkEvents(events, faceNames, iconNames = []) {
  const looks = new Map();
  for (const [name, written] of Object.entries(events ?? {})) {
    const options = typeof written === 'string' ? { face: written } : written ?? {};
    const look = fillInEveryOption(options);
    const wrong = whatIsWrongWithAnEvent(name, options, look, faceNames, iconNames);
    if (wrong) throw wrong;
    looks.set(name, look);
  }
  return looks;
}
