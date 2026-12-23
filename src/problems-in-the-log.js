// What goes in the device log when a problem is added: what it is about, the
// script's name, and a fixed kind of problem. Never the problem's own words,
// which can hold anything a script said, values from secrets.json included.

const ABOUT = [
  [/^The script "/, 'script'],
  [/^The button$/, 'button'],
  [/^What you edited$/, 'edited-files'],
  [/^store\.json$/, 'store'],
  [/^Tictac buddy$/, 'tictac-buddy'],
  [/^Your tictac buddy$/, 'device'],
  [/^The log file$/, 'log-file'],
];

const KIND = [
  ['could not start', 'could-not-start'],
  ['stopped with an error', 'stopped-with-an-error'],
  ['had an error', 'had-an-error'],
  ['stopped by itself', 'stopped-by-itself'],
  ['stopped answering', 'stopped-answering'],
  ['more than', 'too-many-messages'],
  ['but there is no scripts/', 'no-file'],
  ['but not in settings.json', 'not-in-settings'],
  ['There is no event called', 'sent-an-unknown-event'],
  ['The picture sent with', 'sent-a-wrong-picture'],
  ['that script is not running', 'not-running'],
  ['does not use the button', 'does-not-use-the-button'],
  ['cannot be used', 'cannot-be-used'],
  ['cannot be written', 'cannot-be-written'],
  ['has a screen of', 'wrong-screen-size'],
  ['not confirming the pictures', 'not-confirming-pictures'],
];

const firstThatFits = (list, fits, otherwise) => list.find(([pattern]) => fits(pattern))?.[1] ?? otherwise;

/** Gives what the problem list calls for each new problem: (about, text) => a line in the log. */
export function writeProblemsInTheLog(log) {
  return (about, text) => {
    const script = about.match(/^The script "(.*)"$/)?.[1];
    log.write('problem', {
      about: firstThatFits(ABOUT, (pattern) => pattern.test(about), 'other'),
      ...(script === undefined ? {} : { script }),
      kind: firstThatFits(KIND, (phrase) => text.includes(phrase), 'other'),
    });
  };
}
