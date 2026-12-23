# Claude Code

Makes the face follow Claude Code.

| When Claude Code | Event sent | Face (from settings.json) |
|---|---|---|
| gets your message, or uses a tool | `working`, with the tool's name | working |
| asks permission to use a tool | `needs-you`, with the tool's name | waiting |
| asks you a question | `needs-you` | waiting |
| gets your answer and carries on | `working` | working |
| finishes its turn | `done` | done |
| has been waiting for you for a minute | `done` | done |

## Connect it

Claude Code can run a command at set moments. These are called hooks.

1. Open `~/.claude/settings.json` (create it if it is not there).
2. Add the `"hooks"` block from `settings.example.json` in this folder.
   If you already have a `"hooks"` block, add these entries inside it.
3. Replace `/path/to/tictac-buddy` with the folder this project is in.
4. Start tictac buddy, then start Claude Code and ask it something.

Each entry runs `claude-code-hook.js` in this folder with the event to send. That file
reads the message Claude Code passes to its hooks, which gives the name of
the tool being used and the text of a notification. It also keeps each
Claude Code session apart, so one session working never hides another that
needs you.

If tictac buddy is not running, `claude-code-hook.js` does nothing and Claude Code carries
on as normal.

If nothing happens, check which Node the hook uses: run `node -v`. If it
is lower than 18.3, put the full path to a newer Node in place of `node` in
each command.

`needs-you` uses Claude Code's PermissionRequest hook, which fires the
moment it asks. The Notification hook is kept as a backup; on its own it
only fires after the prompt has waited about six seconds.

If you press Esc while Claude Code is asking or working, it tells nobody,
so the face stays as it was. The last entry clears that: after Claude Code
has waited for you for a minute it sends `done`.

Tested for real with Claude Code on a Mac: `working`, `done`, and
`needs-you` when Claude Code asks a question. `needs-you` on a permission
prompt follows the documented hook and has not been seen in a test yet.

## Switch it off

On the page at http://localhost:4747, switch Claude off under Other programs.
Or change its line under `"otherPrograms"` in `settings.json` to
`"claude": { "on": false }`.

If the page has no switch for it, your `settings.json` is from before the
switches. Add this next to `"scripts"`, or only the line for `"claude"` if
`"otherPrograms"` is already there:

```json
"otherPrograms": { "claude": { "on": false } }
```

To disconnect it for good, remove those entries from `~/.claude/settings.json`.
