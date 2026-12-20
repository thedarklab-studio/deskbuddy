/**
 * The serial ports the device link looks through for the board.
 *
 * @typedef {object} SerialPorts
 * @property {() => string[] | Promise<string[]>} listPortsThatMightBeTheBoard
 *     The paths of the ports that could be the board, like /dev/cu.usbmodem101.
 * @property {(path: string, tellTheLink: TellTheLink) => Promise<OpenPort>} openPort
 *     Opens a port for raw bytes both ways. Rejects when it cannot be opened.
 *
 * @typedef {object} TellTheLink
 * @property {(bytes: Uint8Array) => void} bytesArrived
 *     Called with the bytes as they come in, in chunks of any size.
 * @property {(why: string) => void} portClosed
 *     Called once when the port closes by itself or fails: why is one word,
 *     like "closed" or an error code like "EIO". Never called after close().
 *
 * @typedef {object} OpenPort
 * @property {(bytes: Uint8Array) => boolean} write
 *     Sends one whole frame, or drops it and gives false when the port is full.
 *     Never waits and never throws.
 * @property {() => void} close
 */
