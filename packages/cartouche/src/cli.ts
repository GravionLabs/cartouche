#!/usr/bin/env node
// The command `cartouche`. Its output and exit codes are a promise to the scripts of users.

import { existsSync, globSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { basename } from 'node:path';
import { parseArgs } from 'node:util';
import { DiagramFormatError, PNG_MAX_SIDE, PNG_SCALE } from '@gravionlabs/cartouche-format';
import { TARGETS, type Target } from './targets';
import { lintDocument, type LocatedFinding } from './lint';
import { RenderError } from './render-error';

const USAGE = `Usage: cartouche lint [--format text|json] <files or globs>
       cartouche export <file> --to svg|png|mermaid|md [--out <path>] [--theme light|dark] [--force]

lint checks diagram files. Exit codes: 0 no errors, 1 errors, 2 wrong use.
export writes one diagram to --out, without it to standard output. --theme is for svg and png.
A PNG has twice the size of the SVG, but at most ${PNG_MAX_SIDE} px per side; a reduced one is
reported on standard error. An existing file is replaced only with --force.
Exit codes: 0 written, 1 unreadable diagram or failed drawing, 2 wrong use.`;

/** The options each command takes. */
const OPTIONS = {
  lint: ['format'],
  export: ['to', 'out', 'theme', 'force'],
} as const;

/** A mistake in how the command was called, or a file it names that cannot be read. */
class UsageError extends Error {}

interface FileFinding extends LocatedFinding {
  readonly file: string;
}

async function run(args: string[]): Promise<number> {
  const { values, positionals } = parse(args);
  if (values.help) {
    console.log(USAGE);
    return 0;
  }

  const [command, ...rest] = positionals;
  if (command === undefined) throw new UsageError('No command.');
  if (command !== 'lint' && command !== 'export') {
    throw new UsageError(`Unknown command "${command}".`);
  }
  const allowed: readonly string[] = OPTIONS[command];
  const stray = Object.keys(values).find((name) => !allowed.includes(name));
  if (stray !== undefined) throw new UsageError(`"${command}" has no option "--${stray}".`);

  return command === 'lint' ? lint(rest, values) : exportFile(rest, values);
}

type Values = ReturnType<typeof parse>['values'];

function lint(patterns: readonly string[], { format = 'text' }: Values): number {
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
    for (const finding of findings) console.log(line(finding));
  }
  return findings.some(({ severity }) => severity === 'error') ? 1 : 0;
}

async function exportFile(files: readonly string[], values: Values): Promise<number> {
  const { to, theme, out, force = false } = values;
  const [file, ...more] = files;
  if (file === undefined) throw new UsageError('No file.');
  if (more.length > 0) throw new UsageError('"export" takes one file.');
  if (to === undefined) throw new UsageError('No --to.');
  if (!isTarget(to)) {
    throw new UsageError(`Unknown target "${to}"; it is one of ${TARGETS.join(', ')}.`);
  }
  if (theme !== undefined && theme !== 'light' && theme !== 'dark') {
    throw new UsageError(`Unknown theme "${theme}"; it is "light" or "dark".`);
  }
  if (to === 'png' && out === undefined && process.stdout.isTTY) {
    throw new UsageError('A PNG is not text; name a file with --out or pipe the output.');
  }
  // Before the work; the write below checks again.
  if (out !== undefined && !force && existsSync(out)) throw exists(out);

  const text = read(file);
  const baseName = basename(out ?? file).replace(/(\.uml)?\.[^.]*$/, '');
  let content: string | Uint8Array;
  let reducedTo: number | undefined;
  try {
    // Loaded here: `lint` has no use for the renderers of pictures.
    const { exportDocument } = await import('./export');
    ({ content, reducedTo } = await exportDocument(text, { to, theme, baseName }));
  } catch (error) {
    if (error instanceof RenderError) {
      console.error(`cartouche: ${error.message}`);
      return 1;
    }
    if (!(error instanceof DiagramFormatError)) throw error;
    // The same line as `lint` prints for it.
    for (const finding of lintDocument(text)) console.error(line({ file, ...finding }));
    return 1;
  }

  if (out === undefined) process.stdout.write(content);
  else write(out, content, force);
  // Not on standard output, which may carry the picture.
  if (reducedTo !== undefined) {
    console.error(
      `cartouche: The PNG is reduced to ${reducedTo.toFixed(2)} times the size of the SVG instead of ${PNG_SCALE}, to stay within ${PNG_MAX_SIDE} px per side.`,
    );
  }
  return 0;
}

const isTarget = (to: string): to is Target => (TARGETS as readonly string[]).includes(to);

const line = ({ file, line, column, severity, code, message }: FileFinding) =>
  `${file}:${line}:${column}: ${severity} ${code}: ${message}`;

const exists = (path: string) => new UsageError(`"${path}" exists; --force replaces it.`);

function write(path: string, content: string | Uint8Array, force: boolean): void {
  try {
    writeFileSync(path, content, { flag: force ? 'w' : 'wx' });
  } catch (error) {
    const { code, message } = error as NodeJS.ErrnoException;
    if (code === 'EEXIST') throw exists(path);
    throw new UsageError(`Cannot write "${path}": ${message}`);
  }
}

function parse(args: string[]) {
  try {
    return parseArgs({
      args,
      allowPositionals: true,
      options: {
        format: { type: 'string' },
        to: { type: 'string' },
        out: { type: 'string' },
        theme: { type: 'string' },
        force: { type: 'boolean' },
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
  process.exitCode = await run(process.argv.slice(2));
} catch (error) {
  if (!(error instanceof UsageError)) throw error;
  console.error(`cartouche: ${error.message}\n\n${USAGE}`);
  process.exitCode = 2;
}
