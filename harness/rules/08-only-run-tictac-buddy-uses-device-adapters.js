import { findImports, readCoreFiles } from '../read-the-project.js';

const THE_PROGRAM = 'src/run-tictac-buddy.js';
const DEVICE_ADAPTERS = 'src/device/adapters/';

export const rule = {
  id: 'only-run-tictac-buddy-uses-device-adapters',
  says: `Only ${THE_PROGRAM} imports from ${DEVICE_ADAPTERS}.`,
  why: 'An adapter touches something real: a serial port, a file, the clock. With one place that joins them to the rest, everything else can be tested with pretend ones, and nothing opens a port by accident.',
  async check({ root }) {
    return readCoreFiles(root).filter((file) => file.path !== THE_PROGRAM).flatMap((file) => findImports(file)
      .filter(({ inProject }) => inProject?.startsWith(DEVICE_ADAPTERS))
      .map(({ line, target }) => ({
        where: `${file.path} line ${line}`,
        problem: `imports the device adapter "${target}"`,
        fix: `Pass what it needs in from ${THE_PROGRAM}, which creates the adapters and hands them to the rest.`,
      })));
  },
};
