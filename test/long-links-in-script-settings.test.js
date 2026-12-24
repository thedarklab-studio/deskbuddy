import test from 'node:test';
import assert from 'node:assert/strict';
import { changeOneSetting, drawSettingsPage } from '../src/settings-page.js';

const LINK = `https://www.youtube.com/@${encodeURIComponent('あ'.repeat(30))}`;
const SETTINGS = { facePack: 'default', scripts: { video: { on: true, channelId: 'x' } } };

test('a script setting has room for a long link, as a browser copies it', () => {
  const path = ['scripts', 'video', 'channelId'];
  assert.equal(changeOneSetting(SETTINGS, path, LINK).scripts.video.channelId, LINK);
  const box = drawSettingsPage(SETTINGS).match(/<input type="text" maxlength="(\d+)" value="x">/);
  assert.ok(Number(box[1]) >= LINK.length);
  assert.throws(() => changeOneSetting(SETTINGS, path, 'x'.repeat(5000)), /too long/);
  assert.throws(() => changeOneSetting(SETTINGS, ['facePack'], LINK), /under 200 characters/);
});
