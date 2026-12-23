import { findImports, readCoreFiles } from '../read-the-project.js';

const DEVICE_CORE = 'src/device/core/';
const WHAT_COMES_THROUGH_PORTS = ['setTimeout', 'setInterval', 'Date', 'process', 'console'];
const USES_ONE = new RegExp(`\\b(${WHAT_COMES_THROUGH_PORTS.join('|')})\\b`, 'g');
// Comments and text in quotes, which may name them without using them.
const COMMENT_OR_TEXT = /\/\*[\s\S]*?\*\/|\/\/[^\n]*|'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"|`(?:\\.|[^`\\])*`/g;

const withoutCommentsAndText = (lines) => lines.join('\n').replace(COMMENT_OR_TEXT, (found) => found.replace(/[^\n]/g, ' ')).split('\n');

const FIX_IMPORT = 'The device core uses only its own files, so its tests can run it with pretend ports. Take what it needs from a port: the caller passes it in, and run-tictac-buddy.js gives it the adapter.';
const FIX_USE = 'Time, timers and the log come into the device core through its ports: use the clock it was given (clock.now(), clock.startTimer()) and the log it was given. See src/device/ports/.';

export const rule = {
  id: 'device-core-stays-inside',
  says: `Files in ${DEVICE_CORE} import only each other (no Node modules, no adapters or ports, nothing else in src/) and never use ${WHAT_COMES_THROUGH_PORTS.join(', ')}.`,
  why: 'The device core is the part that must never fail on a real board, so its tests run it a simulated day long on a pretend clock and pretend ports. Anything it reaches for by itself, a timer or a file, the tests cannot control.',
  async check({ root }) {
    const files = readCoreFiles(root).filter((file) => file.path.startsWith(DEVICE_CORE));
    return files.flatMap((file) => [
      ...findImports(file).filter(({ inProject }) => !inProject?.startsWith(DEVICE_CORE)).map(({ line, target }) => ({
        where: `${file.path} line ${line}`, problem: `imports "${target}"`, fix: FIX_IMPORT,
      })),
      ...withoutCommentsAndText(file.lines).flatMap((line, index) => [...line.matchAll(USES_ONE)].map(([name]) => ({
        where: `${file.path} line ${index + 1}`, problem: `uses ${name}`, fix: FIX_USE,
      }))),
    ]);
  },
};
