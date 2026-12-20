import test from 'node:test';
import assert from 'node:assert/strict';
import { startLocalServer } from '../src/local-server.js';

test('POST /event passes the name on and reports the result', async () => {
  const seen = [];
  const buddy = { isResting: () => true, handleEvent: (n, { text: t, icon: i }) => { seen.push(t ? `${n}+${t}+${i}` : n); return n === 'working' ? { ok: true, face: 'working' } : { ok: false, message: 'no rule' }; }, whatIsShowing: () => ({ face: 'idle' }) };
  const server = await startLocalServer({ buddy, port: 0, preview: null });
  const base = `http://127.0.0.1:${server.port}`;
  const ok = await fetch(`${base}/event`, { method: 'POST', body: JSON.stringify({ event: 'working' }) });
  assert.equal(ok.status, 200);
  assert.deepEqual(await ok.json(), { ok: true, face: 'working' });
  const bad = await fetch(`${base}/event`, { method: 'POST', body: JSON.stringify({ event: 'x' }) });
  assert.equal(bad.status, 404);
  const junk = await fetch(`${base}/event`, { method: 'POST', body: 'not json' });
  assert.equal(junk.status, 400);
  const state = await fetch(`${base}/state`);
  assert.deepEqual(await state.json(), { face: 'idle', resting: true, problems: [] });
  await fetch(`${base}/event`, { method: 'POST', body: JSON.stringify({ event: 'working', text: 'npm test', icon: 'claude' }) });
  assert.deepEqual(seen, ['working', 'x', 'working+npm test+claude']);
  await server.close();
});

