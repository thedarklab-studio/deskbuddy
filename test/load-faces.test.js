import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { SCREEN_WIDTH, SCREEN_HEIGHT, drawShapesAsPixels, packPixelsIntoBytes, checkAndPrepareFace } from '../src/load-faces.js';

const lit = (px) => px.reduce((a, b) => a + b, 0);

test('a plain rect lights exactly its pixels', () => {
  const px = drawShapesAsPixels([{ rect: [10, 5, 4, 3] }]);
  assert.equal(px.length, SCREEN_WIDTH * SCREEN_HEIGHT);
  assert.equal(lit(px), 12);
  assert.equal(px[5 * SCREEN_WIDTH + 10], 1);
  assert.equal(px[4 * SCREEN_WIDTH + 10], 0);
});

test('round cuts the corners but keeps the middle', () => {
  const px = drawShapesAsPixels([{ rect: [0, 0, 20, 20], round: 8 }]);
  assert.equal(px[0], 0);
  assert.equal(px[10 * SCREEN_WIDTH + 10], 1);
  assert.ok(lit(px) < 400);
});

test('erase turns pixels back off', () => {
  const px = drawShapesAsPixels([{ rect: [0, 0, 10, 10] }, { rect: [0, 0, 10, 5], erase: true }]);
  assert.equal(lit(px), 50);
});

test('shapes outside the screen are clipped, not an error', () => {
  const px = drawShapesAsPixels([{ rect: [120, 60, 50, 50] }]);
  assert.equal(lit(px), 8 * 4);
});

test('packPixelsIntoBytes gives 1024 bytes, first pixel in the top bit', () => {
  const bytes = packPixelsIntoBytes(drawShapesAsPixels([{ rect: [0, 0, 1, 1] }]));
  assert.equal(bytes.length, 1024);
  assert.equal(bytes[0], 0b10000000);
});

test('checkAndPrepareFace accepts a good face and explains a bad one', () => {
  const face = checkAndPrepareFace('ok', { frames: [{ ms: 100, shapes: [{ rect: [1, 1, 2, 2] }] }] });
  assert.equal(face.frames.length, 1);
  assert.equal(face.frames[0].bytes.length, 1024);
  assert.throws(() => checkAndPrepareFace('bad', { frames: [] }), /bad.*at least one frame/s);
  assert.throws(() => checkAndPrepareFace('bad', { frames: [{ shapes: [{ rect: [1, 2, 3] }] }] }), /rect.*four numbers/s);
});

test('a face pack replaces the faces it has and keeps the default for the rest', async () => {
  const { mkdtempSync, mkdirSync, writeFileSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { loadFacePack } = await import('../src/load-faces.js');
  const folder = mkdtempSync(join(tmpdir(), 'tictac-buddy-faces-'));
  const write = (pack, name, description) => {
    mkdirSync(join(folder, pack), { recursive: true });
    writeFileSync(join(folder, pack, `${name}.json`), JSON.stringify({ description, frames: [{ shapes: [{ rect: [0, 0, 1, 1] }] }] }));
  };
  write('default', 'idle', 'plain idle');
  write('default', 'working', 'plain working');
  write('robot', 'idle', 'robot idle');
  const faces = loadFacePack(folder, 'robot');
  assert.equal(faces.get('idle').description, 'robot idle');
  assert.equal(faces.get('working').description, 'plain working');
  assert.equal(loadFacePack(folder).get('idle').description, 'plain idle');
  assert.throws(() => loadFacePack(folder, 'nope'), /nope.*Packs you have: default, robot/s);
});

test('the default pack that ships loads', async () => {
  const { loadFacePack } = await import('../src/load-faces.js');
  const faces = loadFacePack(fileURLToPath(new URL('../faces', import.meta.url)));
  assert.ok(faces.has('idle'));
  for (const name of ['idle', 'working', 'waiting', 'done', 'asleep', 'unimpressed', 'new-video']) assert.ok(faces.has(name), name);
});

test('the robot pack that ships restyles six faces and leaves new-video to the default', async () => {
  const { loadFacePack, listFacePacks } = await import('../src/load-faces.js');
  const folder = fileURLToPath(new URL('../faces', import.meta.url));
  for (const pack of ['default', 'robot']) assert.ok(listFacePacks(folder).includes(pack), pack);
  const plain = loadFacePack(folder);
  const robot = loadFacePack(folder, 'robot');
  assert.equal(robot.size, plain.size);
  assert.notDeepEqual(robot.get('idle').frames[0].bytes, plain.get('idle').frames[0].bytes);
  assert.deepEqual(robot.get('new-video').frames[0].bytes, plain.get('new-video').frames[0].bytes);
});
