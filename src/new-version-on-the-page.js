import { escapeForPage } from './settings-page.js';

/** Runs in the browser: it is written into the page as it is, so the tests can run the same one. */
export async function copyTheMessage(message, button, clipboard, select) {
  try {
    await clipboard.writeText(message.textContent);
    button.textContent = 'Copied';
  } catch {
    select(message);
    button.textContent = 'Selected, now copy it';
  }
}

/** The line at the top of the page, or nothing when there is no newer version. */
export function drawNewVersionNotice(whatToTellYourAgent) {
  if (!whatToTellYourAgent) return '';
  return `<section id="new-version">
<p><strong>There is a new version.</strong> Tell your agent:</p>
<p><span id="new-version-message">${escapeForPage(whatToTellYourAgent)}</span> <button id="copy-the-message">Copy</button></p>
</section>`;
}

/** Always on the page, also when empty: the page refreshes what is inside, so the button is listened to from here. */
export const drawPlaceForTheNewVersionNotice = (whatToTellYourAgent) => `<div id="new-version-place">${drawNewVersionNotice(whatToTellYourAgent)}</div>
<script>
  ${copyTheMessage}
  document.getElementById('new-version-place').onclick = ({ target }) => {
    if (target.id !== 'copy-the-message') return;
    copyTheMessage(document.getElementById('new-version-message'), target, navigator.clipboard, (message) => getSelection().selectAllChildren(message));
  };
</script>`;
