import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Buddy } from '../src/decide-what-is-on-screen.js';
import { checkAndPrepareFace } from '../src/load-faces.js';
import { checkEvents } from '../src/check-events.js';
import { createProblemList } from '../src/problems.js';
import { createScriptRunner } from '../src/run-scripts.js';
import { createStore } from '../src/store.js';

const FACES = ['idle', 'working'];
const face = (name) => checkAndPrepareFace(name, { frames: [{ ms: 50, shapes: [{ rect: [0, 0, 1, 1] }] }] });

async function waitForTheFace(buddy, name) {
  for (let waited = 0; waited < 5000 && buddy.whatIsShowing().face !== name; waited += 20) await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal(buddy.whatIsShowing().face, name);
}

test('a script that is stopped leaves the screen, also when a program with the same name is switched off', async (t) => {
  const folder = mkdtempSync(join(tmpdir(), 'tictac-buddy-scripts-'));
  writeFileSync(join(folder, 'claude.js'), "export function start({ send }) { send('working'); }");
  const buddy = new Buddy({ faces: new Map(FACES.map((name) => [name, face(name)])), events: checkEvents({ working: { face: 'working' } }, FACES, []), switchedOffPrograms: new Set(['claude']), displays: [] });
  const runner = createScriptRunner({ folder, send: (event, details) => buddy.handleEvent(event, details), store: createStore(join(folder, 'store.json')), print: () => {}, problems: createProblemList() });
  t.after(async () => { await runner.stopAll(); buddy.stop(); });
  buddy.start();
  runner.useSettings({ claude: { on: true } });
  await waitForTheFace(buddy, 'working');
  runner.useSettings({ claude: { on: false } });
  assert.equal(buddy.whatIsShowing().face, 'idle');
});
