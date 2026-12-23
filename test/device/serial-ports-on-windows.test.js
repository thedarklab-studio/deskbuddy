import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createSerialPortsOnWindows } from '../../src/device/adapters/serial-ports-on-windows.js';

// The tests that open a real COM port need a virtual null-modem pair, like com0com's:
// set TICTACBUDDY_TEST_COM_PAIR=COM50,COM51. The adapter opens the first, the other end the second.
const OTHER_END = fileURLToPath(new URL('./other-end-of-a-com-port.ps1', import.meta.url));
const ADAPTER = new URL('../../src/device/adapters/serial-ports-on-windows.js', import.meta.url).href;
const [OUR_END, THEIR_END] = (process.env.TICTACBUDDY_TEST_COM_PAIR ?? '').split(',');
const needsAComPortPair = process.platform !== 'win32' ? 'the adapter is only used on Windows'
  : !THEIR_END ? 'no COM port pair to test with: install a virtual null-modem pair (com0com) and set TICTACBUDDY_TEST_COM_PAIR=COMa,COMb' : false;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const until = async (isSo, limitMs = 5000) => { for (let waited = 0; waited < limitMs && !isSo(); waited += 10) await sleep(10); };
const childrenAndPipes = () => process.getActiveResourcesInfo().filter((name) => name === 'ProcessWrap' || name === 'PipeWrap').length;

const REGISTRY_LIST = `
HKEY_LOCAL_MACHINE\\HARDWARE\\DEVICEMAP\\SERIALCOMM
    \\Device\\Serial0    REG_SZ    COM1
    \\Device\\USBSER001    REG_SZ    COM10
    \\Device\\com0com10    REG_SZ    COM50
    \\Device\\USBSER000    REG_SZ    COM3
    \\Device\\BthModem0    REG_SZ    COM7

`;

/** A PowerShell script at the other end of the pair. received holds what reached it through the port. */
async function theOtherEnd({ deaf = false } = {}) {
  const shell = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', OTHER_END], {
    env: { ...process.env, OTHER_END_PORT: THEIR_END, OTHER_END_DEAF: deaf ? '1' : '0' }, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true,
  });
  const end = { shell, open: false, received: Buffer.alloc(0), said: '' };
  shell.stdout.on('data', (chunk) => { end.received = Buffer.concat([end.received, chunk]); });
  shell.stderr.on('data', (chunk) => { end.said += chunk; if (end.said.includes('open')) end.open = true; });
  end.exited = new Promise((resolve) => shell.once('exit', resolve));
  await until(() => end.open || shell.exitCode !== null, 20000);
  assert.ok(end.open, `the other end did not open ${THEIR_END}: ${end.said}`);
  return end;
}

async function closeTheOtherEnd(end) {
  end.shell.stdin.end();
  await end.exited;
}

function listener() {
  const heard = { bytes: Buffer.alloc(0), closedBecause: [] };
  heard.tellTheLink = {
    bytesArrived: (bytes) => { heard.bytes = Buffer.concat([heard.bytes, bytes]); },
    portClosed: (why) => heard.closedBecause.push(why),
  };
  return heard;
}

test('on Windows it lists only the USB serial ports a board shows up as, lowest number first', async () => {
  const ports = createSerialPortsOnWindows({ readTheSerialPortList: async () => REGISTRY_LIST });
  assert.deepEqual(await ports.listPortsThatMightBeTheBoard(), ['COM3', 'COM10']);
});

test('on Windows a computer with no serial ports at all lists none', async () => {
  const ports = createSerialPortsOnWindows({ readTheSerialPortList: async () => { throw new Error('The system was unable to find the specified registry key or value.'); } });
  assert.deepEqual(await ports.listPortsThatMightBeTheBoard(), []);
});

test('on Windows only a COM port name is opened, nothing else', async () => {
  const ports = createSerialPortsOnWindows();
  for (const name of ['COM', 'COM3; del x', '..\\COM3', '/dev/ttyACM0', '\\\\.\\COM3']) {
    await assert.rejects(ports.openPort(name, listener().tellTheLink), /not a COM port/, name);
  }
});

test('on Windows a COM port that does not exist is refused, and nothing is left open', { skip: needsAComPortPair }, async () => {
  const before = childrenAndPipes();
  await assert.rejects(createSerialPortsOnWindows().openPort('COM239', listener().tellTheLink));
  await until(() => childrenAndPipes() === before);
  assert.equal(childrenAndPipes(), before);
});

test('on Windows all 256 byte values cross the port unchanged both ways, and a 1107-byte frame goes in one write', { skip: needsAComPortPair }, async () => {
  const end = await theOtherEnd();
  const heard = listener();
  const port = await createSerialPortsOnWindows().openPort(OUR_END, heard.tellTheLink);
  const everyByte = Buffer.from(Array.from({ length: 256 }, (_, value) => value));
  const longestFrame = Buffer.alloc(1107, 0x0a);
  longestFrame[1106] = 0;
  assert.equal(port.write(everyByte), true);
  assert.equal(port.write(longestFrame), true);
  end.shell.stdin.write(everyByte);
  await until(() => end.received.length >= 256 + 1107 && heard.bytes.length >= 256);
  await sleep(200);
  assert.deepEqual(end.received, Buffer.concat([everyByte, longestFrame]), 'what the program wrote, with nothing changed and nothing added');
  assert.deepEqual(heard.bytes, everyByte, 'what the other end wrote, with nothing changed and nothing echoed');
  port.close();
  await closeTheOtherEnd(end);
});

test('on Windows when the other end closes, the adapter says so once and nothing breaks', { skip: needsAComPortPair }, async () => {
  const end = await theOtherEnd();
  const heard = listener();
  const port = await createSerialPortsOnWindows().openPort(OUR_END, heard.tellTheLink);
  await sleep(500);
  await closeTheOtherEnd(end);
  await until(() => heard.closedBecause.length > 0);
  assert.equal(heard.closedBecause.length, 1);
  assert.equal(port.write(Uint8Array.of(1, 2, 3)), false);
  port.close();
  await sleep(100);
  assert.equal(heard.closedBecause.length, 1);
});

test('on Windows when the other end stops reading, writes are refused instead of piling up', { skip: needsAComPortPair }, async () => {
  const end = await theOtherEnd({ deaf: true });
  const port = await createSerialPortsOnWindows().openPort(OUR_END, listener().tellTheLink);
  let taken = 0;
  for (let frame = 0; frame < 1000; frame += 1) {
    if (port.write(new Uint8Array(1107).fill(0x55))) taken += 1;
    if (frame % 50 === 0) await sleep(1);
  }
  assert.ok(taken < 200, `the port took ${taken} of 1000 frames while nobody read them`);
  port.close();
  await closeTheOtherEnd(end);
});

test('on Windows opening and closing a port many times leaves nothing open', { skip: needsAComPortPair }, async () => {
  const end = await theOtherEnd();
  const ports = createSerialPortsOnWindows();
  const before = childrenAndPipes();
  for (let time = 0; time < 20; time += 1) {
    const port = await ports.openPort(OUR_END, listener().tellTheLink);
    port.close();
    await sleep(5);
  }
  await until(() => childrenAndPipes() === before);
  assert.equal(childrenAndPipes(), before);
  await closeTheOtherEnd(end);
});

test('on Windows a port that is open cannot be opened a second time, until it is closed', { skip: needsAComPortPair }, async () => {
  const end = await theOtherEnd();
  const ports = createSerialPortsOnWindows();
  const first = await ports.openPort(OUR_END, listener().tellTheLink);
  await assert.rejects(ports.openPort(OUR_END, listener().tellTheLink));
  first.close();
  const again = await ports.openPort(OUR_END, listener().tellTheLink);
  again.close();
  await closeTheOtherEnd(end);
});

test('on Windows an open port never keeps the program from exiting', { skip: needsAComPortPair }, async () => {
  const end = await theOtherEnd();
  const program = `const { createSerialPortsOnWindows } = await import(${JSON.stringify(ADAPTER)});
await createSerialPortsOnWindows().openPort(${JSON.stringify(OUR_END)}, { bytesArrived() {}, portClosed() {} });
console.log('open');`;
  const child = spawn(process.execPath, ['--input-type=module', '-e', program], { stdio: ['ignore', 'pipe', 'inherit'] });
  let printed = '';
  child.stdout.on('data', (chunk) => { printed += chunk; });
  const exited = await Promise.race([new Promise((resolve) => child.once('exit', (code) => resolve(code))), sleep(20000).then(() => 'still running')]);
  if (exited === 'still running') child.kill();
  assert.equal(printed.trim(), 'open');
  assert.equal(exited, 0);
  const again = await createSerialPortsOnWindows().openPort(OUR_END, listener().tellTheLink);
  again.close();
  await closeTheOtherEnd(end);
});

test('on Windows looking for ports never holds on to the program\'s folder, so it can be deleted as soon as the program is gone', { skip: process.platform !== 'win32' && 'the adapter is only used on Windows' }, async () => {
  const program = `const { createSerialPortsOnWindows } = await import(${JSON.stringify(ADAPTER)});
const ports = createSerialPortsOnWindows();
setInterval(() => { for (let time = 0; time < 5; time += 1) ports.listPortsThatMightBeTheBoard(); }, 20);
console.log('looking');`;
  for (let round = 0; round < 5; round += 1) {
    const folder = mkdtempSync(join(tmpdir(), 'tictac-buddy-folder-'));
    const child = spawn(process.execPath, ['--input-type=module', '-e', program], { cwd: folder, stdio: ['ignore', 'pipe', 'inherit'] });
    await new Promise((resolve) => child.stdout.once('data', resolve));
    await sleep(300);
    child.kill('SIGKILL');
    await new Promise((resolve) => child.once('exit', resolve));
    rmSync(folder, { recursive: true });
  }
});
