const TICTACBUDDY = 'http://127.0.0.1:4747/event';
const TIMEOUT_MS = 1000;

const send = (event, text = '') =>
  fetch(TICTACBUDDY, { method: 'POST', body: JSON.stringify({ event, text, icon: 'opencode' }), signal: AbortSignal.timeout(TIMEOUT_MS) }).catch(() => {});

export const TictacBuddy = async () => ({
  'chat.message': async () => { send('working'); },
  'tool.execute.before': async (input) => { send('working', input?.tool ?? ''); },
  event: async ({ event }) => {
    if (event.type === 'permission.asked' || event.type === 'permission.updated') send('needs-you', 'Permission needed');
    if (event.type === 'session.idle') send('done');
  },
});
