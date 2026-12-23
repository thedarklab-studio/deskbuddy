// Proof that the harness works: each test copies the project, makes the
// mistake a rule exists to catch, and checks that exactly that rule fails.
import test from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync, cpSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runRules } from '../check.js';
import { measureWhereAFaceFits } from '../rules/04-faces-load-and-fit-on-screen.js';
import { importFromProject } from '../read-the-project.js';

const PROJECT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const LEAVE_OUT = ['node_modules', '.git', 'store.json'];

function copyOfProject() {
  const root = mkdtempSync(join(tmpdir(), 'tictac-buddy-harness-'));
  cpSync(PROJECT, root, { recursive: true, filter: (path) => !LEAVE_OUT.includes(basename(path)) });
  return root;
}
const editJson = (root, path, change) => {
  const data = JSON.parse(readFileSync(join(root, path), 'utf8'));
  writeFileSync(join(root, path), JSON.stringify(change(data), null, 2));
};
const failing = async (root) => (await runRules(root)).filter((result) => result.problems.length);

/** Make a mistake in a copy and return the rules that fail, as { id: problems }. */
async function afterMistake(mistake) {
  const root = copyOfProject();
  try {
    mistake(root);
    return Object.fromEntries((await failing(root)).map(({ rule, problems }) => [rule.id, problems]));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test('a clean copy of the project passes every rule', async () => {
  assert.deepEqual(await afterMistake(() => {}), {});
});

test('naming a tool in the core is caught, with the file and line', async () => {
  const failed = await afterMistake((root) => appendFileSync(join(root, 'src/store.js'), '// remember the YouTube channel\n'));
  assert.deepEqual(Object.keys(failed), ['core-names-no-tool-or-service']);
  assert.match(failed['core-names-no-tool-or-service'][0].where, /src\/store\.js line \d+/);
});

test('a new icon makes its name forbidden in the core too', async () => {
  const failed = await afterMistake((root) => {
    cpSync(join(root, 'icons/youtube.json'), join(root, 'icons/spotify.json'));
    appendFileSync(join(root, 'src/store.js'), '// spotify\n');
  });
  assert.deepEqual(Object.keys(failed), ['core-names-no-tool-or-service']);
});

test('importing a package, a script or the harness into the core is caught', async () => {
  const saysFromInAMessage = await afterMistake((root) => appendFileSync(join(root, 'src/store.js'), `const message = 'Take it from "events" and import "nothing".';\n`));
  assert.deepEqual(saysFromInAMessage, {}, 'a sentence that says from "somewhere" is not an import');
  for (const line of ["import chalk from 'chalk';", "import '../scripts/new-video.js';", "import '../harness/check.js';", "export { x } from 'chalk';", "const chalk = await import('chalk');", "const chalk = require('chalk');"]) {
    const failed = await afterMistake((root) => appendFileSync(join(root, 'src/store.js'), `${line}\n`));
    assert.ok('core-imports-only-itself-and-node' in failed, line);
  }
  const withDependency = await afterMistake((root) => editJson(root, 'package.json', (data) => ({ ...data, dependencies: { chalk: '^5.0.0' } })));
  assert.deepEqual(Object.keys(withDependency), ['core-imports-only-itself-and-node']);
});

test('a core file that grows too long is caught', async () => {
  const failed = await afterMistake((root) => appendFileSync(join(root, 'src/store.js'), '// padding\n'.repeat(450)));
  assert.deepEqual(Object.keys(failed), ['core-files-stay-small']);
});

test('a face that is blank, off the screen, broken, or only in a pack is caught', async () => {
  const face = (shapes) => JSON.stringify({ description: 'test', frames: [{ shapes }] });
  const tooLow = await afterMistake((root) => writeFileSync(join(root, 'faces/robot/idle.json'), face([{ rect: [10, 50, 20, 14] }])));
  const { last } = await measureWhereAFaceFits(PROJECT); // the lowest row that fits, wherever the text line is
  assert.match(tooLow['faces-load-and-fit-on-screen'][0].problem, new RegExp(`lights row ${Math.max(50, last + 1)} to 63`));
  const blank = await afterMistake((root) => writeFileSync(join(root, 'faces/robot/idle.json'), face([{ rect: [500, 500, 5, 5] }])));
  assert.match(blank['faces-load-and-fit-on-screen'][0].problem, /blank/);
  const broken = await afterMistake((root) => writeFileSync(join(root, 'faces/robot/idle.json'), '{ "frames": [ }'));
  assert.match(broken['faces-load-and-fit-on-screen'][0].problem, /not valid JSON/);
  const onlyInPack = await afterMistake((root) => writeFileSync(join(root, 'faces/robot/dancing.json'), face([{ rect: [10, 10, 20, 20] }])));
  assert.match(onlyInPack['faces-load-and-fit-on-screen'][0].problem, /not in faces\/default/);
});

test('moving the text line makes the face rule measure the new layout', async () => {
  // Read where the text line is now, so this test still works after a person moves it.
  const line = readFileSync(join(PROJECT, 'src/draw-bottom-line.js'), 'utf8').match(/BOTTOM_LINE_TOP_ROW = (\d+)/);
  assert.ok(line, 'src/draw-bottom-line.js still sets BOTTOM_LINE_TOP_ROW');
  const { last } = await measureWhereAFaceFits(PROJECT);
  const tall = JSON.stringify({ description: 'test', frames: [{ shapes: [{ rect: [60, last - 20, 8, 21] }] }] }); // down to the lowest row that fits
  const before = await afterMistake((root) => writeFileSync(join(root, 'faces/default/tall.json'), tall));
  assert.deepEqual(before, {});
  const after = await afterMistake((root) => {
    writeFileSync(join(root, 'faces/default/tall.json'), tall);
    const file = join(root, 'src/draw-bottom-line.js');
    writeFileSync(file, readFileSync(file, 'utf8').replace(line[0], `BOTTOM_LINE_TOP_ROW = ${Number(line[1]) - 13}`));
  });
  const tallProblem = after['faces-load-and-fit-on-screen'].find((problem) => problem.where.startsWith('faces/default/tall.json'));
  assert.match(tallProblem.problem, new RegExp(`lights row \\d+ to ${last}, which is cut off when text shows`));
});

test('a face that runs into the icon corner is caught', async () => {
  // Find a small square in that corner that fits above the text line, wherever the text line and the icon are.
  const { rows, clearOfTheIcon } = await measureWhereAFaceFits(PROJECT);
  const { drawShapesAsPixels } = await importFromProject(PROJECT, 'src/load-faces.js');
  const square = (top) => [{ rect: [2, top, 6, 6] }];
  const fitsAboveTheText = (top) => [0, 1, 2, 3, 4, 5].every((below) => rows.includes(top + below));
  const top = rows.find((y) => fitsAboveTheText(y) && !clearOfTheIcon(drawShapesAsPixels(square(y))));
  assert.ok(top !== undefined, 'a square in the icon corner can fit above the text line');
  const corner = JSON.stringify({ description: 'test', frames: [{ shapes: square(top) }] });
  const failed = await afterMistake((root) => writeFileSync(join(root, 'faces/default/corner.json'), corner));
  assert.match(failed['faces-load-and-fit-on-screen'][0].problem, /corner where the icon goes/);
});

const replaceInFile = (root, path, from, to) => {
  const text = readFileSync(join(root, path), 'utf8');
  assert.ok(text.includes(from), `${path} has: ${from}`);
  writeFileSync(join(root, path), text.replace(from, to));
};
const MADE_UP_KEY = 'zz_4Hd8Lq2Wm7Rp1Tx5Vb9Nc3';

test('opening the server to the network is caught, however it is done', async () => {
  const everyAddress = await afterMistake((root) => replaceInFile(root, 'src/local-server.js', "const HOST = '127.0.0.1';", "const HOST = '0.0.0.0';"));
  assert.deepEqual(Object.keys(everyAddress), ['server-stays-on-this-computer']);
  const noHost = await afterMistake((root) => replaceInFile(root, 'src/local-server.js', 'server.listen(port, HOST,', 'server.listen(port,'));
  assert.deepEqual(Object.keys(noHost), ['server-stays-on-this-computer']);
  assert.match(noHost['server-stays-on-this-computer'][0].problem, /without HOST/);
});

test('a key outside secrets.json is caught; in secrets.json it is fine', async () => {
  const keyIn = (settings) => ({ ...settings, scripts: { ...settings.scripts, 'new-video': { ...settings.scripts['new-video'], apiKey: MADE_UP_KEY } } });
  const inSettings = await afterMistake((root) => editJson(root, 'settings.json', keyIn));
  assert.deepEqual(Object.keys(inSettings), ['keys-stay-in-secrets']);
  assert.equal(inSettings['keys-stay-in-secrets'][0].where, 'settings.json');
  const inSecrets = await afterMistake((root) => writeFileSync(join(root, 'secrets.json'), JSON.stringify(keyIn({ scripts: { 'new-video': {} } }))));
  assert.deepEqual(inSecrets, {});
  const alsoInAReadme = await afterMistake((root) => {
    writeFileSync(join(root, 'secrets.json'), JSON.stringify(keyIn({ scripts: { 'new-video': {} } })));
    appendFileSync(join(root, 'other-programs/claude-code/README.md'), `\nMy key is ${MADE_UP_KEY}\n`);
  });
  assert.deepEqual(alsoInAReadme['keys-stay-in-secrets'].map((problem) => problem.where), ['other-programs/claude-code/README.md']);
});

test('a broken icon is caught', async () => {
  const failed = await afterMistake((root) => writeFileSync(join(root, 'icons/youtube.json'), JSON.stringify({ description: 'x', rows: ['###'] })));
  assert.ok('icons-load' in failed);
});

const editEvents = (root, change) => editJson(root, 'settings.json', (settings) => ({ ...settings, events: change(settings.events) }));
const editScripts = (root, change) => editJson(root, 'settings.json', (settings) => ({ ...settings, scripts: change(settings.scripts) }));
const problemsOf = (failed) => (failed['settings-are-sound'] ?? []).map((problem) => `${problem.where}: ${problem.problem}`).join(' | ');

test('a misspelled event option, a missing face and a deleted standard event are caught', async () => {
  const typo = await afterMistake((root) => editEvents(root, (events) => ({ ...events, working: { face: 'working', labl: 'Working' } })));
  assert.match(problemsOf(typo), /unknown option "labl"/);
  const noFace = await afterMistake((root) => editEvents(root, (events) => ({ ...events, party: { face: 'confetti' } })));
  assert.match(problemsOf(noFace), /confetti/);
  const deleted = await afterMistake((root) => editEvents(root, ({ done, ...rest }) => rest));
  assert.match(problemsOf(deleted), /no event called "done"/);
});

test('an event in the top row needs a picture that exists, may also have a face, and cannot also be big text', async () => {
  const fine = await afterMistake((root) => editEvents(root, (events) => ({ ...events, rain: { topRow: 'youtube' }, storm: { face: 'idle', topRow: 'youtube' } })));
  assert.deepEqual(fine, {});
  const noPicture = await afterMistake((root) => editEvents(root, (events) => ({ ...events, rain: { topRow: 'cloud' } })));
  assert.match(problemsOf(noPicture), /cloud.*icons folder/);
  const withBigText = await afterMistake((root) => editEvents(root, (events) => ({ ...events, rain: { bigText: true, topRow: 'youtube' } })));
  assert.match(problemsOf(withBigText), /"topRow" and "bigText".*stands alone/);
});

test('a script that is not in settings.json, or in it with no file, is caught', async () => {
  const forgotten = await afterMistake((root) => writeFileSync(join(root, 'scripts/tea-timer.js'), 'export function start() {}\n'));
  assert.deepEqual(Object.keys(forgotten), ['settings-are-sound']);
  assert.match(problemsOf(forgotten), /scripts\/tea-timer\.js: is not in settings\.json, so it never runs/);
  const noFile = await afterMistake((root) => editScripts(root, (scripts) => ({ ...scripts, emial: { on: true } })));
  assert.match(problemsOf(noFile), /lists the script "emial"/);
  const noStart = await afterMistake((root) => {
    writeFileSync(join(root, 'scripts/tea-timer.js'), 'export const minutes = 3;\n');
    editScripts(root, (scripts) => ({ ...scripts, 'tea-timer': { on: true } }));
  });
  assert.match(problemsOf(noStart), /does not export start\(\)/);
});

test('a script that sends an event settings.json does not have is caught; in a folder of its own too', async () => {
  const addScript = (root, path) => {
    mkdirSync(join(root, dirname(path)), { recursive: true });
    writeFileSync(join(root, path), "export function start({ send }) {\n  const timer = setTimeout(() => send('tea-is-ready'), 60_000);\n  return () => clearTimeout(timer);\n}\n");
    editScripts(root, (scripts) => ({ ...scripts, 'tea-timer': { on: true } }));
  };
  for (const path of ['scripts/tea-timer.js', 'scripts/tea-timer/tea-timer.js']) {
    const failed = await afterMistake((root) => addScript(root, path));
    assert.match(problemsOf(failed), /sends "tea-is-ready", but settings\.json has no event called that/, path);
    const fine = await afterMistake((root) => {
      addScript(root, path);
      editEvents(root, (events) => ({ ...events, 'tea-is-ready': { face: 'done', label: 'Tea' } }));
    });
    assert.deepEqual(fine, {}, path);
  }
});

test('a wrong face pack in settings.json is caught', async () => {
  const wrongPack = await afterMistake((root) => editJson(root, 'settings.json', (settings) => ({ ...settings, facePack: 'pirate' })));
  assert.match(problemsOf(wrongPack), /pirate/);
});

test('deleting a test is caught and named', async () => {
  const failed = await afterMistake((root) => rmSync(join(root, 'test/check-events.test.js')));
  assert.deepEqual(Object.keys(failed), ['tests-were-not-removed']);
  assert.match(failed['tests-were-not-removed'][0].problem, /is gone/);
});

/** Add a script called "eager" with this code, switched on or off. */
function addScript(root, { code, on = true }) {
  writeFileSync(join(root, 'scripts/eager.js'), code);
  editScripts(root, (scripts) => ({ ...scripts, eager: { on } }));
}

test('a script that covers the idle face as soon as tictac buddy starts is caught, even when switched off', async () => {
  const failed = await afterMistake((root) => addScript(root, {
    on: false,
    code: "export function start({ send }) {\n  send('working', { text: 'busy' });\n  return () => {};\n}\n",
  }));
  assert.deepEqual(Object.keys(failed), ['starts-and-rests-on-idle']);
  assert.equal(failed['starts-and-rests-on-idle'][0].where, 'scripts/eager.js');
  assert.match(failed['starts-and-rests-on-idle'][0].problem, /the working face with "Working: busy"/);
});

test('a script that says hello for a few seconds when tictac buddy starts is fine', async () => {
  const failed = await afterMistake((root) => addScript(root, {
    code: "export function start({ send }) {\n  send('done', { text: 'hello' });\n  return () => {};\n}\n",
  }));
  assert.deepEqual(failed, {});
});

test('the program is checked at 10:00, so the check does not depend on the time of day', async () => {
  const failed = await afterMistake((root) => addScript(root, {
    code: "export function start({ send }) {\n  if (new Date().getHours() !== 10) send('working');\n  return () => {};\n}\n",
  }));
  assert.deepEqual(failed, {});
});

test('a script with an error when a request fails is caught, because the check runs it offline', async () => {
  const failed = await afterMistake((root) => addScript(root, {
    code: "export function start() {\n  const check = () => fetch('https://example.com').then((answer) => answer.text());\n  check();\n  const timer = setInterval(check, 15 * 60_000);\n  return () => clearInterval(timer);\n}\n",
  }));
  assert.deepEqual(Object.keys(failed), ['starts-and-rests-on-idle']);
  assert.match(failed['starts-and-rests-on-idle'][0].problem, /The script "eager" had an error: fetch failed/);
  assert.equal(failed['starts-and-rests-on-idle'][0].where, 'scripts/eager.js');
});

test('a tictac buddy that cannot start is caught, with its own error', async () => {
  const failed = await afterMistake((root) => replaceInFile(root, 'src/run-tictac-buddy.js', 'buddy.start();', 'buddy.begin();'));
  assert.deepEqual(Object.keys(failed), ['starts-and-rests-on-idle']);
  assert.match(failed['starts-and-rests-on-idle'][0].problem, /stopped by itself: tictac buddy: buddy\.begin is not a function/);
});

test('a script that breaks when the button is pressed, or a minute in, is caught', async () => {
  const onPress = await afterMistake((root) => {
    addScript(root, { code: "export function start({ whenButtonIsPressed }) {\n  whenButtonIsPressed(() => { throw new Error('no battery'); });\n  return () => {};\n}\n" });
    editJson(root, 'settings.json', (settings) => ({ ...settings, button: { ...settings.button, hold: 'eager' } }));
  });
  assert.deepEqual(Object.keys(onPress), ['starts-and-rests-on-idle']);
  assert.match(onPress['starts-and-rests-on-idle'][0].problem, /no battery/);
  const aMinuteIn = await afterMistake((root) => addScript(root, {
    code: "export function start() {\n  const timer = setInterval(() => { throw new Error('lost count'); }, 60_000);\n  return () => clearInterval(timer);\n}\n",
  }));
  assert.match(aMinuteIn['starts-and-rests-on-idle'][0].problem, /The script "eager" had an error: lost count/);
});

test('a button press set to a script that does not use the button is caught', async () => {
  const failed = await afterMistake((root) => editJson(root, 'settings.json', (settings) => ({ ...settings, button: { ...settings.button, hold: 'new-video' } })));
  assert.deepEqual(Object.keys(failed), ['starts-and-rests-on-idle']);
  assert.match(failed['starts-and-rests-on-idle'][0].problem, /The button is set to start "new-video" on a hold/);
});

test('a settings.json from before, with a long hold, is told to delete those lines', async () => {
  const failed = await afterMistake((root) => editJson(root, 'settings.json', (settings) => ({ ...settings, button: { ...settings.button, longHold: 'nothing', longHoldAfterSeconds: 3 } })));
  assert.deepEqual(Object.keys(failed), ['starts-and-rests-on-idle']);
  assert.match(failed['starts-and-rests-on-idle'][0].problem, /"longHold" and "longHoldAfterSeconds", which do nothing\. Delete those 2 lines/);
});

test('the rule that runs tictac buddy waits while another rule fails', async () => {
  const results = await (async () => {
    const root = copyOfProject();
    try {
      appendFileSync(join(root, 'src/store.js'), '// remember the YouTube channel\n');
      return await runRules(root);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  })();
  const startsAndRests = results.find((result) => result.rule.id === 'starts-and-rests-on-idle');
  assert.equal(startsAndRests.skipped, true);
});
