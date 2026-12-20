/**
 * The problem list: what is wrong right now, in plain words.
 * The settings page shows it, GET /state returns it, and each problem is
 * printed in the terminal once, and told to whenItIsNew. A problem goes away when it is solved.
 */
export function createProblemList(print = () => {}, whenItIsNew = () => {}) {
  const problems = new Map();
  return {
    add(about, text) {
      if (problems.get(about) !== text) {
        print(`${about} ${text}`);
        whenItIsNew(about, text);
      }
      problems.set(about, text);
    },
    solved(about) { problems.delete(about); },
    list: () => [...problems].map(([about, text]) => ({ about, text })),
  };
}
