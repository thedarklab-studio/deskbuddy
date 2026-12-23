# OpenCode

Makes the face follow OpenCode.

| When OpenCode | Event sent | Face (from settings.json) |
|---|---|---|
| gets your message, or uses a tool | `working` (with the tool's name as text) | working |
| asks for your permission | `needs-you` | waiting |
| finishes and waits for you | `done` | done |

## Switch it on

OpenCode loads plugins from a folder. Copy one file into it.

Mac or Linux:

```
mkdir -p ~/.config/opencode/plugin
cp other-programs/opencode/tictac-buddy.js ~/.config/opencode/plugin/
```

Windows (PowerShell):

```
mkdir -Force $HOME\.config\opencode\plugin
copy other-programs\opencode\tictac-buddy.js $HOME\.config\opencode\plugin\
```

Start tictac buddy, then start OpenCode and ask it something.

To use it in one project only, copy the file to `.opencode/plugin/` inside
that project instead.

## Switch it off

Delete `tictac-buddy.js` from that folder.

## Which OpenCode this is for

This is written for OpenCode 1, the version `npm` installs today. OpenCode
2 loads plugins differently and will need its own version of this file.

Tested on OpenCode 1.19.6 with a free model: `working` on your message,
`working` with the tool's name when it runs a tool, and `done` when it
finishes all arrive. `needs-you` follows OpenCode's documented event name
and has not been seen in a test yet, because the test run did not ask for
permission.
