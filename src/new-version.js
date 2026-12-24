import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const ONE_DAY_MS = 24 * 60 * 60 * 1000;
const GIVE_UP_AFTER_MS = 10_000;
const MOST_BYTES_IN_AN_ANSWER = 100_000;
const PLAIN_VERSION = /^(\d{1,9})\.(\d{1,9})\.(\d{1,9})$/;

const numbersIn = (version) => (typeof version === 'string' ? version.match(PLAIN_VERSION)?.slice(1).map(Number) ?? null : null);

/** True when both are plain versions like 1.2.3 and the first is the newer one: 0.10.0 is newer than 0.9.0. */
export function isNewerVersion(version, than) {
  const [numbers, otherNumbers] = [numbersIn(version), numbersIn(than)];
  if (!numbers || !otherNumbers) return false;
  const firstDifferent = numbers.findIndex((number, place) => number !== otherNumbers[place]);
  return firstDifferent >= 0 && numbers[firstDifferent] > otherNumbers[firstDifferent];
}

function readPackageFile(root) {
  try {
    return JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) ?? {};
  } catch {
    return {};
  }
}

async function askForTheNewestVersion(address, signal) {
  const answer = await fetch(address, { signal });
  if (!answer.ok) throw new Error(`the answer was ${answer.status}`);
  const parts = [];
  let bytes = 0;
  for await (const part of answer.body) {
    parts.push(part);
    bytes += part.length;
    if (bytes > MOST_BYTES_IN_AN_ANSWER) throw new Error('the answer is too long');
  }
  return JSON.parse(Buffer.concat(parts).toString('utf8')).version;
}

/**
 * Looks for a newer version when tictac buddy starts, and then once a day.
 * Where to look and what to tell the agent are under "newVersion" in
 * package.json: without them it never looks. Only the number in the answer is
 * used. A look that fails changes nothing: the next one is a day later.
 */
export function createNewVersionLookout(root, { giveUpAfterMs = GIVE_UP_AFTER_MS } = {}) {
  const { version, newVersion } = readPackageFile(root);
  const { lookAt, tellYourAgent } = newVersion ?? {};
  let thereIsANewerOne = false;
  let everyDay = null;
  let stopThisLook = () => {};

  async function look() {
    if (!lookAt || !tellYourAgent) return;
    const thisLook = new AbortController();
    stopThisLook = () => thisLook.abort();
    const givingUp = setTimeout(stopThisLook, giveUpAfterMs);
    try {
      const newest = await askForTheNewestVersion(lookAt, thisLook.signal);
      if (numbersIn(newest)) thereIsANewerOne = isNewerVersion(newest, version);
    } catch {
      // No internet is nothing to bother the person with.
    } finally {
      clearTimeout(givingUp);
    }
  }

  return {
    version,
    look,
    start() {
      look();
      everyDay = setInterval(look, ONE_DAY_MS);
      everyDay.unref();
    },
    stop() {
      clearInterval(everyDay);
      stopThisLook();
    },
    whatToTellYourAgent: () => (thereIsANewerOne ? String(tellYourAgent) : ''),
  };
}
