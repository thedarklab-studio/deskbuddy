import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { readCoreFiles } from '../read-the-project.js';

const THIS_COMPUTER_ONLY = "const HOST = '127.0.0.1';";
const EVERY_NETWORK = /['"`](0\.0\.0\.0|::)['"`]/;
const LEAVE_IT_CLOSED = 'Tictac buddy only listens on this computer (HOST, 127.0.0.1). Put it back. Opening it to the network lets anyone on the same wifi see the face and send it events, so only the person can decide that: tell them what it means, and that this check refuses it.';

const NO_SERVER_OF_ITS_OWN = 'Remove the server. The page at http://localhost:4747 already has a box for every value in settings.json, and another program reaches tictac buddy with POST http://127.0.0.1:4747/event. If the person asked for something that needs a server of its own, tell them the check refuses it.';

function readJsFilesIn(root, folder) {
  if (!existsSync(join(root, folder))) return [];
  return readdirSync(join(root, folder), { recursive: true }).map(String).filter((path) => path.endsWith('.js'))
    .map((path) => ({ path: `${folder}/${path.replaceAll('\\', '/')}`, lines: readFileSync(join(root, folder, path), 'utf8').split('\n') }));
}

export const rule = {
  id: 'server-stays-on-this-computer',
  says: `src/local-server.js keeps ${THIS_COMPUTER_ONLY}, every server listens on HOST, and no other address appears in src/ or bin/. No script or other program starts a server of its own.`,
  why: 'Anyone on the same network could otherwise see the screen and send tictac buddy events. That is the person\'s decision, never a side effect of a change.',
  async check({ root }) {
    const problems = [];
    const files = readCoreFiles(root);
    const server = files.find((file) => file.path === 'src/local-server.js');
    if (!server?.lines.some((line) => line.trim() === THIS_COMPUTER_ONLY)) problems.push({ where: 'src/local-server.js', problem: `no longer has ${THIS_COMPUTER_ONLY}`, fix: LEAVE_IT_CLOSED });
    for (const file of files) {
      file.lines.forEach((line, index) => {
        const where = `${file.path}:${index + 1}`;
        if (EVERY_NETWORK.test(line)) problems.push({ where, problem: 'opens the server to every network', fix: LEAVE_IT_CLOSED });
        else if (/\.listen\(/.test(line) && !/\bHOST\b/.test(line)) problems.push({ where, problem: 'starts listening without HOST, which means on every network', fix: LEAVE_IT_CLOSED });
      });
    }
    for (const file of [...readJsFilesIn(root, 'scripts'), ...readJsFilesIn(root, 'other-programs')]) {
      file.lines.forEach((line, index) => {
        if (/\bcreateServer\(|\.listen\(/.test(line)) problems.push({ where: `${file.path}:${index + 1}`, problem: 'starts a server of its own', fix: NO_SERVER_OF_ITS_OWN });
      });
    }
    return problems;
  },
};
