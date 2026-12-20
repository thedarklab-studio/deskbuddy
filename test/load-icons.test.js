import test from 'node:test';
import assert from 'node:assert/strict';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SCREEN_WIDTH, SCREEN_HEIGHT, drawShapesAsPixels, checkAndPrepareFace } from '../src/load-faces.js';
import { ICON_SIZE, checkIcon, loadIconsFromFolder } from '../src/load-icons.js';
import { drawBottomLine, BOTTOM_LINE_TOP_ROW, FACE_SHIFT_UP, textNeedsToScroll } from '../src/draw-bottom-line.js';
import { Buddy } from '../src/decide-what-is-on-screen.js';
import { checkEvents } from '../src/check-events.js';

const full = checkIcon('full', { rows: Array(ICON_SIZE).fill('#'.repeat(ICON_SIZE)) });
const lit = (px, x0, x1, y0, y1) => { let n = 0; for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) n += px[y * SCREEN_WIDTH + x]; return n; };

test('checkIcon accepts 11 x 11 and explains anything else', () => {
  assert.equal(full.rows.length, ICON_SIZE);
  assert.throws(() => checkIcon('bad', { rows: ['###'] }), /bad.*11 lines of 11/s);
  assert.throws(() => checkIcon('bad', { rows: Array(ICON_SIZE).fill('x'.repeat(ICON_SIZE)) }), /"#"/);
});

test('the icons that ship with deskbuddy all load', () => {
  const icons = loadIconsFromFolder(join(dirname(fileURLToPath(import.meta.url)), '..', 'icons'));
  for (const name of ['claude', 'opencode', 'youtube']) assert.ok(icons.has(name), name);
  assert.equal(loadIconsFromFolder('/no/such/folder').size, 0);
});

test('icon alone: the face stays put and the icon sits bottom left', () => {
  const face = drawShapesAsPixels([{ rect: [40, 20, 4, 4] }]);
  const out = drawBottomLine({ facePixels: face, text: '', scrollPixels: 0, icon: full });
  assert.equal(out[20 * SCREEN_WIDTH + 40], 1);
  assert.equal(lit(out, 0, ICON_SIZE, BOTTOM_LINE_TOP_ROW, SCREEN_HEIGHT), ICON_SIZE * ICON_SIZE);
  assert.equal(lit(out, ICON_SIZE, SCREEN_WIDTH, BOTTOM_LINE_TOP_ROW, SCREEN_HEIGHT), 0);
});

test('icon with text: the face moves up and text never draws over the icon', () => {
  const face = drawShapesAsPixels([{ rect: [40, 20, 4, 4] }]);
  const long = 'A very long line of text that has to scroll past the icon';
  for (const scroll of [0, 7, 40]) {
    const out = drawBottomLine({ facePixels: face, text: long, scrollPixels: scroll, icon: full });
    assert.equal(out[(20 - FACE_SHIFT_UP) * SCREEN_WIDTH + 40], 1);
    assert.equal(lit(out, 0, ICON_SIZE, BOTTOM_LINE_TOP_ROW, SCREEN_HEIGHT), ICON_SIZE * ICON_SIZE);
    assert.equal(lit(out, ICON_SIZE, ICON_SIZE + 3, BOTTOM_LINE_TOP_ROW, SCREEN_HEIGHT), 0, 'the gap after the icon stays empty');
  }
  // The longest text that fits with no icon no longer fits beside one.
  // Counted, not fixed at a number of letters, so it holds at any text size.
  let lettersThatFit = 1;
  while (!textNeedsToScroll('x'.repeat(lettersThatFit + 1))) lettersThatFit += 1;
  assert.equal(textNeedsToScroll('x'.repeat(lettersThatFit)), false);
  assert.equal(textNeedsToScroll('x'.repeat(lettersThatFit), full), true);
});

test('the buddy shows a named icon, warns about an unknown one, and a rule can switch it off', () => {
  const idle = checkAndPrepareFace('idle', { frames: [{ shapes: [{ rect: [0, 0, 1, 1] }] }] });
  const other = checkAndPrepareFace('other', { frames: [{ shapes: [{ rect: [0, 0, 1, 1] }] }] });
  const rules = checkEvents({ a: 'other', quiet: { face: 'other', showIcon: false } }, ['idle', 'other']);
  const buddy = new Buddy({ faces: new Map([['idle', idle], ['other', other]]), events: rules, icons: new Map([['full', full]]), displays: [] });
  assert.deepEqual(buddy.handleEvent('a', { icon: 'full' }), { ok: true, face: 'other', answer: 'a is showing now.' });
  assert.equal(buddy.whatIsShowing().icon, 'full');
  const result = buddy.handleEvent('a', { icon: 'nope' });
  assert.equal(result.ok, true);
  assert.match(result.warning, /nope.*full/s);
  assert.equal(buddy.whatIsShowing().icon, '');
  buddy.handleEvent('quiet', { icon: 'full' });
  assert.equal(buddy.whatIsShowing().icon, '');
  buddy.stop();
});
