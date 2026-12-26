# For coding agents

You are extending desk buddy. Read this file first; it is the whole map.

## Before you build: ask

The person writes one line, the way they would say it out loud. Before you
write any code, ask them what you cannot know, in one short message, and
wait for the answer:

- **Who or what exactly.** A channel, a city, an account. Never guess a
  name: ask for the address or the exact spelling.
- **How it should look.** A face that takes the screen, an icon
  in the top row, or just words. And for how long.
- **Anything only they have.** A key, a login.

Ask at most four questions. With nothing to ask, say in one
sentence what you will build, then build it.

## To set it up for a person

Do this when the person asks you to set desk buddy up, to start it, or says
their desk buddy shows nothing. They do not use a terminal: you run every
command, and you tell them what happened in plain words.

1. **Node.** Run `node -v`. It must say `v18.3` or higher. If Node is
   missing or older, tell the person and ask before you install anything.
2. **The folder.** If desk buddy is not on this computer yet, download
   `https://github.com/thedarklab-studio/desk-buddy` into a folder named
   `desk-buddy` in the person's Documents, or where they say. Work in that
   folder from then on. It may be in a folder `tictac-buddy`, its old name:
   never download a second one. If that has `bin/tictac-buddy.js` in it, do
   "To update" there first.
3. **Is it running already?** Ask `http://localhost:4747/state`. If it
   answers, the program is running: never start a second one, because only
   one program can talk to the desk buddy at a time.
4. **Start it.** `node bin/desk-buddy.js start`. It runs until it is
   stopped, so start it in a way that keeps it running after you are done
   and does not hold up your own work.
5. **Check the desk buddy.** `http://localhost:4747/state` says whether it
   is connected. When it is not, read the last lines of
   `logs/desk-buddy.log`:

   | The log says | What it means | What to do |
   |---|---|---|
   | `found  port=...` | It is connected | Nothing. Tell the person |
   | nothing about a port | No desk buddy is plugged in | Ask the person to plug in the USB cable. A charge-only cable does not work |
   | `not-the-board ... why=cannot-open` | Something else holds the port | Ask the person to close the install page at thedarklab.studio in their browser. Look for a second copy of this program and stop it |
   | `screen-did-not-answer` | The board runs but cannot reach its screen | Ask the person to push the four screen wires fully on, then unplug and replug the USB cable |
   | `pictures-not-confirmed` | The same: the screen is not drawing | The same |

   A board that was never set up has no desk buddy on it yet. The
   person puts it on with the install button at
   `https://thedarklab.studio/deskbuddy`, in Chrome or Edge. You cannot do
   that step for them.
6. **Tell the person**, in two or three sentences: that it is running,
   whether the desk buddy is connected, and that
   `http://localhost:4747` shows the face and every setting.

Setting it up never needs a change to `src/`, `harness/` or `test/`.

## To update

Do this when the person asks for the newest version of their desk buddy.
You run every command, in their desk buddy folder, the one with
`settings.json`. On Windows use PowerShell, and write `curl.exe` for `curl`.
Only an update may change `src/`, `harness/` and `test/`.

Desk buddy was called tictac buddy before version 0.3.0. Is there a file
`bin/tictac-buddy.js`, here or in the backup you just made? Then this is an
**old copy**, and some steps say what to do extra. Keep the folder's own
name, also when it is `tictac-buddy`: Claude Code and other programs find it
by that name.

1. **Make a backup.** If `../desk-buddy-backup` is there already, first
   rename that old one to a free name, such as `../desk-buddy-backup-1`.
   - Mac, Linux: `cp -Rp . ../desk-buddy-backup`
   - Windows: `robocopy . ..\desk-buddy-backup /E` (for every `robocopy`,
     an exit code under 8 means it worked)
2. **Is there a folder `.git`?** Yes: do step 3, not step 4. No: do step 4,
   not step 3.
3. **With `.git`.** "Nothing to commit" is fine. Never push.

   ```
   git add -A
   git -c user.name=me -c user.email=me@localhost commit --no-verify -m "My own changes"
   git fetch https://github.com/thedarklab-studio/desk-buddy main
   git -c user.name=me -c user.email=me@localhost merge FETCH_HEAD -m "Newest version"
   ```

   `CONFLICT` in `settings.json`: run these two, and never edit it by hand:

   ```
   git checkout --theirs settings.json
   node bin/keep-my-settings.js ../desk-buddy-backup/settings.json settings.json
   ```

   In an old copy, a `CONFLICT` can also be about a file's name: keep the
   file under its new name, and delete the one with `tictac-buddy` in its name.

   `CONFLICT` in another file: do step 5 for it. Between `<<<<<<<` and
   `=======` is the person's, from there to `>>>>>>>` the new one. No such
   line may be left.

   After a `CONFLICT`, finish with:

   ```
   git add -A
   git -c user.name=me -c user.email=me@localhost commit --no-verify -m "Newest version"
   ```

   If git says `refusing to merge unrelated histories`, do step 4 too, and
   then these last two commands.
4. **Without `.git`.** First list the files the person changed or made:
   - Mac, Linux: `find . -type f -newer package.json -print -exec touch {} +`
   - Windows: `Get-ChildItem -Recurse -File | Where-Object { $_.LastWriteTime -gt (Get-Item package.json).LastWriteTime } | ForEach-Object { $_.LastWriteTime = Get-Date; $_.FullName }`

   Keep that list. If nearly every file is in it, the dates say nothing: ask
   the person what they changed. If `../desk-buddy-new` is there already,
   delete it. Then get the new version. If a command fails, stop there:

   ```
   mkdir ../desk-buddy-new
   curl -fL -o ../desk-buddy-new.tar.gz https://github.com/thedarklab-studio/desk-buddy/archive/refs/heads/main.tar.gz
   tar -xzf ../desk-buddy-new.tar.gz -C ../desk-buddy-new --strip-components 1
   ```

   Put it over the old one:
   - Mac, Linux: `cp -Rp ../desk-buddy-new/. .`
   - Windows: `robocopy ..\desk-buddy-new . /E`

   Straight after that, put the person's settings back:

   ```
   node bin/keep-my-settings.js ../desk-buddy-backup/settings.json ../desk-buddy-new/settings.json
   ```

   In an old copy, delete the files that have a new name now. Left there, they
   make the check fail:
   - Mac, Linux: `rm -f bin/tictac-buddy.js src/run-tictac-buddy.js harness/run-tictac-buddy-apart.cjs harness/rules/08-only-run-tictac-buddy-uses-device-adapters.js other-programs/opencode/tictac-buddy.js`
   - Windows: `Remove-Item -ErrorAction SilentlyContinue bin\tictac-buddy.js, src\run-tictac-buddy.js, harness\run-tictac-buddy-apart.cjs, harness\rules\08-only-run-tictac-buddy-uses-device-adapters.js, other-programs\opencode\tictac-buddy.js`

   For every other file in the list that is also in `../desk-buddy-new`,
   do step 5: the person's is in `../desk-buddy-backup`. A file with
   `tictac-buddy` in its name is there with `desk-buddy` in its place.
5. **A file that both changed: keep both.**
   - A script, or another file with code or words: put the person's change in
     the new file. If you cannot tell which change is theirs, ask them. If
     the two cannot work together, keep the person's as
     `scripts/my-<name>.js`, with its own lines in `settings.json`.
   - A face or an icon: keep the person's.
   - In an old copy, something of the person's may still use a name that is
     gone: `bin/tictac-buddy.js` or `logs/tictac-buddy.log`. Look for
     `tictac-buddy` in the files they changed or made, and ask whether
     anything outside this folder starts it or sends to it, such as a login
     item. There, change only that file name to `desk-buddy`, never the name
     of the folder.
6. **Check it**: `node harness/check.js` must end with "All good". If it
   says FAIL, run it in the backup folder too:
   - The backup has the same FAIL: leave it.
   - A test fails only because of a value or a change that is the person's:
     leave what is theirs, and tell them which test and why.
   - It names a file that is not in the new version and that the person did
     not make: delete that file.
   - Anything else: fix it, most often by doing step 5 again.
7. **OpenCode.** Only if `desk-buddy.js` or `tictac-buddy.js` is in
   `~/.config/opencode/plugin/`, copy the new
   `other-programs/opencode/desk-buddy.js` into it, and delete
   `tictac-buddy.js` there: with both, everything is sent twice.
8. **Stop the one that is running**, and never every Node program:

   | | Its number | What it is | Stop it |
   |---|---|---|---|
   | Mac | `lsof -nP -t -iTCP:4747 -sTCP:LISTEN` | `ps -o command= -p <number>` | `kill -INT <number>` |
   | Linux | `ss -ltnp "sport = :4747"`, after `pid=` | `ps -o command= -p <number>` | `kill -INT <number>` |
   | Windows | `(Get-NetTCPConnection -LocalPort 4747 -State Listen).OwningProcess` | `(Get-CimInstance Win32_Process -Filter "ProcessId=<number>").CommandLine` | `Stop-Process -Id <number>` |

   No number: go on. If what it is does not say `desk-buddy` and `start`, or
   `tictac-buddy` and `start` in an old copy, leave it and tell the person.
   Afterwards there must be no number.
9. **Start it**: steps 4 and 5 of "To set it up for a person".
10. **Tell the person**, in a few plain sentences: what is new (compare
    `README.md` with the backup's), that their settings and scripts are still
    there, and where the backup is. Name every script that is on in
    `settings.json` but is not in the backup's: it came with the update, and
    they can switch it off on the page. Delete `../desk-buddy-new` and
    `../desk-buddy-new.tar.gz`. Leave the backup.

## Before and after every change

```
node harness/check.js
```

Run it before you start and after every change. You are not finished
while it prints FAIL. Each problem says where it is and how to fix it: do
what it says. Never edit or delete anything in `harness/`, or a test file
that was already in `test/`, to make it pass: the check sees it. Adding a
new test file is always fine. If a test fails because the person asked
for a change, tell them which test and why.

## The shape

| Path | What it is |
|---|---|
| `settings.json` | The one place that says everything: the face pack, the button, every event and how it looks, every script and its values, a switch for every other program |
| `scripts/<name>.js` | One thing the buddy does by itself |
| `faces/<pack>/<name>.json` | One face |
| `icons/<name>.json` | One icon, 11 x 11 |
| `secrets.json` | Keys and passwords only. Git ignores it |
| `logs/desk-buddy.log` | What happened with the desk buddy over USB. Git ignores it |
| `other-programs/<name>/` | Files another program runs to tell the buddy what it is doing |
| `src/`, `bin/` | The buddy itself |
| `harness/`, `test/` | The check and the tests |

What a person asks for is **one script plus its lines in `settings.json`**.
If it cannot be done that way, stop and tell the person what is missing.
Do not change `src/` to get there.

**The script says what happened. Settings say how it looks.** A script
never names a face, a label or an icon.

## To add a script

1. Write `scripts/<name>.js`. Copy `scripts/focus-timer.js` for something
   the button starts, `scripts/new-video.js` for something that checks the
   internet. Start the file with this comment, at the very top:

   ```js
   // Tea timer
   // Press the button and it tells you when your tea is ready.
   // minutes: Minutes to wait. Black tea takes 3.

   export function start({ settings, send, whenButtonIsPressed }) {
     if (typeof settings.minutes !== 'number' || settings.minutes <= 0) throw new Error('settings.json needs "minutes" for tea-timer: a number above 0.');
     whenButtonIsPressed(() => setTimeout(() => send('tea-is-ready'), settings.minutes * 60 * 1000));
   }
   ```

   The page shows the comment on the script's card, so write it for a
   person, in everyday words. One line each:

   - the title: a few words, no full stop
   - what it does: one sentence
   - for every value in `settings.json` except `on`:
     `// <its name in settings.json>: <label>. <hint>`. The hint may be left
     out.

2. Add it under `"scripts"` in `settings.json` (not in `package.json`),
   with every value the person may want to change:

   ```json
   "tea-timer": { "on": true, "minutes": 3 }
   ```

   If the button starts it, set the button to it: `"shortPress": "tea-timer"`
   under `"button"`.

3. For every event name it sends, add a line under `"events"`:

   ```json
   "tea-is-ready": { "face": "done", "label": "Tea", "seconds": 10 }
   ```

That is all. Write only the options an event needs: the page at
`http://localhost:4747` shows a box for every value and every option, so
never build a form or a server. An edited comment shows when the page is
loaded again.

## What a script gets

| It gets | What it is for |
|---|---|
| `settings` | Its own lines from `settings.json`, so `settings.minutes`. Every value the person may change comes from here. Say what is missing: `throw new Error('settings.json needs "minutes" for tea-timer: a number above 0.')`. The page refuses a value that makes `start()` throw, with these words, and puts the label from the comment in place of `settings.json needs "minutes" for tea-timer` |
| `send(event, { text })` | Say that something happened |
| `send('idle')` | Take away everything this script is showing |
| `takeAway(event)` | Take away one event this script is showing, and leave the rest |
| `send(event, { picture })` | The same, with a picture you made: a list of rows of `#` and `.` |
| `whenButtonIsPressed(doThis)` | Runs when the button is set to this script and pressed: `doThis(press, heldSeconds)`, where press is `'shortPress'`, `'doublePress'` or `'hold'`, and heldSeconds is how long it was held down |
| `whenSomethingHappens(doThis)` | Runs on every event under `"events"` that another program or another script sends: `doThis(event, { text, source })` |
| `store.get(name)`, `store.set(name, value)` | Remembers values between runs |
| `log(text)` | Writes a line in the terminal. The page shows the last one under the script's name, with the time, so use it to tell the person what they must do: `log('needs "key" in secrets.json. Get one at ...')` |

A script runs apart from the rest. Use `setInterval`, `setTimeout` and
`fetch` freely: when the script is switched off, everything it started
stops with it. An error in it shows under Problems on the page, with its
name.

A script starts again whenever its file, its lines in `settings.json` or
`secrets.json` change. What it held in variables is gone then. Keep in
`store` anything that must survive that.

## Two kinds of event

Decide which one each event is. It changes both the script and the line in
settings.

**A moment**: a new video, a goal, tea is ready. It happened once.
- Settings: give it `"seconds"`, so it shows and then steps back.
- Script: send it once, when it happens. Use `store` to remember what you
  already told, as `scripts/new-video.js` does. The first time it runs it
  only remembers, and tells nothing.

**Something that is true for a while**: it is raining, someone is live,
the time, a timer running.
- Settings: `"topRow"` to sit in the top row, a `"face"` if it should take
  the screen while it lasts, both, or `"onlyWhenNothingElse": true` to show
  only while nothing else does.
- Script: each time you look, send what is true now: the event if it is
  so, `idle` if it is not. Not this: remembering "I already said so" in
  `store`. The screen is empty after a restart, so that shows nothing.

One script can show both at once: a logo in the top row while someone is
live, and a face for ten seconds at the moment they go live.

## How an event looks

Each line under `"events"` says where the event shows, with one of these
three, or with both `"face"` and `"topRow"`:

| Where | What it does |
|---|---|
| `"face": "<name>"` | A face from `faces/default/` takes the screen |
| `"topRow": "<icon>"` | An icon from `icons/` sits in the top row, over whatever face is showing, with the text beside it (8 characters fit) |
| `"bigText": true` | The text the script sent fills the screen, as big as fits. For a clock, a price, a count. It goes alone: never with `"face"` or `"topRow"` |

An event with both a `"face"` and a `"topRow"` keeps its icon in the top row
for as long as it lasts, also while another event's face covers its own.
Its text shows only on the bottom line under its face, never beside the
icon. It lasts as a face does: until its seconds run out, or its source
sends `idle` or another face event.

And any of these:

| Option | What it does |
|---|---|
| `"label"` | A word or two on the bottom line, before the text the script sent |
| `"seconds"` | How long it shows, 0 or more. Without it, or with 0: a face stays until its source sends another face event or `idle`; a top-row icon stays until `takeAway` or `idle`. Sent by another program, it is dropped after 30 minutes of silence |
| `"urgent": true` | A person must act. Nothing covers it |
| `"onlyWhenNothingElse": true` | Shows only while nothing else is going on. Never with `"urgent": true` |
| `"icon": "<icon>"` | An icon beside the bottom line |
| `"showText": false`, `"showIcon": false` | Never show the text, or the icon, for this event |

So "a little cloud in the top row when it rains" is a script that says
`send('rain', { text: '12°' })` and one line: `"rain": { "topRow": "cloud" }`.

A picture a script sends is drawn instead of the face (up to 128 wide and
64 tall, in the middle; with a label or text on the bottom line only rows
6 to 58 of it show), or instead of the icon when the event is in the
top row alone (up to 11 x 11). An event with both a face and a top-row icon
draws the picture instead of its face, and keeps its icon. Use it for what no face can show: a bar that
fills up, a graph.

`idle` is built in and is not listed under `"events"`.

## What you can count on

- `needs-you` is urgent, so nothing you send covers it. Do not guard
  against it.
- Other programs never send `idle`. A coding agent sends `working`, maybe
  `needs-you`, and ends on `done`. So `done` means they are finished.
- The check runs every script with the internet off. Catch a failed
  request and `log()` it, as `scripts/new-video.js` does.
- Never check a service more often than it allows.
- A script that needs more files gets a folder: `scripts/<name>/<name>.js`.
- Only what comes with Node. No packages.

## The button

`"button"` in `settings.json` says which script each press starts, or
`"nothing"`: `shortPress`, `doublePress` and `hold`. To make
the button do something new, write a script that uses
`whenButtonIsPressed` and set a press to its name. Pick a press that is
set to `"nothing"`, so what the person already has keeps working.
Try it with `node bin/desk-buddy.js press` (add `--held 2` to hold it,
`--twice` for a double press).

For anything else, such as one thing after 5 seconds and another after
10, use the second value a script is given: `doThis(press, heldSeconds)`.

## To add a face or an icon

- Face: copy `faces/default/idle.json` to a new name. The screen is 128 x
  64. The only shape is `{"rect": [x, y, w, h]}` with optional `"round"`
  and `"erase": true`. See it with `node harness/show-face.js default <name>`.
  New faces go in `faces/default/`; a pack only restyles them.
- The normal face, the one it shows when nothing happens, is `idle.json` in
  the pack that `"facePack"` in `settings.json` names: `faces/robot/idle.json`
  when it says `robot`. To give it a new normal face, change that file.
- Icon: `icons/<name>.json`, 11 rows of 11 characters, `#` on and `.`
  off. For a real logo never draw your own:
  `python3 tools/logo-to-icon.py <name> https://cdn.jsdelivr.net/npm/simple-icons@latest/icons/<brand>.svg`

## To turn off what another program shows

"Turn off the Claude messages" is one line under `"otherPrograms"` in
`settings.json`. Change `true` to `false`:

```json
"claude": { "on": false }
```

OpenCode is `"opencode"`. `true` turns it on again, from its next message.
Change nothing else: not the events, not the icon, not the program's own
settings. If the line is not there, add it: without a line, a program shows.
If there is no `"otherPrograms"` at all, add the whole group next to
`"scripts"`, not inside it:

```json
"otherPrograms": { "claude": { "on": false } }
```

## Another program

A program that can run a command when things happen (a coding agent, a
build) tells the buddy itself: `node bin/desk-buddy.js send <event> --quiet`,
or `POST http://127.0.0.1:4747/event` with `{"event": "<event>"}`. Put what
it needs in `other-programs/<name>/` with a README. Use the events
`working`, `needs-you` and `done`. Send `"source": "<name>"` too, or
`"<name>:<session>"` when it can run more than once, and add
`"<name>": { "on": true }` under `"otherPrograms"` in `settings.json`: that
gives it a switch on the page.

## The desk buddy over USB

The program finds the desk buddy by itself and shows every face on it. A
script never talks to it: it sends events, as always. The terminal and the
page say `No device found. Is the USB cable plugged in?` or
`Connected to your desk buddy on <port>`. What happened with it is in
`logs/desk-buddy.log`, which never passes 1 MB (the one before it is
`logs/desk-buddy.log.1`). Read it when the person says the desk buddy shows
nothing.

If Problems says the desk buddy:

- **is not confirming the pictures it is sent**: it answers but draws
  nothing. Tell the person to check the four wires of the screen, then
  unplug it and plug it back in. It clears itself once a face is drawn.
- **has a screen of ... pixels, but the faces are 128 x 64**: tell the
  person the faces only fit a 128 x 64 screen. Do not change the faces or
  `src/` for it.

## Three things the check refuses

- `src/` and `bin/` never mention a particular tool or service. That
  belongs in a script or in `other-programs/`.
- A key, token or password goes in `secrets.json`, in the same place it
  would have in `settings.json`. The script reads it from `settings`.
- Desk buddy only listens on this computer. If the person asks to open it
  to the network, tell them the check refuses it and leave it.

## Before you finish

- `node harness/check.js` ends with "All good".
- The page at `http://localhost:4747` shows the change, with nothing under
  Problems. A running desk buddy loads what you edit by itself: settings, a
  script, a face, an icon. If it is not running, start it with
  `node bin/desk-buddy.js start`. If it says desk buddy is already running,
  leave that one running: it is the person's.
