#!/usr/bin/env node
// The command `cartouche`: what `command.ts` does, connected to the process.

import { run } from './command';

// Not `process.exit`, which would cut off output that is still on its way into a pipe.
process.exitCode = await run(process.argv.slice(2), {
  // The streams are read from `process` only when they are used.
  get stdin() {
    return process.stdin;
  },
  // Lines go through `console`, which lets a reader that closes the pipe pass.
  stdout: {
    print: (line) => console.log(line),
    write: (content) => void process.stdout.write(content),
  },
  stderr: { print: (line) => console.error(line) },
  get stdoutIsTerminal() {
    return process.stdout.isTTY === true;
  },
});
