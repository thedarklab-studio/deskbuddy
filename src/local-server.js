import { createServer } from 'node:http';

export const DEFAULT_PORT = 4747;
const HOST = '127.0.0.1';
const NAMES_OF_THIS_COMPUTER = ['localhost', HOST];
const MOST_BYTES_IN_A_REQUEST = 10_000;

const asText = (value) => (typeof value === 'string' ? value : '');

function reply(response, status, body) {
  response.writeHead(status, { 'content-type': 'application/json' });
  response.end(JSON.stringify(body));
}

/**
 * True for a request a web page somewhere else got the person's browser to send.
 * A browser always says which page is asking (Origin) and which address it
 * was told to reach (Host), so only this computer's own page gets through.
 * Programs on this computer send no Origin and are let through.
 */
function comesFromAnotherWebsite(request) {
  try {
    const askedFor = new URL(`http://${request.headers.host}`);
    if (!NAMES_OF_THIS_COMPUTER.includes(askedFor.hostname)) return true;
    return Boolean(request.headers.origin) && new URL(request.headers.origin).host !== askedFor.host;
  } catch {
    return true;
  }
}

const TOO_LONG = Symbol('too long');
const bigTextIfAny = (buddy) => (buddy.whatTheBigTextSays?.() ? { bigText: buddy.whatTheBigTextSays() } : {});

function readJsonBody(request) {
  return new Promise((resolve) => {
    let text = '';
    request.on('data', (chunk) => {
      if (text.length <= MOST_BYTES_IN_A_REQUEST) text += chunk;
    });
    request.on('close', () => resolve({}));
    request.on('end', () => {
      if (text.length > MOST_BYTES_IN_A_REQUEST) return resolve(TOO_LONG);
      try {
        const body = JSON.parse(text);
        resolve(body !== null && typeof body === 'object' ? body : {});
      } catch {
        resolve({});
      }
    });
  });
}

/**
 * How other programs reach the buddy. It only listens on this computer.
 *   POST /event     {"event": "working", "text": "...", "icon": "...", "source": "..."}
 *   POST /button    {"heldSeconds": 0}, with "twice": true for a double press
 *   POST /settings  {"path": ["scripts", "focus-timer", "focusMinutes"], "value": 25}, or {"changes": [{path, value}, ...]} to change several together
 *   GET  /state     what is showing (with "bigText" while big text fills the screen), whether it is resting, what is wrong, and with getDeviceStatus whether the tictac buddy on the desk is connected, and which version runs
 *   GET  /          the preview page
 */
export function startLocalServer({ buddy, port = DEFAULT_PORT, preview = null, changeSetting = null, pressButton = null, getProblems = () => [], getDeviceStatus = null, version = '' }) {
  const answer = async (request, response) => {
    if (comesFromAnotherWebsite(request)) return reply(response, 403, { ok: false, message: 'Tictac buddy only takes requests from this computer.' });
    if (request.method === 'GET' && request.url === '/state') {
      return reply(response, 200, { ...buddy.whatIsShowing(), ...bigTextIfAny(buddy), resting: buddy.isResting(), problems: getProblems(), ...(getDeviceStatus ? { device: getDeviceStatus() } : {}), ...(version ? { version } : {}) });
    }
    if (request.method === 'GET' && preview?.answerRequest(request, response)) return undefined;
    if (request.method !== 'POST') return reply(response, 404, { ok: false, message: 'Nothing here. Try POST /event or GET /state.' });
    const body = await readJsonBody(request);
    if (body === TOO_LONG) return reply(response, 413, { ok: false, message: `That message is too long. Keep it under ${MOST_BYTES_IN_A_REQUEST} bytes.` });
    if (request.url === '/event') {
      if (!asText(body.event)) return reply(response, 400, { ok: false, message: 'Send JSON like {"event": "working"}.' });
      const result = buddy.handleEvent(body.event, { text: asText(body.text), icon: asText(body.icon), source: asText(body.source), picture: body.picture ?? null });
      return reply(response, result.ok ? 200 : 404, result);
    }
    if (request.url === '/button' && pressButton) return reply(response, 200, { ok: true, ...pressButton(Number(body.heldSeconds) || 0, { twice: body.twice === true }) });
    if (request.url === '/settings' && changeSetting) {
      try {
        await changeSetting(Array.isArray(body.changes) ? body.changes : [{ path: body.path, value: body.value }]);
        return reply(response, 200, { ok: true });
      } catch (error) {
        return reply(response, 400, { ok: false, message: error.message });
      }
    }
    return reply(response, 404, { ok: false, message: 'Nothing here. Try POST /event or GET /state.' });
  };
  const server = createServer((request, response) => {
    answer(request, response).catch((error) => {
      console.error('tictac buddy: request failed:', error);
      if (!response.headersSent) reply(response, 500, { ok: false, message: 'Something went wrong inside tictac buddy. See its window for details.' });
      else response.end();
    });
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, HOST, () => resolve({
      port: server.address().port,
      close: () => new Promise((done) => { server.closeAllConnections?.(); server.close(done); }),
    }));
  });
}
