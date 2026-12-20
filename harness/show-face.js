#!/usr/bin/env node
// See a face without a browser: prints every frame as text.
//   node harness/show-face.js <pack> <face>      e.g. node harness/show-face.js robot working
// Each character is one pixel across and two pixels down. The dotted lines
// mark the rows a face must stay between.
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadFacePack, listFacePacks, SCREEN_WIDTH, SCREEN_HEIGHT } from '../src/load-faces.js';
import { measureWhereAFaceFits } from './rules/04-faces-load-and-fit-on-screen.js';

const PROJECT = join(dirname(fileURLToPath(import.meta.url)), '..');
const FACES = join(PROJECT, 'faces');
const { first: FIRST_ROW, last: LAST_ROW } = await measureWhereAFaceFits(PROJECT);
const BLOCKS = [' ', '▀', '▄', '█']; // nothing, top pixel, bottom pixel, both

/** One frame's pixels as lines of text. */
export function pixelsAsText(pixels) {
  const lines = [];
  for (let y = 0; y < SCREEN_HEIGHT; y += 2) {
    let line = '';
    for (let x = 0; x < SCREEN_WIDTH; x++) line += BLOCKS[pixels[y * SCREEN_WIDTH + x] + 2 * pixels[(y + 1) * SCREEN_WIDTH + x]];
    const edge = y <= FIRST_ROW && FIRST_ROW < y + 2 ? ' <- first row a face may use' : y <= LAST_ROW && LAST_ROW < y + 2 ? ' <- last row a face may use' : '';
    lines.push(`|${line}|${edge}`);
  }
  return lines;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [pack, name] = process.argv.slice(2);
  try {
    const faces = loadFacePack(FACES, pack);
    const face = faces.get(name);
    if (!face) throw new Error(`The pack "${pack}" has no face "${name}". Faces: ${[...faces.keys()].join(', ')}.`);
    face.frames.forEach((frame, index) => {
      console.log(`${pack}/${name}, frame ${index + 1} of ${face.frames.length}, shown for ${frame.ms} ms`);
      console.log(pixelsAsText(frame.pixels).join('\n'));
    });
  } catch (error) {
    console.error(pack && name ? error.message : `Say which pack and face, e.g. node harness/show-face.js robot working. Packs: ${listFacePacks(FACES).join(', ')}.`);
    process.exit(1);
  }
}
