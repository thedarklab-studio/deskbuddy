import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';

/**
 * The store: one JSON file where scripts keep values between runs.
 * A file that cannot be read is set aside, never silently emptied.
 */
export function createStore(file, tellAboutAProblem = () => {}) {
  let values = {};
  if (existsSync(file)) {
    try {
      values = JSON.parse(readFileSync(file, 'utf8'));
      if (values === null || typeof values !== 'object' || Array.isArray(values)) throw new Error('it does not hold a list of names and values');
    } catch (error) {
      values = {};
      renameSync(file, `${file}.broken`);
      tellAboutAProblem(`could not be read (${error.message}), so it was moved to ${file}.broken and scripts start with nothing saved.`);
    }
  }
  return {
    get: (key) => values[key],
    everythingStartingWith(start) {
      return Object.fromEntries(Object.entries(values).filter(([key]) => key.startsWith(start)).map(([key, value]) => [key.slice(start.length), value]));
    },
    set(key, value) {
      const withTheNewValue = { ...values, [key]: value };
      writeFileSync(`${file}.writing`, JSON.stringify(withTheNewValue, null, 2));
      renameSync(`${file}.writing`, file);
      values = withTheNewValue;
    },
  };
}
