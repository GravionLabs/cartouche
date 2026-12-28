// `run` from the source, with the streams of a test instead of those of a process.

import { Readable } from 'node:stream';
import { run } from '../src/command';

export interface Call {
  /** Where the command runs, as relative paths of its arguments are read from there. */
  readonly cwd: string;
  readonly input?: string;
  readonly terminal?: boolean;
}

export async function call(args: string[], { cwd, input = '', terminal = false }: Call) {
  let stdout = '';
  let stderr = '';
  const before = process.cwd();
  process.chdir(cwd);
  try {
    const status = await run(args, {
      stdin: Readable.from([input]),
      stdout: {
        print: (line) => (stdout += `${line}\n`),
        write: (content) => (stdout += Buffer.from(content).toString()),
      },
      stderr: { print: (line) => (stderr += `${line}\n`) },
      stdoutIsTerminal: terminal,
    });
    return { status, stdout, stderr };
  } finally {
    process.chdir(before);
  }
}
