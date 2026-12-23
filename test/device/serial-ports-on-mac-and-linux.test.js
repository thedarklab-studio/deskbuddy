import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createSerialPortsOnMacAndLinux, serialPortsForThisComputer } from '../../src/device/adapters/serial-ports-on-mac-and-linux.js';

const OTHER_END = fileURLToPath(new URL('./other-end-of-a-serial-port.py', import.meta.url));
const ADAPTER = new URL('../../src/device/adapters/serial-ports-on-mac-and-linux.js', import.meta.url).href;
const ON_MAC_OR_LINUX = process.platform === 'darwin' || process.platform === 'linux';
const HAS_PYTHON = spawnSync('python3', ['--version']).status === 0;
const needsAPseudoTerminal = !ON_MAC_OR_LINUX ? 'the adapter is only used on a Mac and on Linux'
  : !HAS_PYTHON ? 'python3 is not installed, and it plays the other end of the port: install Python 3 to run this test' : false;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const until = async (isSo, limitMs = 3000) => { for (let waited = 0; waited < limitMs && !isSo(); waited += 10) await sleep(10); };
const filesOpen = () => readdirSync('/dev/fd').length;

/** A pseudo-terminal with Python at the other end. received holds what reached Python through the port. */
async function theOtherEnd(...options) {
  const python = spawn('python3', [OTHER_END, ...options], { stdio: ['pipe', 'pipe', 'inherit'] });
  const end = { python, path: null, received: Buffer.alloc(0) };
  python.stdout.on('data', (chunk) => {
    if (end.path === null) {
      const line = chunk.indexOf(0x0a);
      end.path = chunk.subarray(0, line).toString();
      end.received = chunk.subarray(line + 1);
    } else {
      end.received = Buffer.concat([end.received, chunk]);
    }
  });
  end.exited = new Promise((resolve) => python.once('exit', resolve));
  await until(() => end.path !== null);
  return end;
}

function listener() {
  const heard = { bytes: Buffer.alloc(0), closedBecause: [] };
  heard.tellTheLink = {
    bytesArrived: (bytes) => { heard.bytes = Buffer.concat([heard.bytes, bytes]); },
    portClosed: (why) => heard.closedBecause.push(why),
  };
  return heard;
}

test('it lists the USB serial ports a board shows up as, and nothing else', () => {
  const folder = mkdtempSync(join(tmpdir(), 'tictac-buddy-dev-'));
  try {
    for (const name of ['cu.usbmodem1101', 'tty.usbmodem1101', 'cu.Bluetooth-Incoming-Port', 'ttyACM0', 'ttyS0', 'ttyUSB0']) writeFileSync(join(folder, name), '');
    assert.deepEqual(createSerialPortsOnMacAndLinux({ platform: 'darwin', devFolder: folder }).listPortsThatMightBeTheBoard(), [join(folder, 'cu.usbmodem1101')]);
    assert.deepEqual(createSerialPortsOnMacAndLinux({ platform: 'linux', devFolder: folder }).listPortsThatMightBeTheBoard(), [join(folder, 'ttyACM0')]);
    assert.deepEqual(createSerialPortsOnMacAndLinux({ platform: 'linux', devFolder: join(folder, 'missing') }).listPortsThatMightBeTheBoard(), []);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

test('on Windows there are no ports here yet', async () => {
  const ports = serialPortsForThisComputer('win32');
  assert.deepEqual(await ports.listPortsThatMightBeTheBoard(), []);
  await assert.rejects(ports.openPort('COM3', listener().tellTheLink));
});

test('a port that does not exist is refused, and nothing is left open', { skip: !ON_MAC_OR_LINUX }, async () => {
  const before = filesOpen();
  await assert.rejects(createSerialPortsOnMacAndLinux().openPort('/dev/cu.usbmodem-not-here', listener().tellTheLink));
  assert.equal(filesOpen(), before);
});

test('all 256 byte values cross the port unchanged both ways, and a 1107-byte frame goes in one write', { skip: needsAPseudoTerminal }, async () => {
  const end = await theOtherEnd();
  const heard = listener();
  const port = await createSerialPortsOnMacAndLinux().openPort(end.path, heard.tellTheLink);
  const everyByte = Buffer.from(Array.from({ length: 256 }, (_, value) => value));
  const longestFrame = Buffer.alloc(1107, 0x0a);
  longestFrame[1106] = 0;
  assert.equal(port.write(everyByte), true);
  assert.equal(port.write(longestFrame), true);
  end.python.stdin.write(everyByte);
  await until(() => end.received.length >= 256 + 1107 && heard.bytes.length >= 256);
  await sleep(200);
  assert.deepEqual(end.received, Buffer.concat([everyByte, longestFrame]), 'what the program wrote, with nothing changed and nothing added');
  assert.deepEqual(heard.bytes, everyByte, 'what the other end wrote, with nothing changed and nothing echoed');
  port.close();
  end.python.stdin.end();
  await end.exited;
});

test('when the other end closes, the adapter says so once and nothing breaks', { skip: needsAPseudoTerminal }, async () => {
  const end = await theOtherEnd();
  const heard = listener();
  const port = await createSerialPortsOnMacAndLinux().openPort(end.path, heard.tellTheLink);
  end.python.stdin.end();
  await end.exited;
  await until(() => heard.closedBecause.length > 0);
  assert.equal(heard.closedBecause.length, 1);
  assert.equal(port.write(Uint8Array.of(1, 2, 3)), false);
  port.close();
  await sleep(100);
  assert.equal(heard.closedBecause.length, 1);
});

test('when the other end stops reading, writes are refused instead of piling up', { skip: needsAPseudoTerminal }, async () => {
  const end = await theOtherEnd('deaf');
  const port = await createSerialPortsOnMacAndLinux().openPort(end.path, listener().tellTheLink);
  let taken = 0;
  for (let frame = 0; frame < 1000; frame += 1) {
    if (port.write(new Uint8Array(1107).fill(0x55))) taken += 1;
    if (frame % 50 === 0) await sleep(1);
  }
  assert.ok(taken < 200, `the port took ${taken} of 1000 frames while nobody read them`);
  port.close();
  end.python.stdin.end();
  await end.exited;
});

test('opening and closing a port many times leaves no file open', { skip: needsAPseudoTerminal }, async () => {
  const end = await theOtherEnd();
  const ports = createSerialPortsOnMacAndLinux();
  const before = filesOpen();
  for (let time = 0; time < 20; time += 1) {
    const port = await ports.openPort(end.path, listener().tellTheLink);
    port.close();
    await sleep(5);
  }
  await sleep(100);
  assert.equal(filesOpen(), before);
  end.python.stdin.end();
  await end.exited;
});

test('on a Mac a port that is open cannot be opened a second time, until it is closed', { skip: needsAPseudoTerminal || (process.platform !== 'darwin' && 'only a Mac can lock a port with built-in modules') }, async () => {
  const end = await theOtherEnd();
  const ports = createSerialPortsOnMacAndLinux();
  const first = await ports.openPort(end.path, listener().tellTheLink);
  await assert.rejects(ports.openPort(end.path, listener().tellTheLink));
  first.close();
  const again = await ports.openPort(end.path, listener().tellTheLink);
  again.close();
  end.python.stdin.end();
  await end.exited;
});

test('an open port never keeps the program from exiting', { skip: needsAPseudoTerminal }, async () => {
  const end = await theOtherEnd();
  const program = `const { createSerialPortsOnMacAndLinux } = await import(${JSON.stringify(ADAPTER)});
await createSerialPortsOnMacAndLinux().openPort(${JSON.stringify(end.path)}, { bytesArrived() {}, portClosed() {} });
console.log('open');`;
  const child = spawn(process.execPath, ['--input-type=module', '-e', program], { stdio: ['ignore', 'pipe', 'inherit'] });
  let printed = '';
  child.stdout.on('data', (chunk) => { printed += chunk; });
  const exited = await Promise.race([new Promise((resolve) => child.once('exit', (code) => resolve(code))), sleep(5000).then(() => 'still running')]);
  if (exited === 'still running') child.kill('SIGKILL');
  assert.equal(printed.trim(), 'open');
  assert.equal(exited, 0);
  end.python.stdin.end();
  await end.exited;
});
