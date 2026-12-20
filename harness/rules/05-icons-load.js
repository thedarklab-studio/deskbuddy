import { join } from 'node:path';
import { importFromProject } from '../read-the-project.js';

export const rule = {
  id: 'icons-load',
  says: 'Every file in icons/ is a valid 11 x 11 icon with a description.',
  why: 'A broken icon file stops the program from starting.',
  async check({ root }) {
    const { loadIconsFromFolder } = await importFromProject(root, 'src/load-icons.js');
    try {
      return [...loadIconsFromFolder(join(root, 'icons')).values()].filter((icon) => !icon.description).map((icon) => ({
        where: `icons/${icon.name}.json`, problem: 'has no "description"', fix: 'Add "description": what the icon is.',
      }));
    } catch (error) {
      return [{ where: 'icons/', problem: error.message, fix: 'Fix that file. Compare it with icons/youtube.json. To make one from a logo: tools/logo-to-icon.py' }];
    }
  },
};
