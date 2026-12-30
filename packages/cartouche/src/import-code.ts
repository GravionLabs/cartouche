// `cartouche import`: reads files and folders of source code and writes the class diagram of their types.
// What the diagram holds is decided in `@gravionlabs/cartouche-code` (ADR 0993).

import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { basename, extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  CODE_LIMITS,
  type CodeFile,
  type CodeWarning,
  createParser,
  findSources,
  type FolderEntry,
  importCode,
  type LoadParser,
  TooManyTypesError,
} from '@gravionlabs/cartouche-code';
import { serializeClassDiagram } from '@gravionlabs/cartouche-uml';
import { checkJsonName, checkOutput, type CommandIO, UsageError, write } from './output';

export interface ImportValues {
  readonly out?: string | undefined;
  readonly name?: string | undefined;
  readonly 'max-types'?: string | undefined;
  readonly 'public-only'?: boolean | undefined;
  readonly 'without-members'?: boolean | undefined;
  readonly dependencies?: boolean | undefined;
  readonly force?: boolean | undefined;
}

export async function importCommand(
  inputs: readonly string[],
  values: ImportValues,
  io: CommandIO,
): Promise<number> {
  const { out, name, 'max-types': maxTypes, dependencies = false, force = false } = values;
  const publicOnly = values['public-only'] ?? false;
  const withoutMembers = values['without-members'] ?? false;
  if (inputs.length === 0) throw new UsageError('No files or folders.');
  const limit = maxTypes === undefined ? CODE_LIMITS.maxTypes : typeLimitOf(maxTypes);
  if (name === '') throw new UsageError('--name is empty.');
  checkJsonName(out);
  checkOutput('yaml', out, force, io);

  const { files, warnings } = await readSources(inputs);
  const options = {
    name: name ?? nameOfInput(inputs[0]!),
    maxTypes: limit,
    publicOnly,
    withoutMembers,
    dependencies,
  };
  let imported;
  try {
    imported = await importCode(files, options, loadParser);
  } catch (error) {
    if (!(error instanceof TooManyTypesError)) throw error;
    report(warnings, io);
    io.stderr.print(`cartouche: ${error.message} --max-types <n> raises it.`);
    return 1;
  }
  report([...warnings, ...imported.warnings], io);
  if (imported.diagram.classes.length === 0) {
    const what = publicOnly ? 'public type' : 'type';
    io.stderr.print(`cartouche: No ${what} was found; nothing is written.`);
    return 1;
  }
  const yaml = serializeClassDiagram(imported.diagram);
  if (out === undefined) io.stdout.write(yaml);
  else write(out, yaml, force);
  return 0;
}

/** `--max-types`: a whole number from 1, written in digits only. */
function typeLimitOf(value: string): number {
  const number = Number(value);
  if (!/^[1-9][0-9]*$/.test(value) || !Number.isSafeInteger(number)) {
    throw new UsageError(`"--max-types" is a whole number from 1, not "${value}".`);
  }
  return number;
}

/** The name of a folder, or of a file without its ending. */
function nameOfInput(input: string): string {
  const path = resolve(input);
  const name = basename(path, statSync(path).isDirectory() ? '' : extname(path));
  // The root of a drive has no name.
  return name || 'Code';
}

/** A warning is one line, also for a path or a name in it that has a line break. */
function report(warnings: readonly CodeWarning[], io: CommandIO): void {
  for (const { path, line, message } of warnings) {
    io.stderr.print(`${path}:${line}: ${message}`.replaceAll(/[\r\n]+/g, ' '));
  }
}

/** A path as it is written in the output: with `/` on every system, without one at its end. */
const slashed = (path: string): string =>
  path
    .split(sep)
    .join('/')
    .replace(/(?<=[^:/])\/+$/, '');

const inFolder = (folder: string, name: string): string =>
  folder === '.' ? name : `${folder.replace(/\/$/, '')}/${name}`;

async function listFolder(folder: string): Promise<FolderEntry[]> {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const symbolicLink = entry.isSymbolicLink();
    const directory = entry.isDirectory();
    // A pipe, a socket and the like have nothing to read.
    if (!symbolicLink && !directory && !entry.isFile()) return [];
    const { name } = entry;
    return [{ name, path: inFolder(folder, name), directory, symbolicLink }];
  });
}

/** The files that are named and those of the folders, each once, with their content. */
async function readSources(
  inputs: readonly string[],
): Promise<{ files: CodeFile[]; warnings: CodeWarning[] }> {
  const named: string[] = [];
  const folders: string[] = [];
  for (const input of inputs) {
    try {
      (statSync(input).isDirectory() ? folders : named).push(slashed(input));
    } catch (error) {
      throw cannotRead(input, error);
    }
  }
  let found;
  try {
    found = await findSources(folders, listFolder);
  } catch (error) {
    throw cannotRead((error as NodeJS.ErrnoException).path ?? folders.join(', '), error);
  }

  // One file once, however its path is written; a file that is named comes first.
  const paths = new Map<string, string>();
  for (const path of [...named, ...found.paths]) {
    if (!paths.has(resolve(path))) paths.set(resolve(path), path);
  }
  const files: CodeFile[] = [];
  const warnings = [...found.warnings];
  for (const path of paths.values()) {
    try {
      files.push({ path, content: readFileSync(path, 'utf8') });
    } catch (error) {
      if (named.includes(path)) throw cannotRead(path, error);
      warnings.push({ path, line: 1, message: 'The file is left out: it cannot be read' });
    }
  }
  return { files, warnings };
}

const cannotRead = (path: string, error: unknown) =>
  new UsageError(`Cannot read "${path}": ${(error as Error).message}`);

/** The grammar lies beside the built command; run from the sources, it is that of the dev dependency. */
const loadParser: LoadParser = ({ grammar }) => {
  const beside = fileURLToPath(new URL(`./${grammar}`, import.meta.url));
  const path = existsSync(beside)
    ? beside
    : createRequire(import.meta.url).resolve(`tree-sitter-c-sharp/${grammar}`);
  return createParser({ grammar: readFileSync(path) });
};
