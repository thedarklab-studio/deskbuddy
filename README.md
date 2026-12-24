# Tictac buddy

An open source buddy for your desk that is easy to extend and customize. Make it react to anything on your computer.

This is the program that runs on the computer. It shows the face in a
preview in your browser, so you can try everything with no device. When the
tictac buddy itself is plugged in over USB, on a Mac, on Linux or on Windows, the
program finds it and shows the same face on it. See "The tictac buddy on your desk" below.

## Try it

1. Check Node: run `node -v`. If you see `v18.3` or higher, carry on. If you
   see "command not found" or a lower number, install the current Node from
   https://nodejs.org and run it again.
2. In this folder, start it:

   ```
   node bin/tictac-buddy.js start
   ```

3. Open http://localhost:4747. You see the face, and a button for each event.
   Press one and the line under the buttons says whether it shows, or why
   not and what shows instead.
4. In a second terminal, tell it something happened:

   ```
   node bin/tictac-buddy.js send working
   ```

   It answers with the same line: `working is showing now.`

## The tictac buddy on your desk

Without your tictac buddy plugged in, everything works in the preview. The
terminal and the page say:

```
No device found. Is the USB cable plugged in?
```

The program keeps looking, once a second. Plug your tictac buddy in and within
about 2 seconds they say `Connected to your tictac buddy on /dev/cu.usbmodem101`
(the name of the port differs), and the face shows on your tictac buddy too.
Pull the cable out and they say "No device found" again; plug it back in
and it is found again. If the program stops, your tictac buddy shows its own
idle face after 5 seconds. If your tictac buddy starts again by itself,
the program notices and sends the face again. It finds your tictac buddy on a
Mac, on Linux and on Windows (there the port is called something like
`COM3`, and Windows PowerShell, which comes with Windows, passes the bytes
on); on other computers it says "No device found". On Windows this is
tested only against a pretend port pair, never yet with the real USB cable.

What happened with your tictac buddy goes in `logs/tictac-buddy.log`: when it
was found and lost, and your tictac buddy's own notes. The log never passes
1 MB. When it is full it becomes `logs/tictac-buddy.log.1` and a new one
starts, so there are never more than these two files.

Two problems can show under Problems:

- **"... is not confirming the pictures it is sent, so its screen may not
  be connected."** Your tictac buddy answers, but never says it drew the face.
  The program sends the newest face again every 2 seconds. Check the four
  wires of the screen, then unplug your tictac buddy and plug it back in. The
  problem goes away by itself as soon as a face is drawn.
- **"... has a screen of 128 x 32 pixels, but the faces are 128 x 64 ..."**
  Your tictac buddy has a different screen, so it shows none of the faces.
  Use a 128 x 64 screen.

## When there is a new version

The page says "There is a new version." at the top, with a message to copy to
your coding agent, which then updates it and keeps your settings and your own
scripts. Tictac buddy never updates by itself. It looks when it starts and then
once a day, by reading the version number in `package.json` on GitHub, and
sends nothing about you or your computer. If you remove `"newVersion"` from
`package.json`, it never looks and you get no notice.

## How it fits together

| Thing | Where | What it is |
|---|---|---|
| Settings | `settings.json` | The one place that says everything: the face pack, the button, every event and how it looks, every script and its values, a switch for every other program |
| Scripts | `scripts/` | One file per thing the buddy does by itself: a timer, a check for a new video |
| Faces | `faces/<pack>/` | One file per face: what the screen shows |
| Icons | `icons/` | One file per icon, 11 x 11 |
| Secrets | `secrets.json` | Keys and passwords. Git ignores it, so it never leaves your computer |
| Other programs | `other-programs/` | Files Claude Code and OpenCode run to tell the buddy what they are doing |

Everything in `settings.json` has a box on the page at
http://localhost:4747. Change a value there and it is checked, saved and
used straight away. A script whose own values you change starts again
with them first, and only then are they saved: if it cannot start with
them, the page says why in the script's own words, keeps the old value and
the script keeps running as it was. The others keep running.

The same goes for a file you edit by hand, or that your coding agent
edits: settings, a script, a face, an icon. Tictac buddy notices and uses it.
If what you saved cannot be used, it says so under Problems and keeps what
it had.

A script never names a face. It only says what happened (`focus`,
`new-video`). `settings.json` decides how that looks.

Each script runs apart from the rest. If one has an error, hangs or loops, the
page says which one under Problems and the buddy keeps running.

## The button

The buddy has one button. `settings.json` says what a short press, a
double press and a hold each start:

```json
"button": { "shortPress": "focus-timer", "doublePress": "nothing", "hold": "nothing", "doublePressWithinSeconds": 0.4, "holdAfterSeconds": 1 }
```

On the page each press offers "nothing" and the scripts that are switched
on and listen for the button. A press set to a script that cannot answer it
says why, beside it. A `settings.json` from before that still has
`"longHold"` and `"longHoldAfterSeconds"` keeps working: Problems tells you
to delete those two lines.

Out of the box a short press starts a 30 minute focus timer with a 5
minute break after it, and a second press stops it. Press the button on the
tictac buddy, or the one on the page (hold the mouse down to hold it; the
page says what the press did), or run:

```
node bin/tictac-buddy.js press
node bin/tictac-buddy.js press --twice
node bin/tictac-buddy.js press --held 2
```

A double press is two short presses within `doublePressWithinSeconds`.
While the double press is set to nothing, a short press starts at once.
When it is set to a script, a short press waits that long first, to see
if a second one follows, so it is at most 2 seconds. `holdAfterSeconds`
is at most 10. Both are at least 0.1 seconds. A short press whose script
cannot start says so at once, and still waits for a second press.

A script is also told how long the button was held, so it can do one
thing after 5 seconds and another after 10.

## Add an event

Open `settings.json` and add a line under `"events"`: the event's name,
and how it looks.

```json
"coffee": { "face": "asleep", "label": "Coffee", "seconds": 10 }
```

Without `"seconds"` it shows until its source sends something else.
Then run `node bin/tictac-buddy.js send coffee`.

## Show text with a face

An event can carry a line of text. The face moves up and the text shows
along the bottom. About 21 characters fit; longer text scrolls.

```
node bin/tictac-buddy.js send needs-you --text "Allow npm install?"
```

The text is on your desk for anyone to read. To keep an event to its face
only, add `"showText": false` to its line in `settings.json`:

```json
"new-email": { "face": "waiting", "showText": false }
```

## Say what the face means: labels

Give an event a `"label"` and that word shows along the bottom, so nobody has
to learn the eyes:

```json
"working": { "face": "working", "label": "Working" }
```

With text it reads `Working: Bash`. Change the words to anything you like,
in any language, or remove the label for eyes only.

## Show where it came from: icons

An icon is a small 11 x 11 picture drawn at the bottom left. Another
program names its own when it sends an event, as Claude Code and OpenCode
do, so you can see who is asking. An event can also name one in
`settings.json` with `"icon": "youtube"`.

```
node bin/tictac-buddy.js send needs-you --text "Allow npm install?" --icon claude
```

Icons live in the `icons` folder, one file each: 11 rows of 11 characters,
`#` for on and `.` for off. To make one from a logo, see
`tools/logo-to-icon.py`. `"showIcon": false` on an event hides it for that event.

## An icon in the top row

An event can sit in the top row instead of taking the face: an icon at the
top right, on top of whatever face is showing.

```json
"rain": { "topRow": "cloud" }
```

The icon is a file in `icons/`. Text sent with the event shows beside
it. It stays until its source sends `idle`, or until the script that
shows it calls `takeAway('rain')`. One script can hold several icons here
and a face at the same time.

An event can also have both: a face and an icon in the top row.

```json
"rain": { "face": "sad", "topRow": "cloud" }
```

Its face takes turns for the screen like any face. Its icon stays in the
top row the whole time, also while another face is showing. Its text shows
once, on the bottom line under its face, never beside the icon. Both go
together: when its seconds run out, when its source sends `idle`, or when
the same source sends another face.

## Big text

```json
"clock": { "bigText": true, "onlyWhenNothingElse": true }
```

The text sent with the event fills the screen, as big as fits: a clock, a
price, a count. Big text goes alone: no face, and no icon in the top row.

## When several things happen at once

Tictac buddy remembers what each source (Claude Code, a script, ...) last
said, and shows the most urgent:

1. An event with `"urgent": true`, like `needs-you`. Nothing covers it.
   Two of these take turns, a few seconds each. It cannot also have
   `"onlyWhenNothingElse": true`.
2. An event with `"seconds"`, like `done`. It shows for that long, then
   steps back.
3. An event with neither, like `working`.
4. An event with `"onlyWhenNothingElse": true`, like `asleep`. It shows
   only while nothing above is going on.

When the one on screen clears, the next takes its place. `idle` is built
in: sending it takes away everything that source was showing.

## Add a face

Copy `faces/default/idle.json` to a new name in the same folder and change
the numbers. The screen is
128 wide and 64 tall. A face is a list of frames; a frame is a list of
rectangles, each `[x, y, width, height]`. `"round"` rounds the corners and
`"erase": true` cuts pixels away. Each frame shows for `"ms"` milliseconds.

## Face packs

Faces come in packs, one folder each inside `faces/`. The pack that ships
is `faces/default/`. To use another, put its folder in `faces/` and set it
in `settings.json`:

```json
"facePack": "robot"
```

Two packs ship: `default` and `robot`. Pick one on the page.

A pack only needs the faces it restyles. Any face it leaves out comes from
the default pack.

## Add a script

A script is one file in `scripts/` that the buddy runs itself. This is
the shape of every one:

```js
// Coffee
// Shows a face when you press the button for coffee.
// minutes: Minutes to show it. 10 is about one cup.

export function start({ settings, send, whenButtonIsPressed }) {
  whenButtonIsPressed(() => {
    send('coffee-time');
    setTimeout(() => send('idle'), settings.minutes * 60 * 1000);
  });
}
```

The comment at the very top is what the page shows on the script's card:
the title, what it does, then one line for each setting, with its name in
`settings.json`, a label and a hint if you want one. Without it the page
shows the names from `settings.json`.

Add it to `settings.json` under `"scripts"`, here as
`"coffee": { "on": true, "minutes": 10 }`. Say how it looks under
`"events"`: `"coffee-time": { "face": "asleep", "label": "Coffee" }`, with no
`"seconds"`, because the script says when it ends. Then set a press of the
button to it.

`scripts/focus-timer.js` is the one to read first. `AGENTS.md` lists
everything a script gets, and is written so a coding agent can add one for
you.

Scripts that come with it:

| Script | What it does |
|---|---|
| `scripts/focus-timer.js` | A focus timer the button starts |
| `scripts/new-video.js` | Shows a face when a YouTube channel you like posts a new video |

To follow another channel, paste the link to it on the page, like
`https://www.youtube.com/@name`. In `settings.json` it is `"channelId"`,
which also takes `@name` or the channel's code that starts with UC.

## From another program

Anything that can run one command can tell the buddy what happened:

```
node bin/tictac-buddy.js send needs-you
```

or send one request from any language:

```
POST http://127.0.0.1:4747/event     {"event": "needs-you"}
```

Add `"text": "..."` to the request, or `--text "..."` to the command, to
show a line of text. Two come ready: `other-programs/claude-code/` and
`other-programs/opencode/`. Each has a README with the steps to connect it.

Each program with a line under `"otherPrograms"` in `settings.json` has a
switch under Other programs on the page. Both change the same thing:

```json
"otherPrograms": { "claude": { "on": false }, "opencode": { "on": true } }
```

Off takes away what that program shows at once, and ignores what it sends
until you switch it on again. The name is what the program sends as its
source, up to the first `:`, or its icon when it sends no source. A program
with no line here shows.

A script that needs a key or password gets it from `secrets.json`. It has
the same shape as `settings.json` and is laid over it, so the script reads
the key like any other setting. Git ignores `secrets.json`: your keys stay
on your computer even if you share the project.

## Commands

```
node bin/tictac-buddy.js start           start it and the preview
node bin/tictac-buddy.js send <event>    say that something happened, and hear whether it shows
node bin/tictac-buddy.js press           press the button (--held 2 to hold it)
node bin/tictac-buddy.js events          list the events it can show
node bin/tictac-buddy.js faces           list the faces
node bin/tictac-buddy.js icons           list the icons
node bin/tictac-buddy.js packs           list the face packs
node bin/tictac-buddy.js help            show this list
```

## The harness: change it without breaking it

```
node harness/check.js
```

One command that checks the whole project and tells you, or your coding
agent, exactly what is wrong and how to fix it. See `harness/README.md`.

## Tests

```
node --test
```

Tests need Node 20 or newer. Running tictac buddy needs Node 18.3 or newer.
