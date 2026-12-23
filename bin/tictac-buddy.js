#!/usr/bin/env node
const major = Number(process.versions.node.split('.')[0]);
const minor = Number(process.versions.node.split('.')[1]);
if (major < 18 || (major === 18 && minor < 3)) {
  console.error(`Tictac buddy needs Node 18.3 or newer. You have ${process.versions.node}.\nGet the current one from https://nodejs.org and try again.`);
  process.exit(1);
}
const { runCommand } = await import('../src/commands.js');
process.exit(await runCommand(process.argv.slice(2)));
