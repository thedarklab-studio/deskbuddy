import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createScriptRunner, findScriptFile, listScriptNames } from '../src/run-scripts.js';
import { createStore } from '../src/store.js';
import { createProblemList } from '../src/problems.js';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function until(isTrue, what) {
  for (let waited = 0; waited < 5000; waited += 20) {
    if (isTrue()) return;
    await sleep(20);
  }
  assert.fail(`waited 5 seconds for: ${what}`);
}

function folderWith(scripts) {
  const folder = mkdtempSync(join(tmpdir(), 'tictac-buddy-scripts-'));
  for (const [name, code] of Object.entries(scripts)) writeFileSync(join(folder, `${name}.js`), code);
  return folder;
}

function runnerFor(scripts, { sendResult = () => ({ ok: true }) } = {}) {
  const folder = folderWith(scripts);
  const sent = [];
  const logged = [];
  const problems = createProblemList();
  const store = createStore(join(folder, 'store.json'));
  const send = (event, details) => { sent.push([details.source, event, details.text ?? '']); return sendResult(event); };
  const runner = createScriptRunner({ folder, send, store, print: (text) => logged.push(text), problems });
  const problemAbout = (name) => problems.list().find(({ about }) => about.includes(`"${name}"`))?.text ?? '';
  return { folder, sent, logged, problems, problemAbout, store, runner };
}

test('starts the scripts that are on, skips the rest, and says what is wrong with the others', async () => {
  const { runner, sent, problemAbout } = runnerFor({
    hello: "export function start({ send, settings }) { send('working', { text: settings.word }); }",
    off: "export function start({ send }) { send('done'); }",
    'not-listed': 'export function start() {}',
    'no-start': 'export const nothing = 1;',
  });
  runner.useSettings({ hello: { on: true, word: 'hi' }, off: { on: false }, missing: { on: true }, 'no-start': { on: true } });
  await until(() => sent.some(([from]) => from === 'hello') && problemAbout('no-start'), 'hello to send and no-start to fail');
  assert.deepEqual(sent.filter(([, event]) => event !== 'idle'), [['hello', 'working', 'hi']]);
  assert.match(problemAbout('missing'), /no scripts\/missing\.js/);
  assert.match(problemAbout('not-listed'), /not in settings\.json/);
  assert.match(problemAbout('no-start'), /could not start.*export start/);
  assert.deepEqual(runner.namesRunning(), ['hello']);
  await runner.stopAll();
});

test('a script can be one file or a folder with its own files', () => {
  const folder = folderWith({ single: 'export function start() {}' });
  mkdirSync(join(folder, 'weather'));
  writeFileSync(join(folder, 'weather', 'weather.js'), 'export function start() {}');
  assert.deepEqual(listScriptNames(folder), ['single', 'weather']);
  assert.equal(findScriptFile(folder, 'weather'), join(folder, 'weather', 'weather.js'));
  assert.equal(findScriptFile(folder, 'nope'), null);
});

test('stopping a script stops every timer it started and takes away what it showed, with no stop function', async () => {
  const { runner, sent } = runnerFor({ ticker: "export function start({ send }) { setInterval(() => send('working'), 20); }" });
  runner.useSettings({ ticker: { on: true } });
  await until(() => sent.length >= 2, 'the ticker to tick');
  runner.useSettings({ ticker: { on: false } });
  const sentWhenStopped = sent.length;
  assert.deepEqual(sent.at(-1), ['ticker', 'idle', '']);
  await sleep(150);
  assert.equal(sent.length, sentWhenStopped);
  assert.deepEqual(runner.namesRunning(), []);
});

test('a start() that never finishes does not hold up the scripts after it', async () => {
  const { runner, sent } = runnerFor({
    forever: 'export async function start() { await new Promise(() => {}); }',
    second: "export function start({ send }) { send('working'); }",
  });
  runner.useSettings({ forever: { on: true }, second: { on: true } });
  await until(() => sent.some(([from]) => from === 'second'), 'the second script to send');
  await runner.stopAll();
});

test('an error anywhere in a script is a problem with that script, and the script keeps running', async () => {
  const { runner, sent, problemAbout } = runnerFor({
    shaky: `export function start({ send, whenButtonIsPressed }) {
      setTimeout(() => { throw new Error('boom in a timer'); }, 10);
      whenButtonIsPressed(() => send('working'));
    }`,
    rejects: "export function start() { Promise.reject(new Error('nobody caught this')); }",
    throws: "export function start() { throw new Error('boom in start'); }",
  });
  runner.useSettings({ shaky: { on: true }, rejects: { on: true }, throws: { on: true } });
  await until(() => problemAbout('shaky') && problemAbout('rejects') && problemAbout('throws'), 'three problems');
  assert.match(problemAbout('shaky'), /had an error: boom in a timer/);
  assert.match(problemAbout('rejects'), /had an error: nobody caught this/);
  assert.match(problemAbout('throws'), /had an error: boom in start/);
  assert.equal(runner.pressButtonFor('shaky', 'shortPress'), 'pressed');
  await until(() => sent.some(([from, event]) => from === 'shaky' && event === 'working'), 'shaky to still answer the button');
  await runner.stopAll();
});

test('a script stuck in a loop that never ends is stopped, and the others carry on', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  const { runner, sent, problemAbout } = runnerFor({
    stuck: 'export function start() { setTimeout(() => { for (;;) {} }, 10); }',
    fine: "export function start({ whenButtonIsPressed, send }) { whenButtonIsPressed(() => send('working')); }",
  });
  runner.useSettings({ stuck: { on: true }, fine: { on: true } });
  await until(() => runner.pressButtonFor('fine', 'shortPress') === 'pressed', 'fine to use the button');
  await sleep(100);
  for (let asked = 0; asked < 5; asked++) {
    t.mock.timers.tick(10_000);
    await sleep(50);
  }
  assert.match(problemAbout('stuck'), /stopped answering.*loop that never ends/);
  assert.deepEqual(runner.namesRunning(), ['fine']);
  assert.ok(sent.some(([from, event]) => from === 'fine' && event === 'working'));
  await runner.stopAll();
});

test('sending an event that settings.json does not have becomes a problem', async () => {
  const { runner, problemAbout } = runnerFor({ typo: "export function start({ send }) { send('wroking'); }" }, { sendResult: () => ({ ok: false, message: 'There is no event called "wroking".' }) });
  runner.useSettings({ typo: { on: true } });
  await until(() => problemAbout('typo'), 'the problem');
  assert.match(problemAbout('typo'), /no event called "wroking"/);
  await runner.stopAll();
});

test('a script that sends without end is stopped, and a script that sends a lot at once is not', async () => {
  const { runner, sent, problemAbout } = runnerFor({
    flood: "export function start({ send }) { setInterval(() => { for (let i = 0; i < 100; i++) send('working'); }, 1); }",
    burst: "export function start({ send }) { for (let i = 0; i < 50; i++) send('done'); }",
  });
  runner.useSettings({ flood: { on: true }, burst: { on: true } });
  await until(() => problemAbout('flood'), 'the flood to be stopped');
  assert.match(problemAbout('flood'), /more than 200 times in one second/);
  assert.equal(sent.filter(([from, event]) => from === 'burst' && event === 'done').length, 50);
  assert.equal(problemAbout('burst'), '');
  assert.deepEqual(runner.namesRunning(), ['burst']);
  await runner.stopAll();
});

test('the button reaches the script it is set to with which press it was, and only a script that uses it', async () => {
  const { runner, sent } = runnerFor({
    timer: "export function start({ send, whenButtonIsPressed }) { whenButtonIsPressed((press) => send('working', { text: press })); }",
    plain: 'export function start() {}',
  });
  runner.useSettings({ timer: { on: true }, plain: { on: true } });
  await until(() => runner.pressButtonFor('timer', 'hold') === 'pressed', 'timer to use the button');
  await until(() => sent.some(([, , text]) => text === 'hold'), 'the press to arrive');
  await until(() => runner.pressButtonFor('plain', 'shortPress') === 'does not use the button', 'plain to have started');
  assert.equal(runner.pressButtonFor('nobody', 'shortPress'), 'not running');
  await runner.stopAll();
});

test('a press that comes while the script is still starting is not lost', async () => {
  const { runner, sent } = runnerFor({
    timer: "export function start({ send, whenButtonIsPressed }) { whenButtonIsPressed((press) => send('working', { text: press })); }",
  });
  runner.useSettings({ timer: { on: true } });
  assert.equal(runner.pressButtonFor('timer', 'hold'), 'pressed');
  await until(() => sent.some(([, , text]) => text === 'hold'), 'the early press to arrive');
  assert.equal(sent.filter(([, , text]) => text === 'hold').length, 1);
  await runner.stopAll();
});

test('a script hears what happens, but not its own events', async () => {
  const { runner, sent } = runnerFor({
    echo: "export function start({ send, whenSomethingHappens }) { whenSomethingHappens((event, { text, source }) => send('done', { text: event + ' ' + text + ' from ' + source })); }",
  });
  runner.useSettings({ echo: { on: true } });
  await sleep(200);
  runner.tellWhatHappened('working', { text: 'Bash', source: 'agent' });
  runner.tellWhatHappened('done', { text: '', source: 'echo' });
  await until(() => sent.length >= 1, 'the echo');
  await sleep(100);
  assert.deepEqual(sent, [['echo', 'done', 'working Bash from agent']]);
  await runner.stopAll();
});

test('each script has its own part of the store, and finds it again the next time it starts', async () => {
  const { runner, store, logged } = runnerFor({
    keeper: "export function start({ store, log }) { log('seen ' + store.get('seen')); store.set('seen', (store.get('seen') ?? 0) + 1); }",
  });
  runner.useSettings({ keeper: { on: true } });
  await until(() => store.get('keeper.seen') === 1, 'the first save');
  runner.useSettings({ keeper: { on: true, changed: true } });
  await until(() => store.get('keeper.seen') === 2, 'the second save');
  assert.deepEqual(logged, ['keeper: seen undefined', 'keeper: seen 1']);
  await runner.stopAll();
});

test('only a script whose own settings changed starts again', async () => {
  const { runner, logged } = runnerFor({
    one: "export function start({ log, settings }) { log('started with ' + settings.minutes); }",
    two: "export function start({ log }) { log('started'); }",
  });
  runner.useSettings({ one: { on: true, minutes: 5 }, two: { on: true } });
  await until(() => logged.length === 2, 'both to start');
  runner.useSettings({ one: { on: true, minutes: 9 }, two: { on: true } });
  await until(() => logged.length === 3, 'one to start again');
  await sleep(150);
  assert.deepEqual(logged.filter((line) => line.startsWith('two')), ['two: started']);
  assert.equal(logged.at(-1), 'one: started with 9');
  await runner.stopAll();
});

test('the problem list keeps the newest problem about each thing, until it is solved', () => {
  const printed = [];
  const problems = createProblemList((text) => printed.push(text));
  problems.add('The script "a"', 'could not start');
  problems.add('The script "a"', 'could not start');
  problems.add('The script "a"', 'had an error');
  assert.deepEqual(problems.list(), [{ about: 'The script "a"', text: 'had an error' }]);
  assert.equal(printed.length, 2);
  problems.solved('The script "a"');
  assert.deepEqual(problems.list(), []);
});

test('the store remembers values between runs', () => {
  const file = join(mkdtempSync(join(tmpdir(), 'tictac-buddy-store-')), 'store.json');
  const store = createStore(file);
  store.set('a', 1);
  store.set('b', 'two');
  assert.equal(createStore(file).get('a'), 1);
  assert.equal(createStore(file).get('b'), 'two');
});

test('a store file that cannot be read is set aside and reported, never silently emptied', () => {
  const file = join(mkdtempSync(join(tmpdir(), 'tictac-buddy-store-')), 'store.json');
  writeFileSync(file, '{"streak": 41');
  const told = [];
  const store = createStore(file, (text) => told.push(text));
  assert.equal(store.get('streak'), undefined);
  assert.match(told[0], /could not be read/);
  assert.equal(readFileSync(`${file}.broken`, 'utf8'), '{"streak": 41');
  assert.ok(!existsSync(file));
});

test('a script is told how long the button was held', async () => {
  const { runner, sent } = runnerFor({
    timer: "export function start({ send, whenButtonIsPressed }) { whenButtonIsPressed((press, heldSeconds) => send('working', { text: press + ' ' + heldSeconds })); }",
  });
  runner.useSettings({ timer: { on: true } });
  assert.equal(runner.pressButtonFor('timer', 'hold', 5.5), 'pressed');
  await until(() => sent.some(([, , text]) => text === 'hold 5.5'), 'the press to arrive with its seconds');
  await runner.stopAll();
});
