import { existsSync, watch } from 'node:fs';
import { join } from 'node:path';

const WAIT_FOR_THE_EDIT_TO_FINISH_MS = 300;

/** Editors save in several steps, so this waits a moment and reports everything that changed in one go. */
export function watchForEdits(root, { files = [], folders = [] }, whenEdited) {
  const edited = new Set();
  let waiting = null;
  const note = (path) => {
    edited.add(path.replaceAll('\\', '/'));
    clearTimeout(waiting);
    waiting = setTimeout(() => {
      const all = [...edited];
      edited.clear();
      whenEdited(all);
    }, WAIT_FOR_THE_EDIT_TO_FINISH_MS);
  };
  const watchers = [watch(root, (kind, name) => { if (files.includes(name)) note(name); })];
  for (const folder of folders.filter((name) => existsSync(join(root, name)))) {
    watchers.push(watch(join(root, folder), { recursive: true }, (kind, name) => { if (name && name !== folder) note(`${folder}/${name}`); }));
  }
  return () => {
    clearTimeout(waiting);
    for (const watcher of watchers) watcher.close();
  };
}
