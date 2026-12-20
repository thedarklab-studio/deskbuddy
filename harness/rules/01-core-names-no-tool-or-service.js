import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { readCoreFiles } from '../read-the-project.js';

const ALWAYS_FORBIDDEN = ['claude', 'opencode', 'codex', 'youtube', 'twitch', 'github', 'gmail', 'anthropic', 'openai'];

export const rule = {
  id: 'core-names-no-tool-or-service',
  says: 'The core (src/ and bin/) never mentions a particular tool or service, not even in a comment.',
  why: 'The core must work for every script and every other program. Once it knows about one tool, everything else has to work around it.',
  async check({ root }) {
    const iconNames = existsSync(join(root, 'icons')) ? readdirSync(join(root, 'icons')).map((name) => name.replace(/\.json$/, '')) : [];
    const forbidden = new RegExp([...new Set([...ALWAYS_FORBIDDEN, ...iconNames])].join('|'), 'i');
    return readCoreFiles(root).flatMap((file) => file.lines.flatMap((line, index) => (forbidden.test(line) ? [{
      where: `${file.path} line ${index + 1}`,
      problem: `names a tool or service: "${line.trim().slice(0, 80)}"`,
      fix: 'Move that code into a script in scripts/, or into that program\'s own folder under other-programs/. See other-programs/claude-code/claude-code-hook.js for how.',
    }] : [])));
  },
};
