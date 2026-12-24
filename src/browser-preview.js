import { SCREEN_WIDTH, SCREEN_HEIGHT } from './load-faces.js';
import { MAX_TEXT_LENGTH } from './draw-bottom-line.js';
import { drawPlaceForTheNewVersionNotice } from './new-version-on-the-page.js';
import { escapeForPage } from './settings-page.js';

/** Everything the page sends comes from this one sender, whatever icon is picked, so its idle takes away all it showed. */
export const PREVIEW_PAGE_SENDER = 'the preview page';

const page = (events, icons, settingsPage, whatToTellYourAgent) => `<!doctype html>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>tictac buddy</title>
<style>
  * { box-sizing: border-box; }
  body { background: #131316; color: #e8e8ea; font: 15px/1.45 system-ui, sans-serif; margin: 0; padding: 32px 24px 80px; }
  main { display: grid; grid-template-columns: minmax(0, 470px) minmax(0, 560px); gap: 40px; justify-content: center; align-items: start; }
  #preview { position: sticky; top: 32px; text-align: center; }
  #new-version { max-width: 1070px; margin: 0 auto 28px; padding: 12px 16px; background: #1b1b1f; border: 1px solid #2e9e4f; border-radius: 14px; }
  #new-version p { margin: 0; }
  #new-version p + p { margin-top: 6px; color: #c9c9cf; }
  @media (max-width: 1000px) { main { grid-template-columns: minmax(0, 560px); } #new-version { max-width: 560px; } #preview { position: static; } }
  .body { display: inline-flex; background: #b3120f; border-radius: 34px; padding: 26px; gap: 18px; align-items: stretch; max-width: 100%; }
  .face { background: #0c0c0d; border-radius: 16px; padding: 14px; min-width: 0; }
  canvas { display: block; width: ${SCREEN_WIDTH * 3}px; max-width: 100%; aspect-ratio: 2; image-rendering: pixelated; background: #000; border-radius: 4px; }
  .grille { display: flex; gap: 8px; align-items: center; }
  .grille i { width: 7px; height: 78%; background: #7d0d0b; border-radius: 4px; }
  input, select { font: inherit; padding: 7px 10px; border-radius: 8px; border: 1px solid #3a3a42; background: #131316; color: #eee; max-width: 100%; }
  input:focus, select:focus, button:focus-visible, summary:focus-visible { outline: 2px solid #e2504c; outline-offset: 1px; }
  button { font: inherit; margin: 3px; padding: 6px 12px; border-radius: 8px; border: 1px solid #3a3a42; background: #1e1e23; color: #eee; cursor: pointer; }
  button:hover { background: #2a2a31; }
  #name { color: #9a9aa3; margin: 16px 0 4px; min-height: 1.45em; }
  #device { color: #9a9aa3; font-size: 13px; margin: 0 0 12px; min-height: 1.45em; }
  #pressed { color: #9a9aa3; display: block; min-height: 1.45em; }
  #the-button { border-radius: 22px; padding: 9px 22px; background: #b3120f; border-color: #b3120f; font-weight: 600; }
  #the-button:hover { background: #cf1a16; }
  #try { margin-top: 18px; padding: 16px; background: #1b1b1f; border: 1px solid #2a2a31; border-radius: 14px; text-align: left; }
  #try h2 { font-size: 13px; text-transform: uppercase; letter-spacing: 0.06em; color: #9a9aa3; margin: 0 0 10px; font-weight: 600; }
  #try .with { display: flex; gap: 8px; margin-bottom: 10px; }
  #try .with input { flex: 1; min-width: 0; }
  #answer { color: #c9c9cf; margin: 10px 0 0; min-height: 1.45em; }
  #settings h2 { font-size: 13px; text-transform: uppercase; letter-spacing: 0.06em; color: #9a9aa3; margin: 30px 0 4px; font-weight: 600; }
  #settings > h2:first-child { font-size: 22px; text-transform: none; letter-spacing: 0; color: #fff; margin: 0 0 4px; }
  #settings h3 { font-size: 16px; margin: 0 0 6px; }
  #settings .about { color: #9a9aa3; font-size: 13px; margin: 0 0 10px; }
  #settings-note { color: #9a9aa3; margin: 0 0 14px; }
  #settings-saved { display: none; position: fixed; bottom: 24px; left: 50%; transform: translateX(-50%); margin: 0; padding: 10px 18px; border-radius: 12px; max-width: min(560px, 90vw); box-shadow: 0 6px 24px #000a; z-index: 5; }
  #settings-saved.saved { display: block; background: #173d23; border: 1px solid #2e9e4f; color: #c9f5d3; }
  #settings-saved.refused { display: block; background: #2a1414; border: 1px solid #a33a34; color: #ffb4ab; }
  #problems { list-style: none; margin: 0 0 14px; padding: 12px 14px; background: #2a1414; border: 1px solid #6e2622; border-radius: 12px; color: #ffb4ab; }
  #problems li + li { margin-top: 8px; }
  .card, #settings details { background: #1b1b1f; border: 1px solid #2a2a31; border-radius: 14px; padding: 14px 16px; margin: 0 0 10px; }
  #settings > .setting { background: #1b1b1f; border: 1px solid #2a2a31; border-radius: 14px; padding: 12px 16px; margin: 0 0 10px; }
  #settings details { padding: 0; }
  #settings summary { cursor: pointer; padding: 12px 16px; display: flex; justify-content: space-between; align-items: baseline; gap: 16px; font-weight: 600; border-radius: 14px; }
  #settings summary small { font-weight: 400; color: #9a9aa3; font-size: 13px; text-align: right; }
  #settings details[open] summary { border-bottom: 1px solid #2a2a31; border-radius: 14px 14px 0 0; }
  #settings details > .setting, #settings details > div { padding-left: 16px; padding-right: 16px; }
  .last-log { color: #ffd180; font-size: 13px; margin: 0 0 8px; }
  .setting { display: flex; justify-content: space-between; align-items: center; gap: 20px; padding: 9px 0; }
  .setting + .setting, #settings details div > .setting { border-top: 1px solid #25252b; }
  .setting > span { min-width: 0; }
  .setting small { display: block; color: #85858e; font-size: 12.5px; line-height: 1.35; margin-top: 1px; }
  .setting small.warning { color: #ffb4ab; }
  .setting input[type=number] { width: 90px; }
  .setting input[type=text] { width: 230px; }
  .setting[data-path^='["scripts"'][data-kind=text] { flex-wrap: wrap; gap: 6px; }
  .setting[data-path^='["scripts"'] input[type=text] { width: 100%; font-size: 13px; }
  .setting select { min-width: 150px; }
  .setting input[type=checkbox] { appearance: none; flex: none; width: 42px; height: 24px; padding: 0; border-radius: 12px; background: #3a3a42; border: 0; position: relative; cursor: pointer; transition: background 0.15s; }
  .setting input[type=checkbox]::after { content: ''; position: absolute; top: 3px; left: 3px; width: 18px; height: 18px; border-radius: 50%; background: #e8e8ea; transition: left 0.15s; }
  .setting input[type=checkbox]:checked { background: #2e9e4f; }
  .setting input[type=checkbox]:checked::after { left: 21px; }
  [hidden] { display: none !important; }
</style>
${drawPlaceForTheNewVersionNotice(whatToTellYourAgent)}
<main>
<section id="preview">
<div class="body"><div class="face"><canvas id="screen" width="${SCREEN_WIDTH}" height="${SCREEN_HEIGHT}"></canvas></div>
<div class="grille"><i></i><i></i><i></i></div></div>
<p id="name">connecting…</p>
<p id="device"></p>
<button id="the-button" title="Hold the mouse down to hold the button">The button</button> <span id="pressed"></span>
<div id="try"><h2>Try an event</h2>
<div class="with"><input id="text" placeholder="Text to send with it (optional)" maxlength="${MAX_TEXT_LENGTH}">
<select id="icon"><option value="">No icon</option>${icons.map((icon) => `<option>${escapeForPage(icon)}</option>`).join('')}</select></div>
<div>${events.map((event) => `<button data-event="${escapeForPage(event)}">${escapeForPage(event)}</button>`).join('')}<button data-event="idle">idle</button></div>
<p id="answer" role="status"></p></div>
</section>
${settingsPage}
</main>
<script>
  const drawing = document.getElementById('screen').getContext('2d');
  const label = document.getElementById('name');
  const source = new EventSource('/stream');
  source.onmessage = (message) => {
    const { face, text, frame, device } = JSON.parse(message.data);
    document.getElementById('device').textContent = device;
    const bytes = Uint8Array.from(atob(frame), (character) => character.charCodeAt(0));
    const image = drawing.createImageData(${SCREEN_WIDTH}, ${SCREEN_HEIGHT});
    for (let i = 0; i < ${SCREEN_WIDTH * SCREEN_HEIGHT}; i++) {
      const on = bytes[i >> 3] & (0x80 >> (i & 7));
      image.data.set(on ? [255, 255, 255, 255] : [0, 0, 0, 255], i * 4);
    }
    drawing.putImageData(image, 0, 0);
    label.textContent = 'Showing: ' + face + (text ? ' · ' + text : '');
  };
  source.onerror = () => { label.textContent = 'Tictac buddy stopped. Start it again and reload this page.'; };
  const theButton = document.getElementById('the-button');
  let pressedAt = 0;
  theButton.onmousedown = () => { pressedAt = Date.now(); };
  theButton.onmouseup = async () => {
    const reply = await fetch('/button', { method: 'POST', body: JSON.stringify({ heldSeconds: (Date.now() - pressedAt) / 1000 }) });
    document.getElementById('pressed').textContent = (await reply.json()).answer;
  };
  for (const button of document.querySelectorAll('button[data-event]')) {
    button.onclick = async () => {
      const reply = await fetch('/event', { method: 'POST', body: JSON.stringify({ event: button.dataset.event, text: document.getElementById('text').value, icon: document.getElementById('icon').value, source: ${JSON.stringify(PREVIEW_PAGE_SENDER)} }) });
      const result = await reply.json();
      document.getElementById('answer').textContent = [result.ok ? result.answer : result.message, result.warning].filter(Boolean).join(' ');
    };
  }
</script>`;

export function createBrowserPreview({ getEvents = () => [], getIcons = () => [], getSettingsPage = () => '', getWhatToTellYourAgent = () => '' }) {
  const clients = new Set();
  let latest = null;
  let device = '';
  const message = () => `data: ${JSON.stringify({ ...latest, device })}\n\n`;
  const tellEveryPage = () => { if (latest) for (const client of clients) client.write(message()); };
  return {
    draw(bytes, info) {
      latest = { face: info.face, text: info.text ?? '', frame: Buffer.from(bytes).toString('base64') };
      tellEveryPage();
    },
    showDeviceStatus(status) {
      device = status.text;
      tellEveryPage();
    },
    answerRequest(request, response) {
      if (request.url === '/') {
        const html = page(getEvents(), getIcons(), getSettingsPage(), getWhatToTellYourAgent());
        response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
        response.end(html);
        return true;
      }
      if (request.url === '/stream') {
        response.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' });
        if (latest) response.write(message());
        clients.add(response);
        request.on('close', () => clients.delete(response));
        return true;
      }
      return false;
    },
  };
}
