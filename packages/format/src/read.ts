// Copied and adapted from Ariadne (https://github.com/GravionLabs/ariadne):
// packages/core/src/diagram-yaml.ts at commit 58d8016414153d1d95d87b334252690f5e75b6d6.
// New here: the limit of the depth, and the checks for duplicate keys and for aliases that contain themselves.

import {
  type Document,
  Lexer,
  LineCounter,
  Parser,
  isAlias,
  isMap,
  isScalar,
  isSeq,
  parseDocument,
} from 'yaml';
import { DiagramFormatError, type SourceRange } from './errors';

/**
 * What the reader accepts, so that a huge or hostile text is refused with a message instead of
 * freezing or crashing its host (ADR 0002, rule 14). Far above any diagram a person draws.
 */
export const YAML_LIMITS = {
  /** The size of the text, in bytes of UTF-8. */
  maxBytes: 5_000_000,
  /** Mappings and lists inside one another, the outermost counted, aliases resolved. */
  maxDepth: 100,
  /**
   * A text with this many aliases (`*name`) or more is refused, as is one whose aliases expand to
   * more than this ("billion laughs").
   */
  maxAliases: 100,
} as const;

const TOO_DEEP = `The file is nested more than ${YAML_LIMITS.maxDepth} levels deep.`;

/**
 * The value of a YAML or JSON text: JSON is read as YAML 1.2, which contains it, with the same
 * limits and checks (ADR 0005). Every failure is a {@link DiagramFormatError}; one of the syntax or
 * of the keys has its line and column.
 */
export function readYaml(text: string): unknown {
  return parseYaml(text).value;
}

/** Like {@link readYaml}, with the syntax tree and the line counter for finding positions. */
export function parseYaml(text: string): {
  value: unknown;
  document: Document;
  lines: LineCounter;
} {
  checkSize(text);
  // Only for the messages: JSON and YAML are read the same way.
  const form = /^\s*[{[]/.test(text) ? 'JSON' : 'YAML';
  try {
    checkDepth(text);
    const lines = new LineCounter();
    const document = withoutStackTraces(() =>
      parseDocument(text, {
        lineCounter: lines,
        logLevel: 'error',
        resolveKnownTags: false,
        // The library would build a code frame from the whole line for every error: quadratic.
        prettyErrors: false,
        // The check of the library compares each key with all before it; `checkKeys` replaces it.
        uniqueKeys: false,
      }),
    );
    const problem = document.errors[0] ?? document.warnings[0];
    if (problem) {
      const [from, to] = problem.pos;
      const range = from < 0 ? undefined : rangeOf(lines, from, to);
      const where = range ? ` at line ${range.line}, column ${range.column}` : '';
      const reason = problem.message.split('\n')[0]!;
      throw new DiagramFormatError(`Not valid ${form}: ${reason}${where}`, [], range);
    }
    // `%YAML 1.1` switches to a schema with dates, bytes, sets and other words for true.
    const { version } = document.directives!.yaml;
    if (version !== '1.2') {
      throw new DiagramFormatError(`Not valid YAML: version ${version} is not read, only 1.2`);
    }
    checkNodes(document, lines, form);
    const value: unknown = document.toJS({ maxAliasCount: YAML_LIMITS.maxAliases });
    heightOf(value, 0, new Map(), new Set());
    return { value, document, lines };
  } catch (e) {
    if (e instanceof DiagramFormatError) throw e;
    // Whatever the parser throws, e.g. an alias without an anchor or too many aliases.
    throw new DiagramFormatError(`Not valid ${form}: ${(e as Error).message.split('\n')[0]}`);
  }
}

/**
 * The library keeps an `Error` for every mistake, millions in a hostile text, and their stack
 * traces exhaust the memory.
 */
function withoutStackTraces<T>(parse: () => T): T {
  const errors = Error as { stackTraceLimit?: number };
  const limit = errors.stackTraceLimit;
  errors.stackTraceLimit = 0;
  try {
    return parse();
  } finally {
    errors.stackTraceLimit = limit;
  }
}

export function rangeOf(lines: LineCounter, start: number, end: number): SourceRange {
  const from = lines.linePos(start);
  const to = lines.linePos(Math.max(start, end));
  return { line: from.line, column: from.col, endLine: to.line, endColumn: to.col };
}

function checkSize(text: string): void {
  // A UTF-16 unit is at most three bytes of UTF-8, so short texts need no counting.
  if (text.length * 3 <= YAML_LIMITS.maxBytes) return;
  const bytes = text.length > YAML_LIMITS.maxBytes ? text.length : utf8Length(text);
  if (bytes <= YAML_LIMITS.maxBytes) return;
  throw new DiagramFormatError(
    `The file is larger than ${YAML_LIMITS.maxBytes / 1_000_000} MB, the largest that Cartouche reads.`,
  );
}

/** `TextEncoder` is neither in the language nor needed just to count. */
function utf8Length(text: string): number {
  let bytes = 0;
  for (const character of text) {
    const code = character.codePointAt(0)!;
    bytes += code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4;
  }
  return bytes;
}

/**
 * Stops at the first collection that is too deep, before the whole text is built into a tree:
 * the composer recurses once per level, and millions of open brackets exhaust the memory.
 */
function checkDepth(text: string): void {
  const parser = new Parser();
  for (const lexeme of new Lexer().lex(text)) {
    // The tokens come out of a generator that only runs while it is read.
    Array.from(parser.next(lexeme));
    if (parser.stack.length <= YAML_LIMITS.maxDepth) continue;
    const depth = parser.stack.filter(
      ({ type }) => type === 'block-map' || type === 'block-seq' || type === 'flow-collection',
    ).length;
    if (depth > YAML_LIMITS.maxDepth) throw new DiagramFormatError(TOO_DEEP);
  }
}

/**
 * Keys are plain values, and no mapping has one twice: else a value would be dropped unseen.
 * And the aliases are counted: the library looks through the whole document for each of them,
 * and its own limit only counts the uses of one anchor.
 */
function checkNodes(document: Document, lines: LineCounter, form: string): void {
  const open: unknown[] = [document.contents];
  let aliases = 0;
  while (open.length > 0) {
    const node = open.pop();
    if (isAlias(node)) {
      aliases += 1;
      if (aliases >= YAML_LIMITS.maxAliases) {
        throw new DiagramFormatError('Not valid YAML: too many aliases (alias count)');
      }
    } else if (isSeq(node)) {
      for (const item of node.items) open.push(item);
    } else if (isMap(node)) {
      const seen = new Set<string>();
      for (const { key, value } of node.items) {
        const at =
          (isScalar(key) || isAlias(key) || isMap(key) || isSeq(key)) && key.range
            ? rangeOf(lines, key.range[0], key.range[1])
            : undefined;
        if (!isScalar(key)) {
          throw new DiagramFormatError(`Not valid ${form}: a key must be a plain value`, [], at);
        }
        // The name that `toJS` gives the property: a null key becomes the empty one.
        const plain: unknown = key.value ?? '';
        const name = String(plain);
        if (seen.has(name)) {
          const where = at ? ` at line ${at.line}, column ${at.column}` : '';
          throw new DiagramFormatError(
            `Not valid ${form}: the key "${name}" appears twice${where}`,
            [],
            at,
          );
        }
        seen.add(name);
        open.push(value);
      }
    }
  }
}

/**
 * The number of collections inside one another, after aliases: they can nest deeper than the text
 * does, and an alias inside its own anchor never ends. Shared values are measured once.
 */
function heightOf(
  value: unknown,
  above: number,
  known: Map<object, number>,
  path: Set<object>,
): number {
  if (typeof value !== 'object' || value === null) return 0;
  if (path.has(value)) {
    throw new DiagramFormatError('Not valid YAML: an alias refers to a value that contains it');
  }
  let height = known.get(value);
  if (height === undefined) {
    if (above >= YAML_LIMITS.maxDepth) throw new DiagramFormatError(TOO_DEEP);
    path.add(value);
    height = 1;
    for (const child of Object.values(value)) {
      height = Math.max(height, 1 + heightOf(child, above + 1, known, path));
    }
    path.delete(value);
    known.set(value, height);
  }
  if (above + height > YAML_LIMITS.maxDepth) throw new DiagramFormatError(TOO_DEEP);
  return height;
}
