import { join } from 'node:path';
import { importFromProject, listFolders } from '../read-the-project.js';

// The rows a face may use are measured, not written down: every row of the
// screen is drawn with the program's own code while text shows, and kept
// only if it comes out whole. So this rule stays right even when someone
// changes where the text or the icon go.
const LONG_TEXT = 'M'.repeat(40);
const countLit = (pixels) => pixels.reduce((sum, pixel) => sum + pixel, 0);

/** Measure a project: the rows a face may light, and a test for the icon corner. */
export async function measureWhereAFaceFits(root) {
  const { SCREEN_WIDTH, SCREEN_HEIGHT } = await importFromProject(root, 'src/load-faces.js');
  const { ICON_SIZE } = await importFromProject(root, 'src/load-icons.js');
  const { drawBottomLine } = await importFromProject(root, 'src/draw-bottom-line.js');
  const blank = new Uint8Array(SCREEN_WIDTH * SCREEN_HEIGHT);
  const fullIcon = { rows: Array(ICON_SIZE).fill('#'.repeat(ICON_SIZE)) };
  // Whole means: drawing the extras adds their own pixels and takes none of the face's.
  const staysWhole = (pixels, extras) => extras.every((extra) =>
    countLit(drawBottomLine({ facePixels: pixels, ...extra })) === countLit(pixels) + countLit(drawBottomLine({ facePixels: blank, ...extra })));
  const rows = [];
  for (let y = 0; y < SCREEN_HEIGHT; y++) {
    const oneRow = new Uint8Array(SCREEN_WIDTH * SCREEN_HEIGHT);
    oneRow.fill(1, y * SCREEN_WIDTH, (y + 1) * SCREEN_WIDTH);
    if (staysWhole(oneRow, [{ text: LONG_TEXT }])) rows.push(y);
  }
  const clearOfTheIcon = (pixels) => staysWhole(pixels, [{ icon: fullIcon }, { text: LONG_TEXT, icon: fullIcon }]);
  return { rows, first: rows[0], last: rows.at(-1), clearOfTheIcon, SCREEN_WIDTH, SCREEN_HEIGHT };
}

export const rule = {
  id: 'faces-load-and-fit-on-screen',
  says: 'Every face in every pack loads, shows something, and stays whole when text and an icon show (measured with the program\'s own drawing code). A pack only restyles faces that exist in faces/default/.',
  why: 'A face that runs into the text line or the icon gets cut off on the device. A face that exists only in a pack disappears when someone switches pack.',
  async check({ root }) {
    const { loadFacesFromFolder, DEFAULT_FACE_PACK } = await importFromProject(root, 'src/load-faces.js');
    const fits = await measureWhereAFaceFits(root);
    const packs = listFolders(root, 'faces');
    if (!packs.includes(DEFAULT_FACE_PACK)) return [{ where: 'faces/', problem: `has no "${DEFAULT_FACE_PACK}" pack`, fix: `Restore faces/${DEFAULT_FACE_PACK}/.` }];
    const problems = [];
    const loaded = new Map();
    for (const pack of packs) {
      try {
        loaded.set(pack, loadFacesFromFolder(join(root, 'faces', pack)));
      } catch (error) {
        problems.push({ where: `faces/${pack}/`, problem: error.message, fix: 'Fix that file. Compare it with faces/default/idle.json.' });
      }
    }
    const defaultNames = [...(loaded.get(DEFAULT_FACE_PACK)?.keys() ?? [])];
    if (loaded.has(DEFAULT_FACE_PACK) && !defaultNames.includes('idle')) problems.push({ where: `faces/${DEFAULT_FACE_PACK}/`, problem: 'has no idle.json', fix: 'Restore faces/default/idle.json. The program cannot start without it.' });
    const seeIt = (pack, name) => `See it with: node harness/show-face.js ${pack} ${name}`;
    for (const [pack, faces] of loaded) {
      for (const face of faces.values()) {
        const where = `faces/${pack}/${face.name}.json`;
        if (!defaultNames.includes(face.name)) problems.push({ where, problem: 'is not in faces/default/', fix: `Add ${face.name}.json to faces/default/ first, then restyle it in the pack.` });
        if (!face.description) problems.push({ where, problem: 'has no "description"', fix: 'Add "description": one sentence saying what the face looks like and means.' });
        face.frames.forEach((frame, index) => {
          const at = `${where}, frame ${index + 1}`;
          const litRows = [];
          for (let y = 0; y < fits.SCREEN_HEIGHT; y++) if (frame.pixels.subarray(y * fits.SCREEN_WIDTH, (y + 1) * fits.SCREEN_WIDTH).includes(1)) litRows.push(y);
          if (litRows.length === 0) {
            problems.push({ where: at, problem: 'is blank', fix: `Add at least one shape that is on the screen (x 0 to ${fits.SCREEN_WIDTH - 1}, y ${fits.first} to ${fits.last}).` });
            return;
          }
          const outside = litRows.filter((y) => !fits.rows.includes(y));
          if (outside.length) problems.push({ where: at, problem: `lights row ${outside[0]}${outside.length > 1 ? ` to ${outside.at(-1)}` : ''}, which is cut off when text shows`, fix: `Keep every shape between row ${fits.first} and row ${fits.last}. ${seeIt(pack, face.name)}` });
          else if (!fits.clearOfTheIcon(frame.pixels)) problems.push({ where: at, problem: 'runs into the corner where the icon goes', fix: `Move the shapes away from that corner. ${seeIt(pack, face.name)}` });
        });
      }
    }
    return problems;
  },
};
