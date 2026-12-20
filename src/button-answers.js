import { createButton, DEFAULT_DOUBLE_PRESS_WITHIN_SECONDS, whichScriptAPressStarts } from './button.js';

const THE_BUTTON = 'The button';
const PRESS_IN_WORDS = { shortPress: 'a short press', doublePress: 'a double press', hold: 'a hold' };
const withACapital = (words) => words.charAt(0).toUpperCase() + words.slice(1);

/** Why a press set to this script does nothing, in words that follow "but", or '' when it works. */
function whyItDoesNothing(name, scriptSettings, doesWithTheButton) {
  if (doesWithTheButton === 'does not use the button') return 'that script does not use the button. It needs whenButtonIsPressed(...) inside its start().';
  if (doesWithTheButton) return '';
  if (scriptSettings?.[name]?.on !== true) return 'that script is not running. Switch it on under "scripts" in settings.json.';
  return `that script is not running. The problem about the script "${name}" says why.`;
}

/**
 * The button: what each press does, said in words, and the problem when a
 * press does nothing. That problem is looked at again whenever the settings
 * or the scripts change, so it goes when its cause does.
 *   problems     the problem list
 *   scripts      the script runner
 *   getSettings  the settings in use now
 */
export function createTheButtonsAnswers({ problems, scripts, getSettings }) {
  const wrongWithEachPress = new Map(); // one press that works must not hide what is wrong with another
  const scriptOf = (press) => whichScriptAPressStarts(getSettings().button, press);

  function whyThePressDoesNothing(press) {
    const name = scriptOf(press);
    return name ? whyItDoesNothing(name, getSettings().scripts, scripts.whatEachScriptDoesWithTheButton()[name]) : '';
  }

  function tellWhatIsWrong(press, why) {
    if (why) wrongWithEachPress.set(press, `is set to start "${scriptOf(press)}" on ${PRESS_IN_WORDS[press]}, but ${why}`);
    else wrongWithEachPress.delete(press);
    if (wrongWithEachPress.size === 0) problems.solved(THE_BUTTON);
    else problems.add(THE_BUTTON, [...wrongWithEachPress.values()][0]);
  }

  const couldNotStart = (press, why) => `${withACapital(PRESS_IN_WORDS[press])} could not start "${scriptOf(press)}": ${why}`;

  function startThePress(press, heldSeconds) {
    const name = scriptOf(press);
    const inWords = withACapital(PRESS_IN_WORDS[press]);
    if (!name) return { press, started: null, answer: `${inWords} is set to nothing.` };
    const why = scripts.pressButtonFor(name, press, heldSeconds) === 'pressed' ? '' : whyThePressDoesNothing(press);
    tellWhatIsWrong(press, why);
    return why ? { press, started: null, answer: couldNotStart(press, why) } : { press, started: name, answer: `${inWords} started "${name}".` };
  }

  const pressTheButton = createButton(() => getSettings().button, startThePress);

  return {
    /** Press the button, held this long: { press, started, answer }. A short press that waits to see if a second one follows still answers at once when its script cannot start. */
    press(heldSeconds, options) {
      const pressed = pressTheButton(heldSeconds, options);
      if (!pressed.waitsToSeeIfItIsADoublePress) return pressed;
      const why = whyThePressDoesNothing(pressed.press);
      if (why) {
        tellWhatIsWrong(pressed.press, why);
        return { ...pressed, started: null, answer: couldNotStart(pressed.press, why) };
      }
      const within = getSettings().button?.doublePressWithinSeconds ?? DEFAULT_DOUBLE_PRESS_WITHIN_SECONDS;
      return { ...pressed, started: null, answer: `A short press waits ${within} second${within === 1 ? '' : 's'} to see if a second press follows.` };
    },

    lookAgain() {
      for (const press of [...wrongWithEachPress.keys()]) tellWhatIsWrong(press, whyThePressDoesNothing(press));
    },
  };
}
