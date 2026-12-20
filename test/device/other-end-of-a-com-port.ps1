# The other end of a COM port pair, for the Windows serial port adapter's test.
#
# Opens the COM port named by the environment variable OTHER_END_PORT (one end of a
# virtual null-modem pair; the adapter opens the other end) and says "open" on its
# standard error. Then it passes bytes on, unchanged, until its standard input ends,
# and closes its end:
#     its standard input  -> the port
#     the port            -> its standard output
# With OTHER_END_DEAF=1 it never reads what arrives at the port.
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$port = New-Object System.IO.Ports.SerialPort $env:OTHER_END_PORT, 115200, 'None', 8, 'One'
$port.Handshake = 'None'
$port.DtrEnable = $true
$port.RtsEnable = $true
$port.WriteTimeout = 2000
$port.Open()
$in = [Console]::OpenStandardInput()
$out = [Console]::OpenStandardOutput()
$tasks = New-Object System.Collections.Generic.List[System.Threading.Tasks.Task]
if ($env:OTHER_END_DEAF -ne '1') { $tasks.Add($port.BaseStream.CopyToAsync($out, 4096)) }
[Console]::Error.WriteLine('open')
$buffer = New-Object byte[] 65536
while ($true) {
  $count = $in.Read($buffer, 0, $buffer.Length)
  if ($count -eq 0) { break }
  $port.Write($buffer, 0, $count)
}
$port.Close()
