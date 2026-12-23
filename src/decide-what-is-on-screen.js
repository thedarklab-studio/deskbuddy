import { packPixelsIntoBytes, SCREEN_WIDTH, SCREEN_HEIGHT } from './load-faces.js';
import { ICON_SIZE } from './load-icons.js';
import { drawBottomLine, makeTextSafeForScreen, textNeedsToScroll } from './draw-bottom-line.js';
import { drawTopRow, howManyFitInTheTopRow } from './draw-top-row.js';
import { drawBigText, drawPictureInTheMiddle, whatIsWrongWithAPicture } from './draw-what-a-script-sent.js';
import { sayWhatAnEventDid } from './say-what-an-event-did.js';
import { answerWhenSwitchedOff, nameOfTheProgram } from './other-programs.js';

export const IDLE = 'idle';
export const BIG_TEXT = 'big text';
const NO_SOURCE_GIVEN = 'manual';
const LEVEL = { onlyWhenNothingElse: 0, untilSomethingElse: 1, forSomeSeconds: 2, urgent: 3 };
const SCROLL_STEP_MS = 90;
const SCROLL_STEP_PIXELS = 2;
const EACH_URGENT_SOURCE_SHOWS_MS = 3000;
const FORGET_A_SILENT_PROGRAM_AFTER_SECONDS = 30 * 60;
const LONGEST_TIMER_MS = 2 ** 31 - 1;
const NOTHING_SHOWING = { face: IDLE, text: '', icon: '', bigText: '', picture: null };

function levelOf(look) {
  if (look.urgent) return LEVEL.urgent;
  if (look.onlyWhenNothingElse) return LEVEL.onlyWhenNothingElse;
  if (look.seconds) return LEVEL.forSomeSeconds;
  return LEVEL.untilSomethingElse;
}

/** A face or big text: it competes for the screen. An event in the top row alone does not. */
const wantsTheFace = (look) => look.face !== null || look.bigText;

function bottomLineOf(look, text) {
  const fromTheSource = look.showText && !look.bigText ? text : '';
  return look.label && fromTheSource ? makeTextSafeForScreen(`${look.label}: ${fromTheSource}`) : makeTextSafeForScreen(look.label) || fromTheSource;
}

/**
 * Decides what is on the screen and plays its frames.
 * Each source can hold one thing that wants the face, which may also put its
 * icon in the top row, and any number of things in the top row alone. The
 * most urgent face wins; the top row shows every icon that is held.
 * A source takes everything it holds away by sending "idle".
 */
export class Buddy {
  #faces; #events; #icons; #switchedOffPrograms; #displays;
  #held = new Map();
  #showing = NOTHING_SHOWING;
  #topRow = [];
  #listeners = [];
  #sendsSoFar = 0;
  #turn = 0;
  #frame = 0;
  #scroll = 0;
  #frameTimer = null;
  #scrollTimer = null;
  #turnTimer = null;

  constructor({ faces, events, displays, icons = new Map(), switchedOffPrograms = new Set() }) {
    this.#displays = displays;
    this.#use({ faces, events, icons, switchedOffPrograms });
  }

  #use({ faces, events, icons, switchedOffPrograms = new Set() }) {
    if (!faces.has(IDLE)) throw new Error(`There must be a face called "${IDLE}" (${IDLE}.json in the face pack).`);
    this.#faces = faces;
    this.#events = events;
    this.#icons = icons;
    this.#switchedOffPrograms = switchedOffPrograms;
  }

  start() { this.#restartAnimation(); }

  useSettings(settings) {
    this.#use(settings);
    for (const [key, held] of this.#held) {
      const look = this.#events.get(held.event);
      if (!look || key !== this.#keyFor(look, held.source, held.event) || this.#switchedOffPrograms.has(held.program)) this.#forget(key);
    }
    this.#decideAgain({ drawEvenIfNothingChanged: true });
  }

  stop() {
    this.#stopAnimation();
    clearTimeout(this.#turnTimer);
    this.#turnTimer = null;
    for (const held of this.#held.values()) clearTimeout(held.timer);
  }

  whatIsShowing() {
    const { face, text, icon } = this.#showing;
    return { face, text, icon, topRow: this.#topRow.map((item) => ({ icon: item.icon.name, text: item.text })) };
  }

  whatTheBigTextSays() { return this.#showing.bigText; }

  isResting() {
    return this.#whoWantsTheFaceMost().every(({ look }) => levelOf(look) === LEVEL.onlyWhenNothingElse);
  }

  whenSomethingHappens(listener) { this.#listeners.push(listener); }

  handleEvent(event, { text = '', icon = '', source = '', fromAScript = false, picture = null } = {}) {
    const program = fromAScript ? null : nameOfTheProgram(source, icon);
    if (this.#switchedOffPrograms.has(program)) return { ok: true, answer: answerWhenSwitchedOff(program) };
    const from = source || icon || NO_SOURCE_GIVEN;
    if (event === IDLE) {
      for (const [key, held] of this.#held) if (held.source === from) this.#forget(key);
      return this.#afterAnEvent(event, text, from, { ok: true, face: IDLE });
    }
    const look = this.#events.get(event);
    if (!look) {
      const known = [...this.#events.keys()].join(', ') || 'none yet';
      const faces = [...this.#faces.keys()].join(', ');
      return { ok: false, message: `There is no event called "${event}" in settings.json. Add it under "events", like "${event}": { "face": "<one of: ${faces}>", "label": "<a word or two>" }. Events you have: ${known}.` };
    }
    const pictureIsTheIcon = !wantsTheFace(look);
    const wrong = picture === null ? '' : whatIsWrongWithAPicture(picture, pictureIsTheIcon ? ICON_SIZE : SCREEN_WIDTH, pictureIsTheIcon ? ICON_SIZE : SCREEN_HEIGHT);
    if (wrong) return { ok: false, message: `The picture sent with "${event}" ${wrong}` };
    const key = this.#keyFor(look, from, event);
    const heldBefore = this.#held.get(key);
    const order = heldBefore?.event === event ? heldBefore.order : ++this.#sendsSoFar;
    this.#forget(key);
    const seconds = look.seconds ?? (fromAScript ? null : FORGET_A_SILENT_PROGRAM_AFTER_SECONDS);
    const forgetIt = () => { this.#forget(key); this.#decideAgain(); };
    this.#held.set(key, {
      source: from, program, event, picture, order,
      text: makeTextSafeForScreen(text),
      icon: look.icon ?? (this.#icons.has(icon) ? icon : ''),
      timer: seconds === null ? null : setTimeout(forgetIt, Math.min(seconds * 1000, LONGEST_TIMER_MS)),
    });
    const result = { ok: true, face: look.face ?? IDLE };
    if (icon && !this.#icons.has(icon)) result.warning = `No icon called "${icon}" in the icons folder. Icons you have: ${[...this.#icons.keys()].join(', ') || 'none'}.`;
    return this.#afterAnEvent(event, text, from, result);
  }

  #keyFor(look, source, event) { return wantsTheFace(look) ? source : `${source}\n${event}`; }

  takeAway(event, source) {
    for (const [key, held] of this.#held) if (held.source === source && held.event === event) this.#forget(key);
    this.#decideAgain();
  }

  #afterAnEvent(event, text, source, result) {
    this.#decideAgain();
    for (const listener of this.#listeners) listener(event, { text, source });
    const alsoInTheTopRow = Boolean(this.#events.get(event)?.topRow);
    const inTheTopRowInstead = this.#whatIsInTheTopRowInsteadOf(event, source);
    return { ...result, answer: sayWhatAnEventDid(event, { ...this.#whatTheScreenDidWith(event, source), alsoInTheTopRow, inTheTopRowInstead }) };
  }

  /** When an event's icon has no room in the top row, as it was drawn: the events whose icons are there. Otherwise none. */
  #whatIsInTheTopRowInsteadOf(event, source) {
    const inTheTopRow = this.#heldWithItsLook().filter(({ look }) => look.topRow);
    const room = howManyFitInTheTopRow(this.#topRow);
    const place = inTheTopRow.findIndex((held) => held.event === event && held.source === source);
    return place < room ? [] : [...new Set(inTheTopRow.slice(0, room).map((held) => held.event))];
  }

  /** What the screen did with an event just sent, from the same choice that decides what it shows. */
  #whatTheScreenDidWith(event, source) {
    const { most, takingTurns, chosen } = this.#whoHasTheFace();
    const showingNow = chosen ? chosen.look.label || chosen.event : IDLE;
    if (event === IDLE) return { where: 'took away', showingNow };
    const look = this.#events.get(event);
    if (!wantsTheFace(look)) return { where: 'top row' };
    const isThisOne = (held) => held.source === source && held.event === event;
    if (takingTurns && most.some(isThisOne)) return { where: 'taking turns' };
    if (isThisOne(chosen)) return { where: 'showing' };
    const [itsLevel, winningLevel] = [levelOf(look), levelOf(chosen.look)];
    if (itsLevel === winningLevel) return { where: 'behind a later one', showingNow };
    if (itsLevel === LEVEL.onlyWhenNothingElse) return { where: 'only when nothing else', showingNow };
    if (winningLevel === LEVEL.urgent) return { where: 'behind something urgent', showingNow };
    return { where: 'behind a timed one', showingNow, seconds: chosen.look.seconds };
  }

  #forget(key) {
    clearTimeout(this.#held.get(key)?.timer);
    this.#held.delete(key);
  }

  #heldWithItsLook() {
    return [...this.#held.values()].map((held) => ({ ...held, look: this.#events.get(held.event) })).sort((a, b) => a.order - b.order);
  }

  #whatTheTopRowHolds() {
    return this.#heldWithItsLook().filter(({ look }) => look.topRow).map(({ look, picture, text }) => ({
      icon: picture && !wantsTheFace(look) ? { name: look.topRow, rows: picture } : this.#icons.get(look.topRow),
      text: look.showText && !wantsTheFace(look) ? text : '',
    }));
  }

  #whoWantsTheFaceMost() {
    const wantTheFace = this.#heldWithItsLook().filter(({ look }) => wantsTheFace(look));
    const highest = Math.max(0, ...wantTheFace.map(({ look }) => levelOf(look)));
    return wantTheFace.filter(({ look }) => levelOf(look) === highest);
  }

  #whoHasTheFace() {
    const most = this.#whoWantsTheFaceMost();
    const takingTurns = most.length > 1 && levelOf(most[0].look) === LEVEL.urgent;
    return { most, takingTurns, chosen: takingTurns ? most[this.#turn % most.length] : most.at(-1) };
  }

  #whatTheFaceShows() {
    const { takingTurns, chosen } = this.#whoHasTheFace();
    if (!takingTurns) {
      clearTimeout(this.#turnTimer);
      this.#turnTimer = null;
    } else if (!this.#turnTimer) {
      this.#turnTimer = setTimeout(() => {
        this.#turnTimer = null;
        this.#turn += 1;
        this.#decideAgain();
      }, EACH_URGENT_SOURCE_SHOWS_MS);
    }
    if (!chosen) return NOTHING_SHOWING;
    const { look, text, icon, picture } = chosen;
    return {
      face: look.bigText ? BIG_TEXT : look.face,
      text: bottomLineOf(look, text),
      icon: look.showIcon ? icon : '',
      bigText: look.bigText ? text : '',
      picture,
    };
  }

  #decideAgain({ drawEvenIfNothingChanged = false } = {}) {
    const showing = this.#whatTheFaceShows();
    const topRow = this.#whatTheTopRowHolds();
    const faceChanged = JSON.stringify(showing) !== JSON.stringify(this.#showing);
    const topRowChanged = JSON.stringify(topRow) !== JSON.stringify(this.#topRow);
    this.#showing = showing;
    this.#topRow = topRow;
    if (faceChanged || drawEvenIfNothingChanged) this.#restartAnimation();
    else if (topRowChanged) this.#drawCurrentFrame();
  }

  #stopAnimation() {
    clearTimeout(this.#frameTimer);
    clearTimeout(this.#scrollTimer);
  }

  #restartAnimation() {
    this.#stopAnimation();
    this.#frame = 0;
    this.#scroll = 0;
    this.#drawCurrentFrame();
    this.#scheduleNextFrame();
    this.#scheduleNextScrollStep();
  }

  #framesOfTheFace() {
    const { face, picture } = this.#showing;
    return face === BIG_TEXT || picture ? [] : this.#faces.get(face).frames;
  }

  #drawCurrentFrame() {
    const { face, text, bigText, picture } = this.#showing;
    const icon = this.#icons.get(this.#showing.icon) ?? null;
    let pixels;
    if (picture) pixels = drawPictureInTheMiddle(picture);
    else if (face === BIG_TEXT) pixels = drawBigText(bigText);
    else pixels = this.#framesOfTheFace()[this.#frame].pixels;
    if (text || icon) pixels = drawBottomLine({ facePixels: pixels, text, icon, scrollPixels: this.#scroll });
    const bytes = packPixelsIntoBytes(drawTopRow(pixels, this.#topRow));
    for (const display of this.#displays) display.draw(bytes, this.whatIsShowing());
  }

  #scheduleNextFrame() {
    const frames = this.#framesOfTheFace();
    if (frames.length < 2) return;
    this.#frameTimer = setTimeout(() => {
      this.#frame = (this.#frame + 1) % frames.length;
      this.#drawCurrentFrame();
      this.#scheduleNextFrame();
    }, frames[this.#frame].ms);
  }

  #scheduleNextScrollStep() {
    if (!textNeedsToScroll(this.#showing.text, this.#icons.get(this.#showing.icon) ?? null)) return;
    this.#scrollTimer = setTimeout(() => {
      this.#scroll += SCROLL_STEP_PIXELS;
      this.#drawCurrentFrame();
      this.#scheduleNextScrollStep();
    }, SCROLL_STEP_MS);
  }
}
