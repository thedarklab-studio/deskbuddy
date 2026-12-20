// The messages between the program and the board, as device/format/message-format.md
// describes them: CRC-16, COBS, the frames the program sends, and a reader for the
// frames the board sends. Pure code: no files, no timers, no ports.

export const FORMAT_VERSION = 1;
export const LONGEST_BODY = 1100;
export const LONGEST_ENCODED = LONGEST_BODY + Math.ceil(LONGEST_BODY / 254);
export const MOST_LOG_ENTRIES = 50;
const CRC_SIZE = 2;
const LOG_ENTRY_SIZE = 7;
const LONGEST_COBS_BLOCK = 254;

export const BROKEN_COBS = 'broken COBS';
export const WRONG_CRC = 'wrong crc';
export const BODY_TOO_SHORT = 'body too short';
export const BODY_TOO_LONG = 'body too long';
export const UNKNOWN_TYPE = 'unknown type';
export const PAYLOAD_TOO_SHORT = 'payload too short';
export const TOO_MANY_LOG_ENTRIES = 'too many log entries';

export const TYPE_THE_PROGRAM_SENDS = { WHO_ARE_YOU: 0x01, PICTURE: 0x02, STILL_HERE: 0x03, SEND_LOG: 0x04, SET_SCREEN_CHIP: 0x05 };
export const TYPE_THE_BOARD_SENDS = { I_AM: 0x81, BUTTON: 0x82, LOG: 0x83, SHOWING: 0x84, WENT_IDLE: 0x85, STILL_HERE_TOO: 0x86 };

export const CHIP_NAMES = { 1: 'SSD1306', 2: 'SH1106' };
export const RESTART_REASON_NAMES = { 0: 'unknown', 1: 'power-on', 2: 'watchdog', 3: 'crash', 4: 'software-reset', 5: 'brownout' };
export const BOARD_LOG_CODE_NAMES = {
  1: 'started', 2: 'damaged-message', 3: 'unknown-type', 4: 'message-too-long', 5: 'wrong-picture-size',
  6: 'went-idle-after-silence', 7: 'program-came-back', 8: 'screen-did-not-answer', 9: 'screen-set-up-again', 10: 'screen-chip-changed',
};

/** Little-endian fields, each [name, size in bytes], in the order they travel. */
const FIELDS_THE_BOARD_SENDS = {
  I_AM: [['format', 1], ['firmware_major', 1], ['firmware_minor', 1], ['firmware_patch', 1], ['width', 2], ['height', 2], ['chip', 1], ['longest_body', 2]],
  BUTTON: [['held_milliseconds', 4]],
  LOG: [['restart_reason', 1], ['seconds_since_start', 4], ['count', 1]],
  SHOWING: [['crc', 2]],
  WENT_IDLE: [],
  STILL_HERE_TOO: [['seconds_since_start', 4]],
};
const LOG_ENTRY_FIELDS = [['at_seconds', 4], ['code', 1], ['detail', 2]];
const NAME_OF_THE_BOARD_TYPE = Object.fromEntries(Object.entries(TYPE_THE_BOARD_SENDS).map(([name, type]) => [type, name]));

/** CRC-16/CCITT-FALSE: polynomial 0x1021, starting at 0xFFFF, no reflection, no final xor. */
export function crc16(bytes) {
  let crc = 0xffff;
  for (const byte of bytes) {
    crc ^= byte << 8;
    for (let bit = 0; bit < 8; bit += 1) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc;
}

export function cobsEncode(body) {
  const encoded = [];
  let block = [];
  const endBlock = () => { encoded.push(block.length + 1, ...block); block = []; };
  for (const byte of body) {
    if (byte === 0) {
      endBlock();
      continue;
    }
    block.push(byte);
    if (block.length === LONGEST_COBS_BLOCK) endBlock();
  }
  const endsOnAFullBlock = body.length > 0 && body[body.length - 1] !== 0 && block.length === 0;
  if (!endsOnAFullBlock) endBlock();
  return Uint8Array.from(encoded);
}

/** The decoded body, or null when the bytes are not a COBS encoding. */
export function cobsDecode(encoded) {
  const decoded = [];
  let index = 0;
  while (index < encoded.length) {
    const code = encoded[index];
    if (code === 0 || index + code > encoded.length) return null;
    for (let at = index + 1; at < index + code; at += 1) {
      if (encoded[at] === 0) return null;
      decoded.push(encoded[at]);
    }
    index += code;
    if (code !== 0xff && index < encoded.length) decoded.push(0);
  }
  return Uint8Array.from(decoded);
}

const littleEndian = (value, size) => Array.from({ length: size }, (_, index) => Math.floor(value / 256 ** index) % 256);
const readLittleEndian = (bytes, at, size) => bytes.slice(at, at + size).reduce((value, byte, index) => value + byte * 256 ** index, 0);

/** The wire frame for a type and its payload: COBS(type + payload + crc) + 0x00. */
export function frameOf(type, payload = []) {
  const typeAndPayload = [type, ...payload];
  const body = Uint8Array.from([...typeAndPayload, ...littleEndian(crc16(typeAndPayload), CRC_SIZE)]);
  return Uint8Array.from([...cobsEncode(body), 0]);
}

export const pictureByteCount = (width, height) => Math.ceil((width * height) / 8);

function picturePayload({ width, height, pixels }) {
  if (pixels.length !== pictureByteCount(width, height)) {
    throw new Error(`A ${width} x ${height} picture needs ${pictureByteCount(width, height)} pixel bytes, not ${pixels.length}.`);
  }
  return [...littleEndian(width, 2), ...littleEndian(height, 2), ...pixels];
}

/** The wire frame of a message the program sends, from its meaning, like { type: 'PICTURE', width, height, pixels }. */
export function buildFrame(meaning) {
  const type = TYPE_THE_PROGRAM_SENDS[meaning.type];
  if (type === undefined) throw new Error(`The program does not send "${meaning.type}".`);
  if (meaning.type === 'PICTURE') return frameOf(type, picturePayload(meaning));
  if (meaning.type === 'SET_SCREEN_CHIP') return frameOf(type, [meaning.chip]);
  return frameOf(type);
}

function readFields(fields, bytes, at) {
  const meaning = {};
  let place = at;
  for (const [name, size] of fields) {
    meaning[name] = readLittleEndian(bytes, place, size);
    place += size;
  }
  return meaning;
}

const sizeOf = (fields) => fields.reduce((total, [, size]) => total + size, 0);

function readLog(payload) {
  const { count, ...header } = readFields(FIELDS_THE_BOARD_SENDS.LOG, payload, 0);
  if (count > MOST_LOG_ENTRIES) return { ignored: TOO_MANY_LOG_ENTRIES };
  const start = sizeOf(FIELDS_THE_BOARD_SENDS.LOG);
  if (payload.length < start + count * LOG_ENTRY_SIZE) return { ignored: PAYLOAD_TOO_SHORT };
  const entries = Array.from({ length: count }, (_, index) => readFields(LOG_ENTRY_FIELDS, payload, start + index * LOG_ENTRY_SIZE));
  return { meaning: { type: 'LOG', ...header, entries } };
}

function readBody(body) {
  if (body.length < 1 + CRC_SIZE) return { ignored: BODY_TOO_SHORT };
  if (body.length > LONGEST_BODY) return { ignored: BODY_TOO_LONG };
  const typeAndPayload = body.subarray(0, body.length - CRC_SIZE);
  if (crc16(typeAndPayload) !== readLittleEndian(body, body.length - CRC_SIZE, CRC_SIZE)) return { ignored: WRONG_CRC };
  const name = NAME_OF_THE_BOARD_TYPE[body[0]];
  if (!name) return { ignored: UNKNOWN_TYPE };
  const payload = typeAndPayload.subarray(1);
  if (payload.length < sizeOf(FIELDS_THE_BOARD_SENDS[name])) return { ignored: PAYLOAD_TOO_SHORT };
  if (name === 'LOG') return readLog(payload);
  return { meaning: { type: name, ...readFields(FIELDS_THE_BOARD_SENDS[name], payload, 0) } };
}

function readEncoded(encoded) {
  const body = cobsDecode(encoded);
  return body === null ? { ignored: BROKEN_COBS } : readBody(body);
}

/**
 * Reads the bytes from the board as they arrive, in chunks of any size.
 * take(bytes) gives a note for each frame that ended in them: { meaning } or { ignored: why }.
 * It never keeps more than one longest frame.
 */
export function createFrameReader() {
  const frame = new Uint8Array(LONGEST_ENCODED);
  let length = 0;
  let tooLong = false;
  return {
    take(bytes) {
      const notes = [];
      for (const byte of bytes) {
        if (byte !== 0) {
          if (length === LONGEST_ENCODED) tooLong = true;
          if (tooLong) length = 0;
          else frame[length++] = byte;
        } else if (tooLong) {
          notes.push({ ignored: BODY_TOO_LONG });
          tooLong = false;
        } else if (length > 0) {
          notes.push(readEncoded(frame.slice(0, length)));
          length = 0;
        }
      }
      return notes;
    },
    bytesKept: () => length,
  };
}
