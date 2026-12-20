// The log of what happens with the board: one line per thing, like
//   2026-12-20T10:00:00.000Z  found  port=/dev/cu.usbmodem101 width=128 height=64
// It only takes a kind from LOG_KINDS and details that are numbers, names or port
// paths, so no free text from a script, and nothing from secrets.json, can reach it.

export const MOST_BYTES_IN_ONE_FILE = 1_000_000;
const SAME_LINE_COUNTS_ONCE_WITHIN_MS = 1000;

export const LOG_KINDS = Object.freeze([
  'found', 'not-the-board', 'lost', 'board-started', 'board-log', 'board-restarted', 'wrong-screen-size', 'pictures-not-confirmed', 'problem',
]);

const A_NAME_OR_A_PATH = /^[A-Za-z0-9_.:/-]{1,120}$/;
const A_DETAIL_NAME = /^[a-z][a-z-]{0,40}$/;

function detailAsText(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : '?';
  return typeof value === 'string' && A_NAME_OR_A_PATH.test(value) ? value : '?';
}

function detailsAsText(details) {
  return Object.entries(details).filter(([name]) => A_DETAIL_NAME.test(name)).map(([name, value]) => `${name}=${detailAsText(value)}`).join(' ');
}

/**
 * The capped log: write(kind, details) and finish().
 *   file   a LogFile (src/device/ports/log-file.js)
 *   clock  a Clock (src/device/ports/clock.js)
 * Before a line would take the file past MOST_BYTES_IN_ONE_FILE, the file is told
 * to start a new one, so the current file and the one before never pass twice that.
 */
export function createCappedLog({ file, clock, mostBytesInOneFile = MOST_BYTES_IN_ONE_FILE }) {
  let bytesInTheFile = null;
  let lastLine = '';
  let lastLineFirstWrittenAt = 0;
  let sameLinesNotWritten = 0;

  function writeLine(line) {
    const text = `${clock.timeAsText()}  ${line}\n`;
    if (bytesInTheFile === null) bytesInTheFile = file.bytesInTheFileNow();
    if (bytesInTheFile + text.length > mostBytesInOneFile) {
      file.startANewFile();
      bytesInTheFile = 0;
    }
    file.append(text);
    bytesInTheFile += text.length;
  }

  function writeHowManyMoreCame() {
    if (sameLinesNotWritten === 0) return;
    writeLine(`${lastLine}  (${sameLinesNotWritten} more like this within a second)`);
    sameLinesNotWritten = 0;
  }

  return {
    write(kind, details = {}) {
      if (!LOG_KINDS.includes(kind)) throw new Error(`The device log has no kind "${kind}". The kinds are: ${LOG_KINDS.join(', ')}.`);
      const shown = detailsAsText(details);
      const line = shown ? `${kind}  ${shown}` : kind;
      if (line === lastLine && clock.now() - lastLineFirstWrittenAt < SAME_LINE_COUNTS_ONCE_WITHIN_MS) {
        sameLinesNotWritten += 1;
        return;
      }
      writeHowManyMoreCame();
      writeLine(line);
      lastLine = line;
      lastLineFirstWrittenAt = clock.now();
    },
    finish: writeHowManyMoreCame,
  };
}
