const GIVE_UP_AFTER_MS = 2000;

async function askWhatIsRunning(port) {
  try {
    const state = await (await fetch(`http://localhost:${port}/state`, { signal: AbortSignal.timeout(GIVE_UP_AFTER_MS) })).json();
    return state?.face ? state : null;
  } catch {
    return null; // it does not answer, or it is not tictac buddy
  }
}

/** What to say when tictac buddy is started and its port is taken. After an update, the one that runs is still the old one. */
export async function sayThatItIsAlreadyRunning(version, port) {
  const running = await askWhatIsRunning(port);
  if (running && running.version !== version) {
    return `Tictac buddy was not started: another version, from before the update, is still running. Stop that one first (step 8 of "To update" in AGENTS.md says how), then start this one again.`;
  }
  return `Tictac buddy is already running: open http://localhost:${port} and use that one. Leave it running. To test a change, run: node harness/check.js (it runs its own copy).`;
}
