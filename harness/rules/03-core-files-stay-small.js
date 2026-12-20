import { readCoreFiles } from '../read-the-project.js';

export const MOST_LINES = 400;

export const rule = {
  id: 'core-files-stay-small',
  says: `No file in the core is longer than ${MOST_LINES} lines.`,
  why: 'A beginner should be able to read any file in one sitting. A long file is usually doing two jobs.',
  async check({ root }) {
    return readCoreFiles(root).filter((file) => file.lines.length > MOST_LINES).map((file) => ({
      where: file.path,
      problem: `is ${file.lines.length} lines long`,
      fix: 'Move one of its jobs into a new file in src/ with a name that says what it does.',
    }));
  },
};
