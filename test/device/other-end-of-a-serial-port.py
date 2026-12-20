"""The other end of a serial port, for the serial port adapter's test.

Opens a pseudo-terminal and prints the path of its port side, which the adapter
opens like a USB serial port. Then it passes bytes on, unchanged, until its
standard input ends, and closes its end:
    its standard input  -> the port
    the port            -> its standard output
With the argument "deaf" it never reads what arrives at the port.
"""
import os
import pty
import select
import sys

deaf = sys.argv[1:] == ["deaf"]
this_end, port_end = pty.openpty()
print(os.ttyname(port_end), flush=True)
watching = [0] if deaf else [0, this_end]
while True:
    ready, _, _ = select.select(watching, [], [])
    if this_end in ready:
        arrived = os.read(this_end, 4096)
        sys.stdout.buffer.write(arrived)
        sys.stdout.buffer.flush()
    if 0 in ready:
        incoming = os.read(0, 4096)
        if not incoming:
            os.close(this_end)
            sys.exit(0)
        os.write(this_end, incoming)
