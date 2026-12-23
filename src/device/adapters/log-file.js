// The device log's file: logs/tictac-buddy.log, and logs/tictac-buddy.log.1 before it.
import { appendFileSync, mkdirSync, renameSync, statSync } from 'node:fs';
import { join } from 'node:path';

/**
 * A LogFile (src/device/ports/log-file.js) in folder. A write that fails never
 * throws: whenItCannotWrite(code) is called the first time, with the error's code.
 */
export function createLogFile({ folder, whenItCannotWrite }) {
  const current = join(folder, 'tictac-buddy.log');
  const before = `${current}.1`;
  let toldAlready = false;
  const cannotWrite = (error) => {
    if (toldAlready) return;
    toldAlready = true;
    whenItCannotWrite(error.code ?? 'error');
  };
  return {
    bytesInTheFileNow() {
      try {
        return statSync(current).size;
      } catch {
        return 0;
      }
    },
    append(text) {
      try {
        mkdirSync(folder, { recursive: true });
        appendFileSync(current, text);
      } catch (error) {
        cannotWrite(error);
      }
    },
    startANewFile() {
      try {
        renameSync(current, before);
      } catch (error) {
        if (error.code !== 'ENOENT') cannotWrite(error);
      }
    },
  };
}
