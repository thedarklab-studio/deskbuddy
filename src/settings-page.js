import { BUTTON_DOES_NOTHING, BUTTON_PRESSES, DEFAULT_DOUBLE_PRESS_WITHIN_SECONDS, DEFAULT_HOLD_SECONDS } from './button.js';
import { EVENT_OPTION_WHEN_LEFT_OUT, EVENT_OPTIONS } from './check-events.js';
import { MAX_TEXT_LENGTH } from './draw-bottom-line.js';
import { isGroupOfSettings } from './load-settings.js';
import { inTheWordsOfTheScripts } from './script-words.js';
import { SCRIPT_FOR_THE_PAGE } from './settings-page-in-the-browser.js';

const MOST_CHARACTERS_IN_A_SCRIPT_SETTING = 500; // a link can be long
const mostCharactersFor = (path) => (path[0] === 'scripts' ? MOST_CHARACTERS_IN_A_SCRIPT_SETTING : MAX_TEXT_LENGTH);

const ownsSetting = (group, name) => isGroupOfSettings(group) && Object.hasOwn(group, name);

const KIND_OF_VALUE = { number: 'number', boolean: 'yes-no', string: 'text' };

export function nameInPlainWords(name) {
  const words = name.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[-_]+/g, ' ').trim().toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export function listSettingsForPage(settings, path = []) {
  return Object.entries(settings ?? {}).flatMap(([name, value]) => {
    if (isGroupOfSettings(value)) return listSettingsForPage(value, [...path, name]);
    const kind = KIND_OF_VALUE[typeof value];
    if (!kind) return [];
    return [{ path: [...path, name], label: nameInPlainWords(name), group: path.map(nameInPlainWords).join(': '), kind, value }];
  });
}

function checkNewValue(oldValue, newValue, mostCharacters) {
  if (typeof oldValue === 'number' && (typeof newValue !== 'number' || !Number.isFinite(newValue))) throw new Error('That is not a number.');
  if (typeof oldValue === 'boolean' && typeof newValue !== 'boolean') throw new Error('That setting must be yes or no.');
  if (typeof oldValue === 'string' && typeof newValue !== 'string') throw new Error('That setting must be text.');
  if (typeof newValue === 'string' && newValue.length > mostCharacters) throw new Error(`That text is too long. Keep it under ${mostCharacters} characters.`);
}

const isAnEventOptionLeftOut = (settings, path) => path.length === 3 && path[0] === 'events' && ownsSetting(settings.events, path[1])
  && Object.hasOwn(EVENT_OPTION_WHEN_LEFT_OUT, path[2]) && !ownsSetting(settings.events[path[1]], path[2]);

const isALabel = (path) => Array.isArray(path) && path.length === 3 && path[0] === 'events' && path[2] === 'label';

/** The settings with one value changed. An option an event leaves out can be given: the page shows a box for it too. A label is trimmed. */
export function changeOneSetting(settings, path, valueAsSent) {
  const newValue = isALabel(path) && typeof valueAsSent === 'string' ? valueAsSent.trim() : valueAsSent;
  if (Array.isArray(path) && isAnEventOptionLeftOut(settings, path)) {
    const [, event, option] = path;
    const withTheOption = { ...settings, events: { ...settings.events, [event]: { ...settings.events[event], [option]: EVENT_OPTION_WHEN_LEFT_OUT[option] } } };
    return leaveOutWhatIsAsUsual(changeOneValue(withTheOption, path, newValue), event);
  }
  const changed = changeOneValue(settings, path, newValue);
  return Array.isArray(path) && path.length === 3 && path[0] === 'events' ? leaveOutWhatIsAsUsual(changed, path[1]) : changed;
}

/** Keeps settings.json short: an option of an event that is set to what it would be anyway is not written. */
function leaveOutWhatIsAsUsual(settings, event) {
  const written = Object.entries(settings.events[event]).filter(([option, value]) => EVENT_OPTION_WHEN_LEFT_OUT[option] !== value);
  return { ...settings, events: { ...settings.events, [event]: Object.fromEntries(written) } };
}

function changeOneValue(settings, path, newValue, mostCharacters = mostCharactersFor(path ?? [])) {
  const noSuchSetting = new Error('There is no setting with that name.');
  if (!Array.isArray(path) || path.length === 0 || !path.every((name) => typeof name === 'string')) throw noSuchSetting;
  const [name, ...rest] = path;
  if (!ownsSetting(settings, name)) throw noSuchSetting;
  if (rest.length > 0) return { ...settings, [name]: changeOneValue(settings[name], rest, newValue, mostCharacters) };
  if (!KIND_OF_VALUE[typeof settings[name]]) throw noSuchSetting;
  checkNewValue(settings[name], newValue, mostCharacters);
  return { ...settings, [name]: newValue };
}

const SAFE_ON_A_PAGE = { '&': '&#38;', '<': '&lt;', '>': '&gt;', '"': '&#34;', "'": '&#39;' };
export const escapeForPage = (text) => String(text).replace(/[&<>"']/g, (character) => SAFE_ON_A_PAGE[character]);

/** What a script is called on the page: the title in its own file, or its name in settings.json. */
const titleOfAScript = (name, scriptWords = {}) => (ownsSetting(scriptWords, name) && scriptWords[name].title) || nameInPlainWords(name);

const scriptsThatUseTheButton = ({ whatEachScriptDoesWithTheButton: doesWithTheButton }) => (doesWithTheButton
  ? [BUTTON_DOES_NOTHING, ...Object.keys(doesWithTheButton).filter((name) => doesWithTheButton[name] === 'uses the button')]
  : null);

function listChoices(path, choices) {
  const [section, name, option] = path;
  if (path.length === 1 && section === 'facePack') return choices.facePacks ?? null;
  if (path.length === 2 && section === 'button' && BUTTON_PRESSES.includes(name)) return scriptsThatUseTheButton(choices);
  if (path.length === 3 && section === 'events' && option === 'face') return choices.faces ?? null;
  if (path.length === 3 && section === 'events' && option === 'topRow') return choices.icons ?? null;
  if (path.length === 3 && section === 'events' && option === 'icon') return choices.icons ? ['', ...choices.icons] : null;
  return null;
}

function drawOneBox(box, choices = {}) {
  const path = escapeForPage(JSON.stringify(box.path));
  const names = box.kind === 'text' ? listChoices(box.path, choices) : null;
  const titleOfAChoice = (name) => (box.path[0] === 'button' ? titleOfAScript(name, choices.scriptWords) : nameInPlainWords(name));
  const drawChoice = (name) => `<option value="${escapeForPage(name)}"${name === box.value ? ' selected' : ''}>${escapeForPage(titleOfAChoice(name) || 'None')}</option>`;
  const input = names ? `<select>${[...new Set([box.value, ...names])].map(drawChoice).join('')}</select>` : {
    number: `<input type="number" step="any" value="${escapeForPage(box.value)}">`,
    'yes-no': `<input type="checkbox"${box.value ? ' checked' : ''}>`,
    text: `<input type="text" maxlength="${mostCharactersFor(box.path)}" value="${escapeForPage(box.value)}">`,
  }[box.kind];
  const hint = box.hint ? `<small>${escapeForPage(box.hint)}</small>` : '';
  const warning = box.warning ? `<small class="warning">${escapeForPage(box.warning)}</small>` : '';
  return `<label class="setting" data-path="${path}" data-kind="${box.kind}"><span>${escapeForPage(box.label)}${hint}${warning}</span>${input}</label>`;
}

const SECTIONS_WITH_THEIR_OWN_PLACE = ['button', 'events', 'scripts', 'otherPrograms'];

const inSeconds = (seconds) => `${seconds} second${seconds === 1 ? '' : 's'}`;

/** Each line the button has, in plain words. A line it does not have gets no box: the problem list tells the person to delete it. */
function labelOfAButtonSetting(name, button) {
  return {
    shortPress: 'Short press',
    doublePress: `Double press (twice within ${inSeconds(button.doublePressWithinSeconds ?? DEFAULT_DOUBLE_PRESS_WITHIN_SECONDS)})`,
    hold: `Press and hold (${inSeconds(button.holdAfterSeconds ?? DEFAULT_HOLD_SECONDS)} or longer)`,
    doublePressWithinSeconds: 'Most seconds between the two presses of a double press',
    holdAfterSeconds: 'Seconds before a press is a hold',
  }[name] ?? '';
}

/** Why a press set to this script would do nothing, or '' when it works. The page shows the choice as it is, with this beside it. */
function whyThisPressDoesNothing(name, scripts, { whatEachScriptDoesWithTheButton: doesWithTheButton, scriptWords }) {
  if (!doesWithTheButton || typeof name !== 'string' || name === BUTTON_DOES_NOTHING) return '';
  const called = `"${titleOfAScript(name, scriptWords)}"`;
  if (!ownsSetting(scripts, name)) return `There is no script called "${name}", so this press does nothing. Pick another.`;
  if (scripts[name]?.on !== true) return `${called} is switched off, so this press does nothing. Switch it on under Scripts, or pick another.`;
  if (!doesWithTheButton[name]) return `${called} is on but not running, so this press does nothing. See the problems at the top.`;
  if (doesWithTheButton[name] === 'does not use the button') return `${called} does not listen for the button, so this press does nothing. Pick another.`;
  return '';
}

function boxesOfTheButton(boxes, settings, choices) {
  return boxes.filter((box) => box.path.length === 2 && labelOfAButtonSetting(box.path[1], settings.button)).map((box) => ({
    ...box,
    label: labelOfAButtonSetting(box.path[1], settings.button),
    warning: BUTTON_PRESSES.includes(box.path[1]) ? whyThisPressDoesNothing(box.value, settings.scripts, choices) : '',
  }));
}

/** The boxes of a script with the labels from its own file, and its switch last. */
function boxesOfAScript(boxes, { labels = {} } = {}) {
  const withItsWords = boxes.map((box) => (box.path.length === 3 && ownsSetting(labels, box.path[2]) ? { ...box, ...labels[box.path[2]] } : box));
  const isTheSwitch = (box) => box.path.length === 3 && box.path[2] === 'on';
  return [...withItsWords.filter((box) => !isTheSwitch(box)), ...withItsWords.filter(isTheSwitch)];
}

/** The folders with the files of a program: "some-tool" has the folder some-tool, or some-tool-app. */
const foldersOfTheProgram = (name, folders) => folders.filter((folder) => folder === name || folder.startsWith(`${name}-`));

/** The options of the bottom line. An event in the top row alone has no bottom line, so the page hides them for it. */
const ONLY_WITH_A_FACE = ['label', 'urgent', 'onlyWhenNothingElse', 'icon', 'showIcon'];
/** Big text always shows the text it is sent with, so the page hides the box that switches the text off. */
const NOT_WITH_BIG_TEXT = 'showText';
const WHERE_AN_EVENT_SHOWS = {
  face: ['A face', 'Takes the screen'],
  topRow: ['An icon in the top row', 'Sits in the top row, over whatever face is showing. It can go with a face'],
  bigText: ['Big text', 'The text it is sent with fills the whole screen, so it goes alone: no face, no icon in the top row'],
};

function eventInShort(written) {
  const places = Object.keys(WHERE_AN_EVENT_SHOWS).filter((place) => written[place]);
  const placeInShort = (place) => WHERE_AN_EVENT_SHOWS[place][0] + (place === 'bigText' ? '' : `: ${written[place]}`);
  return [...places.map(placeInShort), written.label && `"${written.label}"`, written.seconds > 0 && `${written.seconds} s`, written.urgent && 'urgent', written.onlyWhenNothingElse && 'only when nothing else']
    .filter(Boolean).join(' · ');
}

/** A switch for each place. The one for big text is its box: it saves through the place's own changes, which switch the other two off. */
function drawWhereAnEventShows(name, written) {
  const pathOf = (place) => (place === 'bigText' ? ` data-path="${escapeForPage(JSON.stringify(['events', name, place]))}" data-kind="yes-no"` : '');
  const drawPlace = ([place, [words, hint]]) => `<label class="setting"${pathOf(place)}><span>${words}<small>${hint}</small></span><input type="checkbox" data-place="${place}"${written[place] ? ' checked' : ''}></label>`;
  return `<div class="setting"><span>Shows as<small>Where on the screen this event goes: a face, an icon in the top row, or both</small></span></div>${Object.entries(WHERE_AN_EVENT_SHOWS).map(drawPlace).join('')}`;
}

export function drawSettingsPage(settings, { problems = [], lastLogs = {}, choices: listsToPickFrom = {}, otherPrograms = [], scriptWords = {} } = {}) {
  const choices = { ...listsToPickFrom, scriptWords };
  const boxes = listSettingsForPage(settings);
  const draw = (box) => drawOneBox(box, choices);
  const boxesIn = (...start) => boxes.filter((box) => start.every((name, place) => box.path[place] === name));
  const namesIn = (section) => Object.keys(isGroupOfSettings(settings?.[section]) ? settings[section] : {});
  const buttonBoxes = boxesOfTheButton(boxesIn('button'), settings, choices);
  const otherBoxes = boxes.filter((box) => !SECTIONS_WITH_THEIR_OWN_PLACE.includes(box.path[0]));
  const groups = [...new Set(otherBoxes.map((box) => box.group))];
  const drawGroup = (group) => `${group ? `<h3>${escapeForPage(group)}</h3>` : ''}${otherBoxes.filter((box) => box.group === group).map(draw).join('')}`;
  const boxesOfEvent = (name) => listSettingsForPage({ events: { [name]: { ...EVENT_OPTION_WHEN_LEFT_OUT, ...settings.events[name] } } })
    .map((box) => ({ ...box, hint: EVENT_OPTIONS[box.path[2]] }));
  const drawEvent = (name) => {
    const written = { ...EVENT_OPTION_WHEN_LEFT_OUT, ...settings.events[name] };
    const drawEventBox = (box) => {
      const option = box.path[2];
      if (option === 'bigText') return '';
      if (option in WHERE_AN_EVENT_SHOWS) return `<div data-where-part="${option}">${draw(box)}</div>`;
      if (option === NOT_WITH_BIG_TEXT) return `<div data-not-with-big-text>${draw(box)}</div>`;
      return ONLY_WITH_A_FACE.includes(option) ? `<div data-only-with-a-face>${draw(box)}</div>` : draw(box);
    };
    return `<details data-name="${escapeForPage(name)}"><summary>${escapeForPage(nameInPlainWords(name))}<small>${escapeForPage(eventInShort(written))}</small></summary>${drawWhereAnEventShows(name, written)}${boxesOfEvent(name).map(drawEventBox).join('')}</details>`;
  };
  const drawLastLog = (lastLog) => (lastLog ? `<p class="last-log">Said at ${lastLog.at.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}: ${escapeForPage(lastLog.text)}</p>` : '');
  const drawAbout = (about) => (about ? `<p class="about">${escapeForPage(about)}</p>` : '');
  const drawScript = (name) => `<div class="card"><h3>${escapeForPage(titleOfAScript(name, scriptWords))}</h3>${drawAbout(scriptWords[name]?.about)}${drawLastLog(lastLogs[name])}${boxesOfAScript(boxesIn('scripts', name), scriptWords[name]).map(draw).join('')}</div>`;
  const stepsToConnect = (folders) => folders.map((folder) => ` The steps to connect it are in other-programs/${escapeForPage(folder)}/README.md.`).join('');
  const drawOtherProgram = (name) => `<div class="card"><h3>${escapeForPage(nameInPlainWords(name))}</h3><p class="about">Switch it off and nothing it sends shows.${stepsToConnect(foldersOfTheProgram(name, otherPrograms))}</p>${boxesIn('otherPrograms', name).map(draw).join('')}</div>`;
  const foldersWithoutASwitch = otherPrograms.filter((folder) => !namesIn('otherPrograms').some((name) => foldersOfTheProgram(name, [folder]).length));
  const drawFolderWithoutASwitch = (folder) => `<div class="card"><h3>${escapeForPage(nameInPlainWords(folder))}</h3><p class="about">It has no switch in settings.json, so what it sends shows.${stepsToConnect([folder])}</p></div>`;
  const section = (title, about, content) => (content ? `<h2>${title}</h2>${about ? `<p class="about">${about}</p>` : ''}\n${content}` : '');
  return `<section id="settings"><h2>Settings</h2>
<p id="settings-note">Change a value and it is saved in settings.json and used straight away.</p>
${problems.length ? `<ul id="problems">${problems.map(({ about, text }) => `<li>${escapeForPage(inTheWordsOfTheScripts(`${about} ${text}`, scriptWords))}</li>`).join('')}</ul>` : ''}
${groups.map(drawGroup).join('\n')}
${section('Button', 'What each press does (if you connected a button to your buddy).', buttonBoxes.length ? `<div class="card">${buttonBoxes.map(draw).join('')}</div>` : '')}
${section('Events', 'How each event looks. Open one to change it.', namesIn('events').map(drawEvent).join(''))}
${section('Scripts', 'What tictac buddy does by itself.', namesIn('scripts').map(drawScript).join('\n'))}
${section('Other programs', 'Programs that tell tictac buddy what they are doing.', [...namesIn('otherPrograms').map(drawOtherProgram), ...foldersWithoutASwitch.map(drawFolderWithoutASwitch)].join('\n'))}
</section><p id="settings-saved" role="status"></p><script>${SCRIPT_FOR_THE_PAGE}</script>`;
}
