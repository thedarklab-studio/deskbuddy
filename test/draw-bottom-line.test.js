import test from 'node:test';
import assert from 'node:assert/strict';
import { SCREEN_WIDTH, SCREEN_HEIGHT, drawShapesAsPixels } from '../src/load-faces.js';
import { drawBottomLine, makeTextSafeForScreen, textNeedsToScroll, FACE_SHIFT_UP, BOTTOM_LINE_TOP_ROW } from '../src/draw-bottom-line.js';

const lit = (px, fromRow, toRow) => px.subarray(fromRow * SCREEN_WIDTH, toRow * SCREEN_WIDTH).reduce((a, b) => a + b, 0);

test('makeTextSafeForScreen keeps plain text, drops accents and line breaks, limits length', () => {
  assert.equal(makeTextSafeForScreen('Allow npm install?'), 'Allow npm install?');
  assert.equal(makeTextSafeForScreen('Blåbär\nöl'), 'Blabar ol');
  assert.equal(makeTextSafeForScreen('hi 🎉'), 'hi ?');
  assert.equal(makeTextSafeForScreen(42), '');
  assert.equal(makeTextSafeForScreen('x'.repeat(500)).length, 200);
});

test('the face moves up and the text is drawn in the strip', () => {
  const face = drawShapesAsPixels([{ rect: [10, 20, 4, 4] }]);
  const out = drawBottomLine({ facePixels: face, text: 'Hi' });
  assert.equal(out.length, SCREEN_WIDTH * SCREEN_HEIGHT);
  assert.equal(out[(20 - FACE_SHIFT_UP) * SCREEN_WIDTH + 10], 1);
  assert.equal(out[20 * SCREEN_WIDTH + 10 + SCREEN_WIDTH * 3], 0);
  assert.ok(lit(out, BOTTOM_LINE_TOP_ROW, SCREEN_HEIGHT) > 10);
  assert.equal(lit(face, 0, SCREEN_HEIGHT), 16, 'the original picture is not changed');
});

// This test holds at any text size: it finds the letter on the screen and
// checks its shape, not where it sits or how big it is. So asking for
// bigger text never breaks it.
test('the letter I is drawn as its known shape', () => {
  const out = drawBottomLine({ facePixels: new Uint8Array(SCREEN_WIDTH * SCREEN_HEIGHT), text: 'I' });
  const litPixels = [...out.keys()].filter((index) => out[index]).map((index) => ({ x: index % SCREEN_WIDTH, y: Math.floor(index / SCREEN_WIDTH) }));
  const left = Math.min(...litPixels.map((pixel) => pixel.x));
  const top = Math.min(...litPixels.map((pixel) => pixel.y));
  const height = Math.max(...litPixels.map((pixel) => pixel.y)) - top + 1;
  const width = Math.max(...litPixels.map((pixel) => pixel.x)) - left + 1;
  // The letter I is 3 dots wide and 7 dots tall. One dot is `size` pixels.
  const size = height / 7;
  assert.equal(Number.isInteger(size), true, `the letter is ${height} pixels tall, which is not a whole number of dots`);
  assert.equal(width, 3 * size);
  const column = (dot) => Array.from({ length: 7 }, (_, row) => out[(top + row * size) * SCREEN_WIDTH + left + dot * size]).join('');
  assert.equal(column(1), '1111111');
  assert.equal(column(0), '1000001');
  assert.equal(column(2), '1000001');
});

test('long text scrolls: the picture changes with the scroll position', () => {
  const blank = new Uint8Array(SCREEN_WIDTH * SCREEN_HEIGHT);
  const long = 'This sentence is much too long to fit on the screen';
  assert.equal(textNeedsToScroll(long), true);
  assert.equal(textNeedsToScroll('short'), false);
  assert.notDeepEqual(drawBottomLine({ facePixels: blank, text: long, scrollPixels: 0 }), drawBottomLine({ facePixels: blank, text: long, scrollPixels: 2 }));
  assert.deepEqual(drawBottomLine({ facePixels: blank, text: 'short', scrollPixels: 0 }), drawBottomLine({ facePixels: blank, text: 'short', scrollPixels: 2 }));
});
