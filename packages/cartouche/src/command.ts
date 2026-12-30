// What the command `cartouche` does with its arguments; `cli.ts` connects it to the process. Its output
// and exit codes are a promise to the scripts of users.

import { existsSync, globSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { text as readStream } from 'node:stream/consumers';
import { parseArgs } from 'node:util';
import {
  DiagramFormatError,
  PNG_MAX_SCALE,
  PNG_MAX_SIDE,
  PNG_MIN_SCALE,
  type SvgOptions,
} from '@gravionlabs/cartouche-format';
import { diffDocuments, DiffError, type DiffInput, diffLines, drawDocumentDiff } from './diff';
import { baseNameOf, FORMS, TARGETS } from './targets';
import type { Exported } from './export';
import { lintDocument, type LocatedFinding } from './lint';
import { linkedFilesBeside } from './linked-files';
import { checkJsonName, checkOutput, type CommandIO, exists, UsageError, write } from './output';
import type { Reduction } from './png';
import { RenderError } from './render-error';

const USAGE = `Usage: cartouche lint [--format text|json|github] [--max-warnings <n>] <files or globs>
       cartouche export <file> --to svg|png|mermaid|plantuml|md|json [--out <path>] [--theme light|dark|auto]
                        [--scale <n>] [--background none] [--force]
       cartouche export <files or globs> --to svg|png|mermaid|plantuml|md|json --out-dir <folder> [--name <pattern>]
                        [--theme light|dark|auto] [--scale <n>] [--background none] [--force]
       cartouche export <file> --to svg|mermaid|plantuml|md|json --out <path> --check [--theme light|dark|auto]
                        [--background none]
       cartouche export <files or globs> --to svg|mermaid|plantuml|md|json --out-dir <folder> --check [--name <pattern>]
                        [--theme light|dark|auto] [--background none]
       cartouche convert <file> --to yaml|json [--out <path>] [--force]
       cartouche import <files or folders> [--out <path>] [--name <text>] [--max-types <n>] [--public-only]
                        [--without-members] [--dependencies] [--force]
       cartouche diff <old> <new> [--format text|json] [--positions] [--exit-zero]
       cartouche diff <old> <new> --to svg|png [--out <path>] [--theme light|dark|auto] [--force] [--exit-zero]
       cartouche --version

A diagram file is YAML or JSON: a class, sequence, state, activity, component, use case or
deployment diagram (*.uml.yaml, *.uml.json), an entity-relationship diagram (*.er.yaml, *.er.json), a C4
context or container diagram (*.c4.yaml, *.c4.json), a mind map (*.mindmap.yaml, *.mindmap.json), a
flowchart (*.flow.yaml, *.flow.json) or a data flow diagram (*.dfd.yaml, *.dfd.json).
"-" as the file of lint, export or convert reads the diagram from standard input, as YAML or JSON only; a
Mermaid, PlantUML, SQL or DBML text or a Compose file needs a file name. Findings name it <stdin>. "export - --to md"
needs --out, which names the picture of the page. A file that is named "-" is given as ./-.
convert also reads a Mermaid class, sequence, state or entity-relationship diagram, mind map or
flowchart (*.mmd, *.mermaid, or the one Mermaid block of a *.md file), and a PlantUML class or
sequence diagram (*.puml, *.plantuml), and the CREATE TABLE statements of an SQL file of PostgreSQL,
SQLite, MySQL or MariaDB (*.sql) and a DBML file (*.dbml) as an entity-relationship diagram; what it leaves out is named on
standard error. It reads a Docker Compose
file (a name that ends in compose.yaml or compose.yml, or is like compose.dev.yml, without a field "kind" at its top) into a deployment
diagram: services, images, dependencies, networks, named volumes with their paths in the container and
published ports, no other values.
import reads C# files and writes one class diagram in YAML, to --out or to standard output, with
namespaces as packages, fields and properties as attributes, and methods. Bases become inheritances and
realizations, a field or property of a type of the diagram an association; --dependencies adds one to each
type that only methods use. --public-only leaves out types and members that are not public,
--without-members attributes and methods, but no relation. A folder is read with everything below it, without bin/, obj/, node_modules/,
folders with a leading dot, *.g.cs, *.Designer.cs and symbolic links; a file that is named is always
read. --name sets the name of the diagram, else it is that of the first folder or file. More than 200
types are no diagram; --max-types raises the limit. What is not read is named on standard error, one
line each, "path:line: message". --force is as for export; --out takes no name for JSON.
Exit codes: 0 written, 1 no type or too many types, 2 wrong use.
lint checks diagram files, and whether the file that a reference of a sequence diagram names is there and
a sequence diagram too; not for standard input. Exit codes: 0 no errors, 1 errors, 2 wrong use.
--max-warnings <n> also exits 1 when the files have more than n warnings in all; infos do not count. Without it
warnings do not change the exit code. The option takes a whole number from 0.
--format github prints each finding as a workflow command, which GitHub Actions shows as an annotation
at its line; run it in the root of the repository, so that the paths of the files fit.
export writes one diagram to --out, without it to standard output. --theme is for svg and png.
--theme auto, for svg only, writes one picture with the colors of both themes: it is dark where the
system of the reader asks for dark, and light everywhere else.
--background none, also for svg and png only, leaves the background of the theme out, so that the
picture is transparent; the theme still sets the colors of the drawing.
plantuml is for class, sequence, state, activity, component, use case, deployment,
entity-relationship, C4 and data flow diagrams, mind maps and flowcharts.
With --out-dir it writes each diagram of the files and globs directly into that folder, which it
makes when it is missing; the folders of the inputs are not kept. A file is named after its diagram
and ends as the target does. --name sets the name before the ending: {name} is the name of the
diagram, {theme} is light, dark or auto as --theme says; without it the pattern is {name}. Two diagrams
that would get the same file name, or a file that exists without --force, write nothing. A diagram
that cannot be read or drawn is reported, the others are written, and the exit code is 1.
With --check export writes nothing and compares each export with the file it would write, as text;
CRLF and LF count as the same. It names each file that is missing or differs. It needs --out or
--out-dir, does not go with --force, and refuses png, whose bytes are not known to be the same on
every system. Files of the folder that no diagram gives are not looked at.
Exit codes: 0 up to date, 1 a missing or differing file or an unreadable diagram, 2 wrong use.
convert writes one diagram in the other form; comments of a YAML file are not kept.
A PNG has twice the size of the SVG, or the size that --scale asks for (a number from ${PNG_MIN_SCALE}
to ${PNG_MAX_SCALE}), but at most ${PNG_MAX_SIDE} px per side; a reduced one is reported on standard error.
An existing file is replaced only with --force, a YAML file never by JSON and a JSON file never by YAML.
Exit codes: 0 written, 1 unreadable diagram or failed drawing, 2 wrong use.
diff says what changed between two diagrams of one kind; "-" reads one of them from standard input.
It compares class, sequence, state, activity, component, use case, deployment, entity-relationship and
C4 diagrams, mind maps, flowcharts and data flow diagrams.
Changed positions are counted, with --positions listed.
With --to it draws the new diagram with what was added, removed and changed marked; --out, --theme
and --force are as for export.
Exit codes: 0 no difference, 1 a difference (0 with --exit-zero), 2 error.`;

/** The options each command takes. */
const OPTIONS = {
  lint: ['format', 'max-warnings'],
  export: ['to', 'out', 'out-dir', 'name', 'theme', 'scale', 'background', 'force', 'check'],
  convert: ['to', 'out', 'force'],
  import: ['out', 'name', 'max-types', 'public-only', 'without-members', 'dependencies', 'force'],
  diff: ['format', 'positions', 'exit-zero', 'to', 'out', 'theme', 'force'],
} as const;

/** The argument that stands for standard input, and what a finding calls it. */
const STDIN = '-';
const nameOf = (file: string): string => (file === STDIN ? '<stdin>' : file);

interface FileFinding extends LocatedFinding {
  readonly file: string;
}

export type { CommandIO } from './output';

/** Runs `cartouche` with the arguments after its name and returns the exit code. */
export async function run(args: string[], io: CommandIO): Promise<number> {
  try {
    return await dispatch(args, io);
  } catch (error) {
    if (!(error instanceof UsageError)) throw error;
    io.stderr.print(`cartouche: ${error.message}\n\n${USAGE}`);
    return 2;
  }
}

async function dispatch(args: string[], io: CommandIO): Promise<number> {
  const { values, positionals } = parse(args);
  if (values.help) {
    io.stdout.print(USAGE);
    return 0;
  }
  if (values.version) {
    io.stdout.print(ownVersion());
    return 0;
  }

  const [command, ...rest] = positionals;
  if (command === undefined) throw new UsageError('No command.');
  if (!isOneOf(Object.keys(OPTIONS) as (keyof typeof OPTIONS)[], command)) {
    throw new UsageError(`Unknown command "${command}".`);
  }
  const allowed: readonly string[] = OPTIONS[command];
  const stray = Object.keys(values).find((name) => !allowed.includes(name));
  if (stray !== undefined) throw new UsageError(`"${command}" has no option "--${stray}".`);

  if (command === 'lint') return lint(rest, values, io);
  if (command === 'diff') return diff(rest, values, io);
  if (command === 'import') {
    // Loaded here: only `import` reads code, and only it needs the parser.
    const { importCommand } = await import('./import-code');
    return importCommand(rest, values, io);
  }
  if (values['out-dir'] !== undefined) return exportInto(values['out-dir'], rest, values, io);
  if (values.name !== undefined) throw new UsageError('"--name" needs --out-dir.');
  return writeDocument(command, rest, values, io);
}

type Values = ReturnType<typeof parse>['values'];

/** The version of the installed package, which lies above `dist/`; a release writes it there. */
function ownVersion(): string {
  const manifest = readFileSync(new URL('../package.json', import.meta.url), 'utf8');
  return (JSON.parse(manifest) as { version: string }).version;
}

async function lint(
  patterns: readonly string[],
  { format = 'text', 'max-warnings': maxWarnings }: Values,
  io: CommandIO,
): Promise<number> {
  if (format !== 'text' && format !== 'json' && format !== 'github') {
    throw new UsageError(`Unknown format "${format}"; it is "text", "json" or "github".`);
  }
  const allowed = maxWarnings === undefined ? undefined : wholeNumberOf(maxWarnings);
  if (patterns.length === 0) throw new UsageError('No files.');

  // All files are read before the first line of output: a wrong use prints no findings.
  const inputs: { file: string; text: string }[] = [];
  for (const file of filesOf(patterns)) {
    inputs.push({ file, text: await readInput(file, io) });
  }
  const findings: FileFinding[] = inputs.flatMap(({ file, text }) => {
    // Standard input has no folder to look from.
    const look = file === STDIN ? undefined : linkedFilesBeside(file);
    return lintDocument(text, undefined, look).map((finding) => ({
      file: nameOf(file),
      ...finding,
    }));
  });

  if (format === 'json') {
    io.stdout.print(JSON.stringify({ findings }, undefined, 2));
  } else {
    const print = format === 'github' ? annotation : line;
    for (const finding of findings) io.stdout.print(print(finding));
  }
  // Infos never count; the warnings of all files do.
  const warnings = findings.filter(({ severity }) => severity === 'warning').length;
  if (allowed !== undefined && warnings > allowed) {
    io.stderr.print(
      `cartouche: ${warnings} ${warnings === 1 ? 'warning' : 'warnings'}, ${allowed} allowed.`,
    );
  }
  const failed =
    findings.some(({ severity }) => severity === 'error') ||
    (allowed !== undefined && warnings > allowed);
  return failed ? 1 : 0;
}

/** `--max-warnings`: a whole number from 0, written in digits only. */
function wholeNumberOf(value: string): number {
  const number = Number(value);
  if (!/^(0|[1-9][0-9]*)$/.test(value) || !Number.isSafeInteger(number)) {
    throw new UsageError(`"--max-warnings" is a whole number from 0, not "${value}".`);
  }
  return number;
}

async function diff(files: readonly string[], values: Values, io: CommandIO): Promise<number> {
  const { to, format = 'text', positions = false, 'exit-zero': exitZero = false } = values;
  if (format !== 'text' && format !== 'json') {
    throw new UsageError(`Unknown format "${format}"; it is "text" or "json".`);
  }
  // Words and picture have options of their own.
  const stray = (
    to === undefined ? (['out', 'theme', 'force'] as const) : (['format', 'positions'] as const)
  ).find((name) => values[name] !== undefined);
  if (stray !== undefined) {
    throw new UsageError(
      to === undefined ? `"--${stray}" needs --to.` : `"--${stray}" does not go with --to.`,
    );
  }
  const [before, after, ...more] = files;
  if (before === undefined || after === undefined || more.length > 0) {
    throw new UsageError('"diff" takes two files.');
  }
  if (before === STDIN && after === STDIN) {
    throw new UsageError('Only one file can be read from standard input.');
  }
  const load = async (file: string): Promise<DiffInput> => ({
    file,
    text: await readInput(file, io),
  });

  try {
    if (to !== undefined)
      return await drawDiff(
        to,
        values,
        () => load(before),
        () => load(after),
        io,
      );
    const result = diffDocuments(await load(before), await load(after), { positions });
    if (format === 'json') io.stdout.print(JSON.stringify(result, undefined, 2));
    else for (const text of diffLines(result, positions)) io.stdout.print(text);
    const differs = result.changes.length > 0 || result.positionsChanged > 0;
    return differs && !exitZero ? 1 : 0;
  } catch (error) {
    if (error instanceof DiffError) io.stderr.print(error.message);
    else if (error instanceof RenderError) io.stderr.print(`cartouche: ${error.message}`);
    else throw error;
    return 2;
  }
}

/** The picture of a comparison; the exit code is that of the words. */
async function drawDiff(
  to: string,
  values: Values,
  before: () => Promise<DiffInput>,
  after: () => Promise<DiffInput>,
  io: CommandIO,
): Promise<number> {
  const { out, force = false, 'exit-zero': exitZero = false } = values;
  if (to !== 'svg' && to !== 'png') {
    throw new UsageError(`Unknown target "${to}"; it is one of svg, png.`);
  }
  const theme = themeOf(values.theme, to);
  checkOutput(to, out, force, io);

  const { svg, differs } = drawDocumentDiff(await before(), await after(), { theme });
  let content: string | Uint8Array = svg;
  let reduced: Reduction | undefined;
  if (to === 'png') {
    // Loaded here: only a PNG has a use for the renderer.
    const { renderPng } = await import('./png');
    ({ content, reduced } = await renderPng(svg));
  }
  emit(content, out, force, reduced, io);
  return differs && !exitZero ? 1 : 0;
}

/** `--background` of `export`, whose only value leaves it out of the pictures. */
function backgroundOf(background: string | undefined, to: string): 'none' | undefined {
  if (background === undefined) return undefined;
  if (background !== 'none') {
    throw new UsageError(`Unknown background "${background}"; it is "none".`);
  }
  if (to !== 'svg' && to !== 'png') throw new UsageError('"--background" is for svg and png.');
  return background;
}

function themeOf(theme: string | undefined, to: string): SvgOptions['theme'] {
  if (theme !== undefined && theme !== 'light' && theme !== 'dark' && theme !== 'auto') {
    throw new UsageError(`Unknown theme "${theme}"; it is "light", "dark" or "auto".`);
  }
  if (theme === 'auto' && to === 'png') {
    throw new UsageError(
      '"--theme auto" is not for png, whose colors cannot follow the reader; it is "light" or "dark".',
    );
  }
  return theme;
}

function emit(
  content: string | Uint8Array,
  out: string | undefined,
  force: boolean,
  reduced: Reduction | undefined,
  io: CommandIO,
): void {
  if (out === undefined) io.stdout.write(content);
  else write(out, content, force);
  if (reduced !== undefined) reportReduced(reduced, 'The PNG', io);
}

/** Not on standard output, which may carry the picture. */
function reportReduced({ to, asked }: Reduction, what: string, io: CommandIO): void {
  io.stderr.print(
    `cartouche: ${what} is reduced to ${to.toFixed(2)} times the size of the SVG instead of ${asked}, to stay within ${PNG_MAX_SIDE} px per side.`,
  );
}

/** The `--scale` of a PNG, or `undefined` when it is not given. */
function scaleOf(scale: string | undefined, to: string): number | undefined {
  if (scale === undefined) return undefined;
  if (to !== 'png') throw new UsageError(`"--scale" does not go with --to ${to}; it is for png.`);
  const value = Number(scale);
  if (scale.trim() === '' || !(value >= PNG_MIN_SCALE && value <= PNG_MAX_SCALE)) {
    throw new UsageError(
      `"--scale ${scale}" is not a number from ${PNG_MIN_SCALE} to ${PNG_MAX_SCALE}.`,
    );
  }
  return value;
}

/** `export` and `convert` without `--out-dir`: one file in, one output. */
async function writeDocument(
  command: 'export' | 'convert',
  files: readonly string[],
  values: Values,
  io: CommandIO,
): Promise<number> {
  const { to, theme, out, force = false, check = false } = values;
  const [file, ...more] = files;
  if (file === undefined) throw new UsageError('No file.');
  if (more.length > 0) {
    const hint = command === 'export' ? ' --out-dir writes several diagrams into a folder.' : '';
    throw new UsageError(`"${command}" takes one file.${hint}`);
  }
  checkTarget(to, command === 'convert' ? FORMS : TARGETS);
  const scale = scaleOf(values.scale, to);
  if (check) {
    checkCheck(to, values);
    if (out === undefined) throw new UsageError('"--check" needs --out or --out-dir.');
  }
  const checkedTheme = themeOf(theme, to);
  const background = backgroundOf(values.background, to);
  // Not even with --force: the file that is kept does not change its form (ADR 0005).
  if (out !== undefined && to === 'json' && /\.ya?ml$/i.test(out)) {
    throw new UsageError(
      `"${out}" is a name for YAML; JSON is named *.uml.json, *.er.json, *.c4.json, *.mindmap.json, *.flow.json or *.dfd.json.`,
    );
  }
  if (to === 'yaml') checkJsonName(out);
  // There is no name of an input to take it from.
  if (to === 'md' && file === STDIN && out === undefined) {
    throw new UsageError('"--to md" of standard input needs --out, which names its picture.');
  }
  // --check reads the output instead of writing it.
  if (!check) checkOutput(to, out, force, io);

  let text = await readInput(file, io);
  const baseName = baseNameOf(basename(out ?? file));
  let content: string | Uint8Array;
  let reduced: Reduction | undefined;
  if (command === 'convert') {
    const { importDocument, importProblem, isImported } = await import('./import');
    if (isImported(file, text)) {
      try {
        const imported = await importDocument(basename(file), text);
        for (const note of imported.notes) io.stderr.print(`cartouche: ${note}`);
        text = imported.yaml;
      } catch (error) {
        if (!(error instanceof DiagramFormatError)) throw error;
        io.stderr.print(importProblem(file, error.message, error.range));
        return 1;
      }
    }
  }
  try {
    // Loaded here: `lint` has no use for the renderers of pictures.
    const { exportDocument } = await import('./export');
    ({ content, reduced } = await exportDocument(text, {
      to,
      theme: checkedTheme,
      background,
      baseName,
      scale,
    }));
  } catch (error) {
    reportFailure(io, error, file, text);
    return 1;
  }

  if (check && out !== undefined) return compare([{ path: out, content }], io) ? 0 : 1;
  emit(content, out, force, reduced, io);
  return 0;
}

/** `export --out-dir`: every diagram of the files and globs, each into a file of the folder. */
async function exportInto(
  folder: string,
  patterns: readonly string[],
  values: Values,
  io: CommandIO,
): Promise<number> {
  const { to, out, name: pattern = '{name}', force = false, check = false } = values;
  if (out !== undefined) throw new UsageError('"--out" does not go with --out-dir.');
  if (folder === '') throw new UsageError('--out-dir names no folder.');
  if (patterns.length === 0) throw new UsageError('No file.');
  checkTarget(to, TARGETS);
  const scale = scaleOf(values.scale, to);
  if (check) checkCheck(to, values);
  const theme = themeOf(values.theme, to);
  const background = backgroundOf(values.background, to);
  checkPattern(pattern);
  if (patterns.includes(STDIN)) {
    throw new UsageError('Standard input has no name for a file of --out-dir.');
  }
  // One diagram once, however its path is written.
  const files = [...new Map(filesOf(patterns).map((file) => [resolve(file), file])).values()];

  // All is read and drawn before the first file is written: a wrong use writes nothing.
  const inputs: { file: string; text: string }[] = [];
  for (const file of files) inputs.push({ file, text: await readInput(file, io) });
  const { exportDocument } = await import('./export');
  const outputs = new Map<string, Exported & { file: string; path: string }>();
  let failed = false;
  for (const { file, text } of inputs) {
    const placeholders = { name: baseNameOf(basename(file)), theme: theme ?? 'light' };
    const baseName = pattern.replace(
      PLACEHOLDER,
      (_, key: keyof typeof placeholders) => placeholders[key],
    );
    let exported: Exported;
    try {
      exported = await exportDocument(text, { to, theme, background, baseName, scale });
    } catch (error) {
      reportFailure(io, error, file, text, true);
      failed = true;
      continue;
    }
    const target = `${baseName}${exported.ending}`;
    // Where the file system does not tell upper from lower case, these are one file.
    const key = process.platform === 'linux' ? target : target.toLowerCase();
    const other = outputs.get(key);
    if (other) {
      throw new UsageError(`"${other.file}" and "${file}" would both be written to "${target}".`);
    }
    outputs.set(key, { ...exported, file, path: join(folder, target) });
  }

  if (check) return compare([...outputs.values()], io) && !failed ? 0 : 1;

  const taken = [...outputs.values()].find(({ path }) => !force && existsSync(path));
  if (taken) throw exists(taken.path);
  if (outputs.size > 0) {
    try {
      mkdirSync(folder, { recursive: true });
    } catch (error) {
      throw new UsageError(`Cannot write "${folder}": ${(error as Error).message}`);
    }
  }
  for (const { content, reduced, path } of outputs.values()) {
    write(path, content, force);
    if (reduced !== undefined) reportReduced(reduced, `"${path}"`, io);
  }
  return failed ? 1 : 0;
}

/** What does not go with `--check`. */
function checkCheck(to: string, { force }: Values): void {
  if (force) throw new UsageError('"--force" does not go with --check.');
  if (to === 'png') {
    throw new UsageError(
      '"--check" does not compare PNG: its bytes are not known to be the same on every system. Check the SVG instead.',
    );
  }
}

/**
 * Names on standard output each file that is missing or differs from its export, and says whether all
 * are up to date. A checkout may end lines in CRLF, which is no change of the picture.
 */
function compare(
  outputs: readonly { path: string; content: string | Uint8Array }[],
  io: CommandIO,
): boolean {
  // All files are read before the first line of output: a wrong use prints no result.
  const results = outputs.flatMap(({ path, content }) => {
    let current: string;
    try {
      current = readFileSync(path, 'utf8');
    } catch (error) {
      const { code, message } = error as NodeJS.ErrnoException;
      if (code === 'ENOENT') return [`${path}: missing`];
      throw new UsageError(`Cannot read "${path}": ${message}`);
    }
    // PNG, the one export that is not text, is refused before.
    const expected = content as string;
    return unixLines(current) === unixLines(expected) ? [] : [`${path}: differs`];
  });
  for (const result of results) io.stdout.print(result);
  return results.length === 0;
}

const unixLines = (text: string): string => text.replaceAll('\r\n', '\n');

const PLACEHOLDER = /\{(name|theme)\}/g;

function checkPattern(pattern: string): void {
  if (pattern === '') throw new UsageError('--name is empty.');
  if (/[/\\]/.test(pattern)) {
    throw new UsageError(`"--name ${pattern}" has a path separator; --out-dir names the folder.`);
  }
  if (/[{}]/.test(pattern.replace(PLACEHOLDER, ''))) {
    throw new UsageError(
      `"--name ${pattern}" has an unknown placeholder; there are {name} and {theme}.`,
    );
  }
}

function checkTarget<T extends string>(
  to: string | undefined,
  targets: readonly T[],
): asserts to is T {
  if (to === undefined) throw new UsageError('No --to.');
  if (!isOneOf(targets, to)) {
    throw new UsageError(`Unknown target "${to}"; it is one of ${targets.join(', ')}.`);
  }
}

/**
 * Reports a diagram that cannot be read or drawn; other errors are thrown on. Among several files,
 * a failed drawing names its own.
 */
function reportFailure(
  io: CommandIO,
  error: unknown,
  file: string,
  text: string,
  several = false,
): void {
  if (error instanceof RenderError) {
    io.stderr.print(`cartouche: ${several ? `${file}: ` : ''}${error.message}`);
    return;
  }
  if (!(error instanceof DiagramFormatError)) throw error;
  // The same line as `lint` prints for it.
  for (const finding of lintDocument(text)) {
    io.stderr.print(line({ file: nameOf(file), ...finding }));
  }
}

const isOneOf = <T extends string>(allowed: readonly T[], value: string): value is T =>
  (allowed as readonly string[]).includes(value);

const line = ({ file, line, column, severity, code, message }: FileFinding) =>
  `${file}:${line}:${column}: ${severity} ${code}: ${message}`;

/** The workflow command of GitHub Actions for each severity. */
const COMMANDS = { error: 'error', warning: 'warning', info: 'notice' } as const;

/** A finding as a workflow command, which GitHub Actions shows at its line. */
const annotation = ({ file, line, column, severity, code, message }: FileFinding) =>
  `::${COMMANDS[severity]} file=${escapeProperty(file)},line=${line},col=${column},title=${escapeProperty(code)}::${escapeData(message)}`;

/** A message of a workflow command is one line, and `%` starts an escape. */
const escapeData = (value: string): string =>
  value.replaceAll('%', '%25').replaceAll('\r', '%0D').replaceAll('\n', '%0A');

/** In a property, `:` and `,` would also end the value. */
const escapeProperty = (value: string): string =>
  escapeData(value).replaceAll(':', '%3A').replaceAll(',', '%2C');

function parse(args: string[]) {
  try {
    return parseArgs({
      args,
      allowPositionals: true,
      options: {
        format: { type: 'string' },
        'max-warnings': { type: 'string' },
        to: { type: 'string' },
        out: { type: 'string' },
        'out-dir': { type: 'string' },
        name: { type: 'string' },
        'max-types': { type: 'string' },
        theme: { type: 'string' },
        scale: { type: 'string' },
        background: { type: 'string' },
        'public-only': { type: 'boolean' },
        'without-members': { type: 'boolean' },
        dependencies: { type: 'boolean' },
        force: { type: 'boolean' },
        check: { type: 'boolean' },
        positions: { type: 'boolean' },
        'exit-zero': { type: 'boolean' },
        help: { type: 'boolean', short: 'h' },
        version: { type: 'boolean' },
      },
    });
  } catch (error) {
    throw new UsageError((error as Error).message);
  }
}

/**
 * The files that the arguments name, each once; `-` is standard input. A path that exists is not read
 * as a glob.
 */
function filesOf(patterns: readonly string[]): string[] {
  const files = patterns.flatMap((pattern) => {
    if (pattern === STDIN || existsSync(pattern)) return [pattern];
    const matches = globSync(pattern, { exclude: ['**/node_modules/**'] })
      .filter(isFileOrUnreadable)
      .sort()
      // A file that a glob finds is never standard input.
      .map((match) => (match === STDIN ? `./${match}` : match));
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

/** The text of a file, or of standard input for `-`. */
async function readInput(file: string, io: CommandIO): Promise<string> {
  try {
    return file === STDIN ? await readStream(io.stdin) : readFileSync(file, 'utf8');
  } catch (error) {
    throw new UsageError(`Cannot read "${nameOf(file)}": ${(error as Error).message}`);
  }
}
