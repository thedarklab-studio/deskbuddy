/**
 * The file the device core's capped log writes to. The core decides each line and
 * when to start a new file; the adapter only touches the disk, and a write that fails
 * never throws.
 *
 * @typedef {object} LogFile
 * @property {() => number} bytesInTheFileNow
 *     How long the current file is, 0 when there is none.
 * @property {(text: string) => void} append
 *     Adds the text at the end of the current file.
 * @property {() => void} startANewFile
 *     The current file becomes the one before it, replacing the old one before it,
 *     and the current file starts empty.
 */
