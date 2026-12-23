import { readSettingsFileOnly, saveSettingsFile, withSecretsLaidOver } from './load-settings.js';
import { changeOneSetting } from './settings-page.js';
import { inPageWords } from './problem-in-settings.js';

/**
 * Changes made on the page: checked, tried, saved, then used. A script that
 * is on and gets new values starts with them first; if it cannot, the
 * change is refused in the script's own words, nothing is saved, and the
 * script keeps running as it was. Changes are made one at a time.
 *   root              the project folder
 *   checkEverything   gives the settings as tictac buddy uses them, or throws what is wrong
 *   scripts           the script runner
 *   getSettingsInUse  the settings in use now
 *   use(checked)      uses settings that passed
 */
export function createPageSettingsChanger({ root, checkEverything, scripts, getSettingsInUse, use }) {
  let changing = Promise.resolve();

  function checkTheChanges(changes) {
    try {
      const changed = changes.reduce((settings, change) => changeOneSetting(settings, change?.path, change?.value), readSettingsFileOnly(root));
      return { changed, checked: checkEverything(withSecretsLaidOver(root, changed)) };
    } catch (error) {
      throw new Error(inPageWords(error));
    }
  }

  async function changeNow(changes) {
    const { changed, checked } = checkTheChanges(changes);
    const whyNot = await scripts.startTheChangedOnesFirst(getSettingsInUse().scripts, checked.settings.scripts);
    if (whyNot) throw new Error(whyNot);
    saveSettingsFile(root, changed);
    use(checked);
  }

  return function changeSetting(changes) {
    changing = changing.catch(() => {}).then(() => changeNow(changes));
    return changing;
  };
}
