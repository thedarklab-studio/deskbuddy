# The harness

This folder is a safety net for anyone who changes tictac buddy, and above all
for a coding agent that changes it for you.

It is one command:

```
node harness/check.js
```

It looks at the whole project and answers one question: is it still sound?
If not, it says where the problem is, how to fix it and why the rule
exists. A coding agent can read that and repair its own mistake.

Nothing in the program needs this folder. Delete `harness/` and tictac buddy
runs exactly the same. It only watches.

## What it catches

Run `node harness/check.js --rules` for the full list with reasons.

| Rule | The mistake it stops |
|---|---|
| core-names-no-tool-or-service | Code for one tool (Claude Code, YouTube, ...) leaking into the core (`src/` and `bin/`, with the folders inside them) |
| core-imports-only-itself-and-node | Adding a package to install, or tying the core to a script |
| core-files-stay-small | One file growing until nobody can read it |
| faces-load-and-fit-on-screen | A face that is blank, broken, cut off by the text line or the icon, or only in one pack. Where a face fits is measured with the program's own drawing code, so it stays right if the layout changes |
| icons-load | A broken icon file |
| settings-are-sound | Anything wrong in settings.json: a face, icon or pack that is not there, a misspelled option, a deleted standard event, a script with no file or a file that is not listed, a script that sends an event that is not there, a button set to a script that does not exist |
| device-core-stays-inside | The device core (`src/device/core/`) reaching for a timer, the time, a file or the console by itself, which its tests on a pretend clock and pretend ports could not control |
| only-run-tictac-buddy-uses-device-adapters | A real serial port, file or clock used anywhere but `src/run-tictac-buddy.js`, which joins the adapters to the rest |
| tests-were-not-removed | "Fixing" a failing test by deleting it |
| harness-is-unchanged | Changing the harness itself, the list of expected tests included |
| existing-tests-are-unchanged | Rewriting an old test so broken code passes, while keeping its name |
| server-stays-on-this-computer | Opening tictac buddy to the network, where anyone on the same wifi could see it and send it events |
| keys-stay-in-secrets | A key, token or password anywhere but secrets.json, which git ignores |
| starts-and-rests-on-idle | A tictac buddy that does not start, will not stop, looks busy when nothing has happened, or has a script that breaks when it is used. It runs the program for a few seconds in a copy of the project and uses it: every script on, the button pressed, an event sent, a minute passed, the internet off, the clock at 10:00 and running fast |
| the tests | Anything that changes how the program behaves |

## The other tools here

| File | What it does |
|---|---|
| `show-face.js` | Prints a face as text, so an agent with no browser can see what it drew: `node harness/show-face.js robot working` |
| `run-tictac-buddy-apart.cjs` | Loaded into tictac buddy while the check runs it: a spare port, no internet, and a set clock that runs fast. Tictac buddy itself is not changed |
| `install-git-hook.js` | Makes git run the check before every commit, so broken work cannot be committed |
| `tests/` | Proof that each rule works: every test breaks a copy of the project on purpose and checks the right rule catches it |

## How the rules are ordered

The strongest protection is code that makes the mistake impossible. Next
is a check that catches it, which is this folder. Written advice
(`AGENTS.md`) is the weakest, because an agent can skip it. So whenever an
agent makes a new kind of mistake, the fix is a new rule here, not another
paragraph of advice.

## Add a rule

1. Copy a file in `rules/` and give it the next number.
2. Fill in `id`, `says`, `why`, and `check({ root })`, which returns a list
   of `{ where, problem, fix }`. An empty list means all is well.
3. Add a test in `tests/` that makes the mistake in a copy of the project
   and checks your rule catches it.

A rule that runs tictac buddy itself also sets `runsTictacBuddy: true`. It then
waits until the rules before it pass, because a broken file would only stop
tictac buddy from starting and report the same problem twice.

## Letting a test go (a person, on purpose)

Run `node harness/check.js --accept-current-tests` in a terminal. It lists
the tests that would no longer be required and asks you to type yes. It
refuses to run without a person at the keyboard, so a coding agent cannot
use it. Then commit `harness/expected-tests.json`: until you do, the check
fails on purpose, because the harness differs from the last commit.

## What it cannot do

It cannot stop someone who changes the harness and commits that change
on purpose; that shows in the git history. It turns "silently
broken" into "the check says exactly what is wrong", which is the part a
beginner and a cheap coding agent both need.
