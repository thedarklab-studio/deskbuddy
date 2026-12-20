import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { readMessageFromClaudeCode, turnMessageIntoEvent } from '../other-programs/claude-code/claude-code-hook.js';

test('reads the JSON Claude Code passes in; anything else gives {}', async () => {
  assert.deepEqual(await readMessageFromClaudeCode(Readable.from(['{"session_id":"abc",', '"tool_name":"Bash"}'])), { session_id: 'abc', tool_name: 'Bash' });
  assert.deepEqual(await readMessageFromClaudeCode(Readable.from(['not json'])), {});
  assert.deepEqual(await readMessageFromClaudeCode({ isTTY: true }), {});
});

test('each session is its own source, and the tool name is the text', () => {
  assert.deepEqual(turnMessageIntoEvent('working', { session_id: 'abc', tool_name: 'Bash' }), { event: 'working', text: 'Bash', icon: 'claude', source: 'claude:abc' });
  assert.deepEqual(turnMessageIntoEvent('done', {}), { event: 'done', text: '', icon: 'claude', source: 'claude' });
  assert.equal(turnMessageIntoEvent('working', { tool_name: 'mcp__Browser__open_page' }).text, 'open_page');
  assert.equal(turnMessageIntoEvent('needs-you', { message: 'Needs permission', tool_name: 'Bash' }).text, 'Needs permission');
});

test('a tool that asks the person a question counts as needs-you', () => {
  assert.equal(turnMessageIntoEvent('working', { hook_event_name: 'PreToolUse', tool_name: 'AskUserQuestion' }).event, 'needs-you');
  assert.equal(turnMessageIntoEvent('working', { hook_event_name: 'PreToolUse', tool_name: 'Bash' }).event, 'working');
  assert.equal(turnMessageIntoEvent('working', { hook_event_name: 'PostToolUse', tool_name: 'AskUserQuestion' }).event, 'working');
});
