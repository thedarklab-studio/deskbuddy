import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildFrame, cobsDecode, cobsEncode, crc16, createFrameReader, LONGEST_ENCODED } from '../../src/device/core/message-format.js';

const examples = JSON.parse(readFileSync(new URL('./example-messages.json', import.meta.url), 'utf8'));
const bytesOf = (hexText) => new Uint8Array(Buffer.from(hexText, 'hex'));
const hexOf = (bytes) => Buffer.from(bytes).toString('hex');
const toTheBoard = examples.good.filter((example) => example.direction === 'to board');
const toTheProgram = examples.good.filter((example) => example.direction === 'to program');
const meaningToBuild = ({ meaning }) => (meaning.type === 'PICTURE' ? { ...meaning, pixels: bytesOf(meaning.pixels) } : meaning);

function readAll(chunks) {
  const reader = createFrameReader();
  return chunks.flatMap((chunk) => reader.take(chunk));
}

const oneByteAtATime = (chunks) => chunks.flatMap((chunk) => [...chunk].map((byte) => Uint8Array.of(byte)));

// The program never reads a PICTURE: a type only the other side sends is an unknown type to it.
const whyTheProgramIgnores = (example) => (example.name.startsWith('PICTURE') && example.why === 'wrong picture size' ? 'unknown type' : example.why);

test('the CRC-16 of the text 123456789 is 0x29B1', () => {
  assert.equal(crc16(new TextEncoder().encode('123456789')), 0x29b1);
});

test('COBS encodes and decodes every case in the table of message-format.md', () => {
  const run = (from, to) => Array.from({ length: to - from + 1 }, (_, index) => from + index);
  const table = [
    [[0x00], [0x01, 0x01]],
    [[0x00, 0x00], [0x01, 0x01, 0x01]],
    [[0x11, 0x22, 0x00, 0x33], [0x03, 0x11, 0x22, 0x02, 0x33]],
    [[0x11, 0x22, 0x33, 0x44], [0x05, 0x11, 0x22, 0x33, 0x44]],
    [[0x11, 0x00, 0x00, 0x00], [0x02, 0x11, 0x01, 0x01, 0x01]],
    [run(0x01, 0xfe), [0xff, ...run(0x01, 0xfe)]],
    [run(0x00, 0xfe), [0x01, 0xff, ...run(0x01, 0xfe)]],
    [run(0x01, 0xff), [0xff, ...run(0x01, 0xfe), 0x02, 0xff]],
    [[], [0x01]],
  ];
  for (const [body, encoded] of table) {
    assert.deepEqual([...cobsEncode(Uint8Array.from(body))], encoded, `encoding ${hexOf(body)}`);
    assert.deepEqual([...cobsDecode(Uint8Array.from(encoded))], body, `decoding ${hexOf(encoded)}`);
  }
  assert.equal(cobsDecode(bytesOf('051122')), null, 'a block running past the end is broken');
});

test('every example the program sends is built to exactly its bytes', () => {
  assert.ok(toTheBoard.length >= 5);
  for (const example of toTheBoard) {
    const frame = buildFrame(meaningToBuild(example));
    assert.equal(hexOf(frame), example.wire_hex, example.name);
    assert.equal(hexOf(cobsDecode(frame.subarray(0, -1))), example.body_hex, example.name);
  }
});

test('the program refuses to build a picture whose pixel bytes do not fit its size', () => {
  assert.throws(() => buildFrame({ type: 'PICTURE', width: 128, height: 64, pixels: new Uint8Array(1023) }), /1024/);
});

test('every example the board sends is read to its meaning, whole and byte by byte', () => {
  assert.ok(toTheProgram.length >= 6);
  for (const example of toTheProgram) {
    const wire = [bytesOf(example.wire_hex)];
    assert.deepEqual(readAll(wire), [{ meaning: example.meaning }], example.name);
    assert.deepEqual(readAll(oneByteAtATime(wire)), [{ meaning: example.meaning }], `${example.name}, byte by byte`);
  }
});

test('a message only the program sends is an unknown type when the program reads it', () => {
  for (const example of toTheBoard) assert.deepEqual(readAll([bytesOf(example.wire_hex)]), [{ ignored: 'unknown type' }], example.name);
});

test('every ignored example is ignored for its reason, and the next good frame is still read', () => {
  const stillHereToo = toTheProgram.find((example) => example.name === 'STILL_HERE_TOO');
  for (const example of examples.ignored) {
    const wire = [bytesOf(example.wire_hex), bytesOf(stillHereToo.wire_hex)];
    const expected = [{ ignored: whyTheProgramIgnores(example) }, { meaning: stillHereToo.meaning }];
    assert.deepEqual(readAll(wire), expected, example.name);
    assert.deepEqual(readAll(oneByteAtATime(wire)), expected, `${example.name}, byte by byte`);
  }
});

test('every stream gives its notes in order, in the listed chunks and byte by byte', () => {
  assert.ok(examples.streams.length >= 5);
  for (const stream of examples.streams) {
    const chunks = stream.chunks_hex.map(bytesOf);
    assert.deepEqual(readAll(chunks), stream.expect, stream.name);
    assert.deepEqual(readAll(oneByteAtATime(chunks)), stream.expect, `${stream.name}, byte by byte`);
  }
});

test('the reader never keeps more than the longest frame, however long the line runs without a 0x00', () => {
  const reader = createFrameReader();
  for (let round = 0; round < 10; round += 1) {
    assert.deepEqual(reader.take(new Uint8Array(3000).fill(0x11)), []);
    assert.ok(reader.bytesKept() <= LONGEST_ENCODED, `kept ${reader.bytesKept()} bytes`);
  }
  assert.deepEqual(reader.take(Uint8Array.of(0)), [{ ignored: 'body too long' }]);
  assert.equal(reader.bytesKept(), 0);
});
