import { SCREEN_WIDTH } from './load-faces.js';
import { ICON_SIZE } from './load-icons.js';
import { CHARACTER_WIDTH, drawOneCharacter } from './draw-bottom-line.js';

export const TOP_ROW_HEIGHT = ICON_SIZE + 1;
const TEXT_TOP = 2;
const GAP_BEFORE_PICTURE = 3;
const GAP_BETWEEN = 2;
const MOST_CHARACTERS = 8;

function widthOf(item) {
  const text = item.text.slice(0, MOST_CHARACTERS);
  return ICON_SIZE + (text ? GAP_BEFORE_PICTURE + text.length * CHARACTER_WIDTH : 0);
}

/** How many of the items fit, from the right edge in their order: the rest are left out. */
export function howManyFitInTheTopRow(items) {
  let rightEdge = SCREEN_WIDTH;
  const fits = items.findIndex((item) => {
    const left = rightEdge - widthOf(item);
    rightEdge = left - GAP_BETWEEN;
    return left < 0;
  });
  return fits === -1 ? items.length : fits;
}

export function drawTopRow(pixels, items) {
  const result = Uint8Array.from(pixels);
  let rightEdge = SCREEN_WIDTH;
  for (const item of items.slice(0, howManyFitInTheTopRow(items))) {
    const left = rightEdge - widthOf(item);
    const boxLeft = Math.max(0, left - 1);
    for (let y = 0; y < TOP_ROW_HEIGHT; y++) result.fill(0, y * SCREEN_WIDTH + boxLeft, y * SCREEN_WIDTH + rightEdge);
    [...item.text.slice(0, MOST_CHARACTERS)].forEach((char, index) => drawOneCharacter(result, char, left + index * CHARACTER_WIDTH, left, TEXT_TOP));
    const pictureLeft = rightEdge - ICON_SIZE;
    item.icon.rows.forEach((row, y) => [...row].forEach((mark, x) => {
      if (mark === '#') result[y * SCREEN_WIDTH + pictureLeft + x] = 1;
    }));
    rightEdge = left - GAP_BETWEEN;
  }
  return result;
}
