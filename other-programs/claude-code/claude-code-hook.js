#!/usr/bin/env node
import { fileURLToPath } from 'node:url';

const TICTACBUDDY = 'http://127.0.0.1:4747/event';
const SEND_TIMEOUT_MS = 1000;
const READ_TIMEOUT_MS = 500;
const TOOLS_THAT_ASK = ['AskUserQuestion', 'ExitPlanMode'];

export function readMessageFromClaudeCode(input = process.stdin) {
  if (input.isTTY) return Promise.resolve({});
  return new Promise((resolve) => {
    let text = '';
    const finish = () => {
      try { resolve(JSON.parse(text)); } catch { resolve({}); }
    };
    const timer = setTimeout(finish, READ_TIMEOUT_MS);
    input.setEncoding('utf8');
    input.on('data', (chunk) => { text += chunk; });
    input.on('end', () => { clearTimeout(timer); finish(); });
    input.on('error', () => { clearTimeout(timer); resolve({}); });
  });
}

export function turnMessageIntoEvent(event, message) {
  const asksAQuestion = message.hook_event_name === 'PreToolUse' && TOOLS_THAT_ASK.includes(message.tool_name);
  return {
    event: asksAQuestion ? 'needs-you' : event,
    text: message.message || (message.tool_name ?? '').split('__').pop(),
    icon: 'claude',
    source: message.session_id ? `claude:${message.session_id}` : 'claude',
  };
}

const runDirectly = process.argv[1] === fileURLToPath(import.meta.url);
if (runDirectly && process.argv[2]) {
  const event = turnMessageIntoEvent(process.argv[2], await readMessageFromClaudeCode());
  try {
    await fetch(TICTACBUDDY, { method: 'POST', body: JSON.stringify(event), signal: AbortSignal.timeout(SEND_TIMEOUT_MS) });
  } catch {
  }
}
