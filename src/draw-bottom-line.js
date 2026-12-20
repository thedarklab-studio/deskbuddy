import { SCREEN_WIDTH, SCREEN_HEIGHT } from './load-faces.js';
import { ICON_SIZE } from './load-icons.js';

// The 5 x 7 font is from the Adafruit GFX library (BSD licence): five columns per character, one byte per column, lowest bit at the top.
const FONT_HEX =
  '0000000000' + '00005f0000' + '0007000700' + '147f147f14' + '242a7f2a12' + '2313086462' + '3649562050' + '0008070300' +
  '001c224100' + '0041221c00' + '2a1c7f1c2a' + '08083e0808' + '0080703000' + '0808080808' + '0000606000' + '2010080402' +
  '3e5149453e' + '00427f4000' + '7249494946' + '2141494d33' + '1814127f10' + '2745454539' + '3c4a494931' + '4121110907' +
  '3649494936' + '464949291e' + '0000140000' + '0040340000' + '0008142241' + '1414141414' + '0041221408' + '0201590906' +
  '3e415d594e' + '7c1211127c' + '7f49494936' + '3e41414122' + '7f4141413e' + '7f49494941' + '7f09090901' + '3e41415173' +
  '7f0808087f' + '00417f4100' + '2040413f01' + '7f08142241' + '7f40404040' + '7f021c027f' + '7f0408107f' + '3e4141413e' +
  '7f09090906' + '3e4151215e' + '7f09192946' + '2649494932' + '03017f0103' + '3f4040403f' + '1f2040201f' + '3f4038403f' +
  '6314081463' + '0304780403' + '6159494d43' + '007f414141' + '0204081020' + '004141417f' + '0402010204' + '4040404040' +
  '0003070800' + '2054547840' + '7f28444438' + '3844444428' + '384444287f' + '3854545418' + '00087e0902' + '18a4a49c78' +
  '7f08040478' + '00447d4000' + '2040403d00' + '7f10284400' + '00417f4000' + '7c04780478' + '7c08040478' + '3844444438' +
  'fc18242418' + '18242418fc' + '7c08040408' + '4854545424' + '04043f4424' + '3c4040207c' + '1c2040201c' + '3c4030403c' +
  '4428102844' + '4c9090907c' + '4464544c44' + '0008364100' + '0000770000' + '0041360800' + '0201020402' + '0006090906';

const FIRST_CHAR = 32;
const LAST_CHAR = 126;
const DEGREE_SIGN = '°';
const WRITTEN_OUT = { '€': 'EUR', '£': 'GBP' };
const isInTheFont = (char) => char === DEGREE_SIGN || (char.length === 1 && char.charCodeAt(0) >= FIRST_CHAR && char.charCodeAt(0) <= LAST_CHAR);
const placeInTheFont = (char) => (char === DEGREE_SIGN ? LAST_CHAR + 1 : char.charCodeAt(0)) - FIRST_CHAR;
const GLYPH_COLUMNS = 5;
const GLYPH_ROWS = 8;
export const CHARACTER_WIDTH = 6;
export const FACE_SHIFT_UP = 6;
export const BOTTOM_LINE_TOP_ROW = 53;
const TEXT_TOP = 55;
const SCROLL_GAP = 4 * CHARACTER_WIDTH;
export const MAX_TEXT_LENGTH = 200;

export function makeTextSafeForScreen(text) {
  if (typeof text !== 'string') return '';
  const writtenOut = text.replace(/[€£]/g, (sign) => WRITTEN_OUT[sign]);
  return [...writtenOut.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim()]
    .map((char) => (isInTheFont(char) ? char : '?'))
    .join('')
    .slice(0, MAX_TEXT_LENGTH);
}

const ICON_GAP = 3;
const whereTextStarts = (icon) => (icon ? ICON_SIZE + ICON_GAP : 0);

const widthOfText = (text) => text.length * CHARACTER_WIDTH;
export const textNeedsToScroll = (text, icon = null) => widthOfText(text) > SCREEN_WIDTH - whereTextStarts(icon);
const scrollDistance = (text) => widthOfText(text) + SCROLL_GAP;

export function drawOneCharacter(pixels, char, left, firstColumn, top = TEXT_TOP) {
  const start = placeInTheFont(char) * GLYPH_COLUMNS * 2;
  for (let column = 0; column < GLYPH_COLUMNS; column++) {
    const x = left + column;
    if (x < firstColumn || x >= SCREEN_WIDTH) continue;
    const bits = parseInt(FONT_HEX.slice(start + column * 2, start + column * 2 + 2), 16);
    for (let row = 0; row < GLYPH_ROWS; row++) {
      if (bits & (1 << row)) pixels[(top + row) * SCREEN_WIDTH + x] = 1;
    }
  }
}

function drawIconBesideTheBottomLine(pixels, icon) {
  for (let y = BOTTOM_LINE_TOP_ROW - 1; y < SCREEN_HEIGHT; y++) pixels.fill(0, y * SCREEN_WIDTH, y * SCREEN_WIDTH + ICON_SIZE + 1);
  icon.rows.forEach((row, y) => [...row].forEach((mark, x) => {
    if (mark === '#') pixels[(BOTTOM_LINE_TOP_ROW + y) * SCREEN_WIDTH + x] = 1;
  }));
}

export function drawBottomLine({ facePixels, text = '', icon = null, scrollPixels = 0 }) {
  if (!text) {
    const copy = Uint8Array.from(facePixels);
    if (icon) drawIconBesideTheBottomLine(copy, icon);
    return copy;
  }
  const result = new Uint8Array(SCREEN_WIDTH * SCREEN_HEIGHT);
  result.set(facePixels.subarray(FACE_SHIFT_UP * SCREEN_WIDTH, (BOTTOM_LINE_TOP_ROW + FACE_SHIFT_UP) * SCREEN_WIDTH));
  const left = whereTextStarts(icon);
  const scrolling = textNeedsToScroll(text, icon);
  const copies = scrolling ? [0, scrollDistance(text)] : [0];
  const origin = scrolling ? left - (scrollPixels % scrollDistance(text)) : left + Math.floor((SCREEN_WIDTH - left - widthOfText(text)) / 2);
  for (const copy of copies) {
    [...text].forEach((char, index) => drawOneCharacter(result, char, origin + copy + index * CHARACTER_WIDTH, left));
  }
  if (icon) drawIconBesideTheBottomLine(result, icon);
  return result;
}
