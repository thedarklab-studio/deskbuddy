import test from 'node:test';
import assert from 'node:assert/strict';
import { createBrowserPreview, PREVIEW_PAGE_SENDER } from '../src/browser-preview.js';
import { Buddy } from '../src/decide-what-is-on-screen.js';
import { checkAndPrepareFace } from '../src/load-faces.js';
import { checkEvents } from '../src/check-events.js';

function previewPage() {
  const preview = createBrowserPreview({ getEvents: () => ['working'], getIcons: () => ['youtube', 'claude'] });
  let html = '';
  preview.answerRequest({ url: '/' }, { writeHead: () => {}, end: (text) => { html = text; } });
  return html;
}

test('everything the preview page sends comes from one sender of its own, whatever icon is picked', () => {
  const sendsAnEvent = previewPage().match(/fetch\('\/event', \{ method: 'POST', body: JSON\.stringify\(\{([^}]*)\}\) \}\)/)[1];
  assert.match(sendsAnEvent, new RegExp(`source: ${JSON.stringify(JSON.stringify(PREVIEW_PAGE_SENDER)).slice(1, -1)}`));
  assert.match(sendsAnEvent, /icon: document\.getElementById\('icon'\)\.value/);
});

test('so idle from the page takes away what the page showed, with any icon', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const face = (name) => checkAndPrepareFace(name, { frames: [{ ms: 50, shapes: [{ rect: [0, 0, 1, 1] }] }] });
  const faces = new Map(['idle', 'working'].map((name) => [name, face(name)]));
  const icons = new Map(['youtube', 'claude'].map((name) => [name, { name, rows: Array(11).fill('...........') }]));
  const buddy = new Buddy({ faces, icons, events: checkEvents({ working: { face: 'working' } }, ['idle', 'working'], [...icons.keys()]), displays: [] });
  buddy.start();
  t.after(() => buddy.stop());
  buddy.handleEvent('working', { icon: 'youtube', source: PREVIEW_PAGE_SENDER });
  buddy.handleEvent('idle', { icon: 'claude', source: PREVIEW_PAGE_SENDER });
  assert.equal(buddy.whatIsShowing().face, 'idle');
});
