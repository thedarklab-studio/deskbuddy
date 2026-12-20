export const BUTTON_DOES_NOTHING = 'nothing';
export const BUTTON_PRESSES = ['shortPress', 'doublePress', 'hold'];
export const BUTTON_TIMES = ['doublePressWithinSeconds', 'holdAfterSeconds'];
export const DEFAULT_DOUBLE_PRESS_WITHIN_SECONDS = 0.4;
export const DEFAULT_HOLD_SECONDS = 1;

const LEAST_SECONDS_OF_A_BUTTON_TIME = 0.1;
export const MOST_SECONDS_BETWEEN_A_DOUBLE_PRESS = 2;
export const MOST_SECONDS_BEFORE_A_HOLD = 10;

const holdAfter = (buttonSettings) => buttonSettings?.holdAfterSeconds ?? DEFAULT_HOLD_SECONDS;
const doublePressWithin = (buttonSettings) => buttonSettings?.doublePressWithinSeconds ?? DEFAULT_DOUBLE_PRESS_WITHIN_SECONDS;

const CHECKS_OF_THE_BUTTON = [
  {
    isWrong: (buttonSettings) => !(holdAfter(buttonSettings) >= LEAST_SECONDS_OF_A_BUTTON_TIME),
    forTheFile: `"holdAfterSeconds" must be at least ${LEAST_SECONDS_OF_A_BUTTON_TIME}, or every press is a hold and a short press can never happen.`,
    onThePage: `The seconds before a press is a hold must be at least ${LEAST_SECONDS_OF_A_BUTTON_TIME}, or every press is a hold and a short press can never happen.`,
  },
  {
    isWrong: (buttonSettings) => !(doublePressWithin(buttonSettings) >= LEAST_SECONDS_OF_A_BUTTON_TIME),
    forTheFile: `"doublePressWithinSeconds" must be at least ${LEAST_SECONDS_OF_A_BUTTON_TIME}, or a double press can never happen.`,
    onThePage: `The seconds between the two presses of a double press must be at least ${LEAST_SECONDS_OF_A_BUTTON_TIME}, or a double press can never happen.`,
  },
  {
    isWrong: (buttonSettings) => doublePressWithin(buttonSettings) > MOST_SECONDS_BETWEEN_A_DOUBLE_PRESS,
    forTheFile: `"doublePressWithinSeconds" can be at most ${MOST_SECONDS_BETWEEN_A_DOUBLE_PRESS}: a short press waits that long before it counts, to see if a second one follows.`,
    onThePage: `A double press can be at most ${MOST_SECONDS_BETWEEN_A_DOUBLE_PRESS} seconds apart: a short press waits that long before it counts.`,
  },
  {
    isWrong: (buttonSettings) => holdAfter(buttonSettings) > MOST_SECONDS_BEFORE_A_HOLD,
    forTheFile: `"holdAfterSeconds" can be at most ${MOST_SECONDS_BEFORE_A_HOLD}: nobody holds a button longer.`,
    onThePage: `A hold can start at most ${MOST_SECONDS_BEFORE_A_HOLD} seconds in: nobody holds a button longer.`,
  },
];

/** What is wrong with the times of the button, for the file and for the page: { forTheFile, onThePage }, or null. */
export function whatIsWrongWithTheButtonInBothWords(buttonSettings) {
  const wrong = CHECKS_OF_THE_BUTTON.find((check) => check.isWrong(buttonSettings));
  return wrong ? { forTheFile: wrong.forTheFile, onThePage: wrong.onThePage } : null;
}

export const whatIsWrongWithTheButton = (buttonSettings) => whatIsWrongWithTheButtonInBothWords(buttonSettings)?.forTheFile ?? '';

/** Lines under "button" that the button does not have, such as "longHold" from before: they do nothing, so the person is told to delete them. */
export function whatTheButtonDoesNotUse(buttonSettings) {
  const unused = Object.keys(buttonSettings ?? {}).filter((name) => ![...BUTTON_PRESSES, ...BUTTON_TIMES].includes(name));
  if (unused.length === 0) return '';
  const names = unused.map((name) => `"${name}"`);
  const listed = names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
  const whichDo = unused.length === 1 ? 'which does nothing. Delete that line' : `which do nothing. Delete those ${unused.length} lines`;
  return `has ${listed}, ${whichDo}: the button has a short press, a double press and a hold.`;
}

export function whichPressItWas(buttonSettings, heldSeconds) {
  const seconds = Number(heldSeconds) || 0;
  return seconds >= holdAfter(buttonSettings) ? 'hold' : 'shortPress';
}

export function whatThePressStarts(buttonSettings, heldSeconds) {
  const name = buttonSettings?.[whichPressItWas(buttonSettings, heldSeconds)];
  return typeof name === 'string' && name && name !== BUTTON_DOES_NOTHING ? name : null;
}

export function whichScriptAPressStarts(buttonSettings, press) {
  const name = buttonSettings?.[press];
  return typeof name === 'string' && name && name !== BUTTON_DOES_NOTHING ? name : null;
}

/**
 * The button. It is told how long each press was held and works out which
 * press that was. A short press only waits to see if a second one follows
 * when the double press is set to a script, so it is instant for everyone else.
 *   getButtonSettings()            the "button" part of settings.json, as it is now
 *   startThePress(press, seconds)  starts what that press is set to; gives { press, started }
 */
export function createButton(getButtonSettings, startThePress) {
  let shortPressWaiting = null;
  return function pressTheButton(heldSeconds, { twice = false } = {}) {
    const buttonSettings = getButtonSettings();
    const press = whichPressItWas(buttonSettings, heldSeconds);
    if (press !== 'shortPress' || !whichScriptAPressStarts(buttonSettings, 'doublePress')) return startThePress(press, heldSeconds);
    if (twice || shortPressWaiting) {
      clearTimeout(shortPressWaiting);
      shortPressWaiting = null;
      return startThePress('doublePress', heldSeconds);
    }
    shortPressWaiting = setTimeout(() => {
      shortPressWaiting = null;
      startThePress('shortPress', heldSeconds);
    }, doublePressWithin(buttonSettings) * 1000);
    return { press, started: whichScriptAPressStarts(buttonSettings, press), waitsToSeeIfItIsADoublePress: true };
  };
}
