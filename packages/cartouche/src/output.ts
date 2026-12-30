// What the commands of `cartouche` share: the streams they have, a wrong use, and how a file is written.

import { existsSync, writeFileSync } from 'node:fs';

/** A mistake in how the command was called, or a file it names that cannot be read. */
export class UsageError extends Error {}

/** What the command has of the process that runs it. */
export interface CommandIO {
  readonly stdin: AsyncIterable<string | Uint8Array>;
  readonly stdout: {
    /** One line of words. */
    print(line: string): void;
    /** The content of a written file, as it is. */
    write(content: string | Uint8Array): void;
  };
  readonly stderr: { print(line: string): void };
  readonly stdoutIsTerminal: boolean;
}

/** What can be told about the output before the work; the write checks again. */
export function checkOutput(
  to: string,
  out: string | undefined,
  force: boolean,
  io: CommandIO,
): void {
  if (to === 'png' && out === undefined && io.stdoutIsTerminal) {
    throw new UsageError('A PNG is not text; name a file with --out or pipe the output.');
  }
  if (out !== undefined && !force && existsSync(out)) throw exists(out);
}

/** A YAML file never gets a name for JSON, not even with --force (ADR 0005). */
export function checkJsonName(out: string | undefined): void {
  if (out !== undefined && /\.json$/i.test(out)) {
    throw new UsageError(
      `"${out}" is a name for JSON; YAML is named *.uml.yaml, *.er.yaml, *.c4.yaml, *.mindmap.yaml, *.flow.yaml or *.dfd.yaml.`,
    );
  }
}

export const exists = (path: string) => new UsageError(`"${path}" exists; --force replaces it.`);

export function write(path: string, content: string | Uint8Array, force: boolean): void {
  try {
    writeFileSync(path, content, { flag: force ? 'w' : 'wx' });
  } catch (error) {
    const { code, message } = error as NodeJS.ErrnoException;
    if (code === 'EEXIST') throw exists(path);
    throw new UsageError(`Cannot write "${path}": ${message}`);
  }
}
