const inSeconds = (seconds) => `${seconds} second${seconds === 1 ? '' : 's'}`;
const SHOWS_ITSELF = ['showing', 'taking turns', 'top row'];

const listInWords = (names) => (names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);

/**
 * One line, in plain words, for whoever sent an event: it is showing now,
 * or why it is not and what is showing instead.
 *   where       what the screen did with it, worked out by the Buddy
 *   showingNow  the label (or the name) of what has the face now
 *   seconds     how long that shows, when it waits for them
 *   alsoInTheTopRow  it has an icon in the top row too, whether its face shows or waits
 *   inTheTopRowInstead  when its icon has no room in the top row: the events whose icons are there
 */
export function sayWhatAnEventDid(event, { where, showingNow = '', seconds = 0, alsoInTheTopRow = false, inTheTopRowInstead = [] }) {
  const noRoom = inTheTopRowInstead.length > 0;
  const whatIsThere = `${listInWords(inTheTopRowInstead)} ${inTheTopRowInstead.length === 1 ? 'is' : 'are'} there now`;
  const inTheTopRow = noRoom ? `${event} is held for the top row, but there is no room: ${whatIsThere}.` : `${event} is in the top row now.`;
  const withItsIcon = alsoInTheTopRow && !noRoom ? ', with its icon in the top row' : '';
  const itsIconHasNoRoom = alsoInTheTopRow && noRoom ? ` Its icon is held for the top row, but there is no room: ${whatIsThere}.` : '';
  const waiting = alsoInTheTopRow ? `${inTheTopRow} Its face` : event;
  const line = {
    'took away': `${event} took away what this sender was showing.`,
    showing: `${event} is showing now${withItsIcon}.${itsIconHasNoRoom}`,
    'taking turns': `${event} is showing now${withItsIcon}, taking turns with the other urgent events.${itsIconHasNoRoom}`,
    'top row': inTheTopRow,
    'only when nothing else': `${waiting} only shows while nothing else is going on.`,
    'behind something urgent': `${waiting} waits while something urgent is up.`,
    'behind a timed one': `${waiting} waits while ${showingNow} shows for its ${inSeconds(seconds)}.`,
    'behind a later one': `${waiting} waits: ${showingNow} came later, and the latest shows first.`,
  }[where];
  return SHOWS_ITSELF.includes(where) ? line : `${line} Showing now: ${showingNow}.`;
}
