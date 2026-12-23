// The serial ports on Windows, where the board shows up as a COM port of the USB
// serial driver. Node's own files cannot use a COM port: a read on one never returns
// and cannot be stopped, so the program could neither close the port nor exit. So
// each open port is a small Windows PowerShell helper, which comes with Windows: it
// opens the port with .NET's SerialPort (raw bytes, 8 data bits, no parity, no flow
// control) and passes bytes on unchanged, its standard input to the port and the port
// to its standard output. Node reads the helper through pipes, which never block the
// program or keep it running.
import { execFile, spawn } from 'node:child_process';

const SERIAL_PORT_LIST = ['query', 'HKLM\\HARDWARE\\DEVICEMAP\\SERIALCOMM'];
const USB_SERIAL_DRIVER = /^\\Device\\USBSER/i;
const PORT_IN_THE_LIST = /^\s*(\\Device\\\S+)\s+REG_SZ\s+(COM\d+)\s*$/i;
const A_COM_PORT = /^COM\d{1,3}$/i;
const LIST_TIME_LIMIT_MS = 3000;
const OPEN_TIME_LIMIT_MS = 15000;
const MOST_BYTES_WAITING_TO_GO = 4096;
const SAYS_OPEN = 'tictac-buddy-port-open';
const SAYS_FAILED = 'tictac-buddy-port-failed';
const CARRIER_DROPPED = 3;
// The helpers run in the Windows folder, not in tictac buddy's: on Windows a folder that
// a running program started in cannot be deleted, and a helper may outlive tictac buddy
// by a moment.
const AWAY_FROM_THE_PROGRAM = process.env.SystemRoot;

// The helper. It ends when its standard input ends (the program closed the port or
// exited), when the port fails (the cable was pulled), or when the carrier it had
// drops (the other end hung up). A write the port cannot take within half a second
// is dropped, so nothing piles up while nobody reads.
const HELPER = `
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
try {
  $port = New-Object System.IO.Ports.SerialPort $env:TICTACBUDDY_PORT, 115200, 'None', 8, 'One'
  $port.Handshake = 'None'; $port.DtrEnable = $true; $port.RtsEnable = $true
  $port.ReadTimeout = -1; $port.WriteTimeout = 500
  $port.Open()
} catch { [Console]::Error.WriteLine('${SAYS_FAILED} ' + $_.Exception.InnerException.Message + $_.Exception.Message); exit 1 }
$in = [Console]::OpenStandardInput(); $out = [Console]::OpenStandardOutput()
$fromPort = $port.BaseStream.CopyToAsync($out, 4096)
$buffer = New-Object byte[] 65536
$hadCarrier = $port.CDHolding
[Console]::Error.WriteLine('${SAYS_OPEN}')
$reading = $in.ReadAsync($buffer, 0, $buffer.Length)
while ($true) {
  $done = [Threading.Tasks.Task]::WaitAny([Threading.Tasks.Task[]]@($reading, $fromPort), 200)
  if ($port.CDHolding) { $hadCarrier = $true } elseif ($hadCarrier) { exit ${CARRIER_DROPPED} }
  if ($done -eq -1) { continue }
  if ($done -eq 1) { exit 2 }
  $count = $reading.Result
  if ($count -eq 0) { $port.Close(); exit 0 }
  try { $port.Write($buffer, 0, $count) } catch [TimeoutException] { }
  $reading = $in.ReadAsync($buffer, 0, $buffer.Length)
}
`;
const HELPER_ARGUMENTS = ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-OutputFormat', 'Text', '-EncodedCommand', Buffer.from(HELPER, 'utf16le').toString('base64')];

function readTheSerialPortListFromTheRegistry() {
  return new Promise((resolve, reject) => {
    execFile('reg', SERIAL_PORT_LIST, { cwd: AWAY_FROM_THE_PROGRAM, timeout: LIST_TIME_LIMIT_MS, windowsHide: true }, (error, stdout) => (error ? reject(error) : resolve(stdout)));
  });
}

const portNumber = (name) => Number(name.slice(3));

function usbSerialPortsIn(list) {
  return list.split(/\r?\n/).map((line) => line.match(PORT_IN_THE_LIST)).filter((found) => found && USB_SERIAL_DRIVER.test(found[1]))
    .map((found) => found[2].toUpperCase()).sort((one, other) => portNumber(one) - portNumber(other));
}

function letGo(helper) {
  helper.unref();
  for (const pipe of [helper.stdin, helper.stdout, helper.stderr]) pipe.unref?.();
}

function aPortThrough(helper, tellTheLink) {
  let open = true;
  const closedBy = (why) => {
    if (!open) return;
    open = false;
    helper.kill();
    tellTheLink.portClosed(why);
  };
  helper.stdout.on('data', (chunk) => { if (open) tellTheLink.bytesArrived(new Uint8Array(chunk)); });
  helper.stdin.on('error', (error) => closedBy(error.code ?? 'error'));
  helper.on('exit', (code) => closedBy(code === CARRIER_DROPPED ? 'hangup' : 'closed'));
  return {
    write(bytes) {
      if (!open || helper.stdin.destroyed || helper.stdin.writableLength >= MOST_BYTES_WAITING_TO_GO) return false;
      helper.stdin.write(bytes);
      return true;
    },
    close() {
      if (!open) return;
      open = false;
      helper.kill();
    },
  };
}

function startTheHelper(path, tellTheLink) {
  return new Promise((resolve, reject) => {
    const helper = spawn('powershell.exe', HELPER_ARGUMENTS, { cwd: AWAY_FROM_THE_PROGRAM, env: { ...process.env, TICTACBUDDY_PORT: path }, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
    let said = '';
    let waiting = true;
    const fail = (why) => {
      if (!waiting) return;
      waiting = false;
      clearTimeout(timeLimit);
      helper.kill();
      reject(new Error(`Tictac buddy could not open ${path}: ${why}`));
    };
    const timeLimit = setTimeout(() => fail('it did not open in time'), OPEN_TIME_LIMIT_MS);
    helper.on('error', (error) => fail(error.message));
    helper.stdin.on('error', () => {});
    helper.on('exit', () => fail(said.split(SAYS_FAILED)[1]?.split(/\r?\n/)[0].trim() || 'the port helper stopped'));
    helper.stderr.on('data', (chunk) => {
      said += chunk;
      if (!waiting || !said.includes(SAYS_OPEN)) return;
      waiting = false;
      clearTimeout(timeLimit);
      letGo(helper);
      resolve(aPortThrough(helper, tellTheLink));
    });
  });
}

/** SerialPorts (src/device/ports/serial-ports.js) on Windows. */
export function createSerialPortsOnWindows({ readTheSerialPortList = readTheSerialPortListFromTheRegistry } = {}) {
  return {
    async listPortsThatMightBeTheBoard() {
      try {
        return usbSerialPortsIn(await readTheSerialPortList());
      } catch {
        return [];
      }
    },
    async openPort(path, tellTheLink) {
      if (!A_COM_PORT.test(path)) throw new Error(`Tictac buddy could not open ${path}: it is not a COM port name like COM3.`);
      return startTheHelper(path.toUpperCase(), tellTheLink);
    },
  };
}
