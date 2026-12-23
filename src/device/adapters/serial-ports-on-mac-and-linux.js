// The serial ports on a Mac and on Linux, where the board shows up as
// /dev/cu.usbmodem... and /dev/ttyACM... A port is a terminal device, so it is
// set to pass raw bytes with stty (no echo, nothing translated, 8 bits), and read
// through a tty.ReadStream, which never blocks the program or keeps it running.
import { execFile } from 'node:child_process';
import { closeSync, constants, openSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { ReadStream } from 'node:tty';

const NAMES_OF_THE_BOARD = { darwin: /^cu\.usbmodem/, linux: /^ttyACM\d+$/ };
const STTY_NAMES_THE_PORT_WITH = { darwin: '-f', linux: '-F' };
const RAW_BYTES = ['raw', '-echo', '-echoe', '-echok', '-echonl', '-icanon', '-isig', '-iexten', '-opost', '-onlcr', '-icrnl', '-inlcr', '-igncr', '-ixon', '-ixoff', 'cs8', '-parenb', '-cstopb', 'clocal', 'cread', '-crtscts', 'min', '1', 'time', '0'];
const STTY_TIME_LIMIT_MS = 3000;
const MOST_BYTES_WAITING_TO_GO = 4096;
// O_EXLOCK from the Mac's <fcntl.h>, which Node does not name: no other program that asks
// for the lock, another tictac buddy included, can open the port while this lock is held.
const MAC_EXCLUSIVE_LOCK = 0x20;
const { O_RDONLY, O_RDWR, O_NOCTTY, O_NONBLOCK } = constants;

function closeQuietly(file) {
  if (file === null) return;
  try {
    closeSync(file);
  } catch {
    // already closed
  }
}

function setToRawBytes(platform, path) {
  return new Promise((resolve, reject) => {
    execFile('stty', [STTY_NAMES_THE_PORT_WITH[platform], path, ...RAW_BYTES], { timeout: STTY_TIME_LIMIT_MS }, (error) => (error ? reject(error) : resolve()));
  });
}

function aPortReadingFrom(file, lock, tellTheLink) {
  const stream = new ReadStream(file);
  // libuv opens the terminal again for itself and leaves this file as a copy of it.
  if (stream._handle?.fd !== file) closeQuietly(file);
  stream.unref();
  let open = true;
  const shut = () => {
    open = false;
    stream.destroy();
    closeQuietly(lock);
  };
  const closedBy = (why) => {
    if (!open) return;
    shut();
    tellTheLink.portClosed(why);
  };
  stream.on('data', (chunk) => { if (open) tellTheLink.bytesArrived(new Uint8Array(chunk)); });
  stream.on('error', (error) => closedBy(error.code ?? 'error'));
  stream.on('end', () => closedBy('closed'));
  stream.on('close', () => closedBy('closed'));
  return {
    write(bytes) {
      if (!open || stream.destroyed || stream.writableLength >= MOST_BYTES_WAITING_TO_GO) return false;
      stream.write(bytes);
      return true;
    },
    close() { if (open) shut(); },
  };
}

/** SerialPorts (src/device/ports/serial-ports.js) on a Mac or on Linux. */
export function createSerialPortsOnMacAndLinux({ platform = process.platform, devFolder = '/dev' } = {}) {
  return {
    listPortsThatMightBeTheBoard() {
      try {
        return readdirSync(devFolder).filter((name) => NAMES_OF_THE_BOARD[platform]?.test(name)).sort().map((name) => join(devFolder, name));
      } catch {
        return [];
      }
    },
    async openPort(path, tellTheLink) {
      let lock = null;
      let file = null;
      try {
        if (platform === 'darwin') lock = openSync(path, O_RDONLY | O_NOCTTY | O_NONBLOCK | MAC_EXCLUSIVE_LOCK);
        file = openSync(path, O_RDWR | O_NOCTTY | O_NONBLOCK);
        await setToRawBytes(platform, path);
        return aPortReadingFrom(file, lock, tellTheLink);
      } catch (error) {
        closeQuietly(file);
        closeQuietly(lock);
        throw error;
      }
    },
  };
}

const NO_PORTS_HERE_YET = {
  listPortsThatMightBeTheBoard: () => [],
  openPort: () => Promise.reject(new Error('Tictac buddy cannot open serial ports on this computer yet.')),
};

/** The serial ports of the computer tictac buddy runs on. */
export function serialPortsForThisComputer(platform = process.platform) {
  return NAMES_OF_THE_BOARD[platform] ? createSerialPortsOnMacAndLinux({ platform }) : NO_PORTS_HERE_YET;
}
