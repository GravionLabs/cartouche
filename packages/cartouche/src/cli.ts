#!/usr/bin/env node
// The command `cartouche`. Its output and exit codes are a promise to the scripts of users.

import { existsSync, globSync, readFileSync, statSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { lintDocument, type LocatedFinding } from './lint';

const USAGE = `Usage: cartouche lint [--format text|json] <files or globs>

Checks diagram files. Exit codes: 0 no errors, 1 errors, 2 wrong use.`;

/** A mistake in how the command was called, or a file it names that cannot be read. */
class UsageError extends Error {}

interface FileFinding extends LocatedFinding {
  readonly file: string;
}

function run(args: string[]): number {
  const { values, positionals } = parse(args);
  if (values.help) {
    console.log(USAGE);
    return 0;
  }

  const [command, ...patterns] = positionals;
  if (command === undefined) throw new UsageError('No command.');
  if (command !== 'lint') throw new UsageError(`Unknown command "${command}".`);
  const { format } = values;
  if (format !== 'text' && format !== 'json') {
    throw new UsageError(`Unknown format "${format}"; it is "text" or "json".`);
  }
  if (patterns.length === 0) throw new UsageError('No files.');

  // All files are read before the first line of output: a wrong use prints no findings.
  const findings: FileFinding[] = filesOf(patterns)
    .map((file) => ({ file, text: read(file) }))
    .flatMap(({ file, text }) => lintDocument(text).map((finding) => ({ file, ...finding })));

  if (format === 'json') {
    console.log(JSON.stringify({ findings }, undefined, 2));
  } else {
    for (const { file, line, column, severity, code, message } of findings) {
      console.log(`${file}:${line}:${column}: ${severity} ${code}: ${message}`);
    }
  }
  return findings.some(({ severity }) => severity === 'error') ? 1 : 0;
}

function parse(args: string[]) {
  try {
    return parseArgs({
      args,
      allowPositionals: true,
      options: {
        format: { type: 'string', default: 'text' },
        help: { type: 'boolean', short: 'h' },
      },
    });
  } catch (error) {
    throw new UsageError((error as Error).message);
  }
}

/** The files that the arguments name, each once. A path that exists is not read as a glob. */
function filesOf(patterns: readonly string[]): string[] {
  const files = patterns.flatMap((pattern) => {
    if (existsSync(pattern)) return [pattern];
    const matches = globSync(pattern, { exclude: ['**/node_modules/**'] })
      .filter(isFileOrUnreadable)
      .sort();
    if (matches.length === 0) throw new UsageError(`No file matches "${pattern}".`);
    return matches;
  });
  return [...new Set(files)];
}

/** False for a directory and the like. What cannot be stat-ed stays in: `read` reports it. */
function isFileOrUnreadable(path: string): boolean {
  try {
    return statSync(path).isFile();
  } catch {
    return true;
  }
}

function read(file: string): string {
  try {
    return readFileSync(file, 'utf8');
  } catch (error) {
    throw new UsageError(`Cannot read "${file}": ${(error as Error).message}`);
  }
}

try {
  // Not `process.exit`, which would cut off output that is still on its way into a pipe.
  process.exitCode = run(process.argv.slice(2));
} catch (error) {
  if (!(error instanceof UsageError)) throw error;
  console.error(`cartouche: ${error.message}\n\n${USAGE}`);
  process.exitCode = 2;
}
