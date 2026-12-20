/**
 * The clock the device core is given. The core never reads the time or starts a
 * timer any other way, so a test can give it a clock that only moves when told.
 *
 * @typedef {object} Clock
 * @property {() => number} now
 *     Milliseconds, only ever compared with an earlier now().
 * @property {() => string} timeAsText
 *     The time now as ISO 8601 text, like 2026-12-20T10:00:00.000Z, for the log.
 * @property {(milliseconds: number, doThis: () => void) => (() => void)} startTimer
 *     Runs doThis once, that many milliseconds from now. Gives a function that stops it.
 *     A timer never keeps the program from exiting.
 */
