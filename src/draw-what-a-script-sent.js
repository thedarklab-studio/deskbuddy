import { SCREEN_WIDTH, SCREEN_HEIGHT } from './load-faces.js';
import { CHARACTER_WIDTH, drawOneCharacter } from './draw-bottom-line.js';

const CHARACTER_HEIGHT = 8;
const BIGGEST_SCALE = 5;
const MOST_CHARACTERS_ACROSS = Math.floor(SCREEN_WIDTH / CHARACTER_WIDTH);

export function whatIsWrongWithAPicture(rows, mostWide, mostTall) {
  const example = 'A picture is a list of rows, each made of "#" (on) and "." (off), like ["#.#", ".#.", "#.#"].';
  if (!Array.isArray(rows) || rows.length === 0 || !rows.every((row) => typeof row === 'string' && /^[#.]+$/.test(row))) return `is not a picture. ${example}`;
  if (!rows.every((row) => row.length === rows[0].length)) return `has rows of different lengths. Every row must be as long as the first. ${example}`;
  if (rows[0].length > mostWide || rows.length > mostTall) return `is ${rows[0].length} wide and ${rows.length} tall, but the most that fits there is ${mostWide} wide and ${mostTall} tall.`;
  return '';
}

export function drawPictureInTheMiddle(rows) {
  const pixels = new Uint8Array(SCREEN_WIDTH * SCREEN_HEIGHT);
  const left = Math.floor((SCREEN_WIDTH - rows[0].length) / 2);
  const top = Math.floor((SCREEN_HEIGHT - rows.length) / 2);
  rows.forEach((row, y) => [...row].forEach((mark, x) => {
    if (mark === '#') pixels[(top + y) * SCREEN_WIDTH + left + x] = 1;
  }));
  return pixels;
}

export function drawBigText(text) {
  const shown = text.slice(0, MOST_CHARACTERS_ACROSS);
  const small = new Uint8Array(SCREEN_WIDTH * CHARACTER_HEIGHT);
  [...shown].forEach((char, index) => drawOneCharacter(small, char, index * CHARACTER_WIDTH, 0, 0));
  const smallWidth = Math.max(1, shown.length * CHARACTER_WIDTH - 1);
  const scale = Math.max(1, Math.min(BIGGEST_SCALE, Math.floor(SCREEN_WIDTH / smallWidth)));
  const left = Math.floor((SCREEN_WIDTH - smallWidth * scale) / 2);
  const top = Math.floor((SCREEN_HEIGHT - CHARACTER_HEIGHT * scale) / 2);
  const pixels = new Uint8Array(SCREEN_WIDTH * SCREEN_HEIGHT);
  for (let y = 0; y < CHARACTER_HEIGHT * scale; y++) {
    for (let x = 0; x < smallWidth * scale; x++) {
      if (small[Math.floor(y / scale) * SCREEN_WIDTH + Math.floor(x / scale)]) pixels[(top + y) * SCREEN_WIDTH + left + x] = 1;
    }
  }
  return pixels;
}
