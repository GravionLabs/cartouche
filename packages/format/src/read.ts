// Copied and adapted from Ariadne (https://github.com/GravionLabs/ariadne):
// packages/core/src/diagram-yaml.ts at commit 58d8016414153d1d95d87b334252690f5e75b6d6.
// New here: the limit of the depth, and the checks for duplicate keys and for aliases that contain themselves.

import {
  type CST,
  Composer,
  type Document,
  Lexer,
  LineCounter,
  Parser,
  YAMLParseError,
  isAlias,
  isMap,
  isScalar,
  isSeq,
  visit,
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

/** What the last read of a text found, so that its host does not parse it a second time. */
interface Read {
  readonly text: string;
  /** Unset for a text that was refused. */
  tree?: YamlTree;
  /** Unset for a text that was refused before its end. */
  commented?: boolean;
}

/** The syntax tree of a text that was read and the line counter for finding positions. */
export interface YamlTree {
  readonly document: Document;
  readonly lines: LineCounter;
}

let last: Read | undefined;

/**
 * The tree of a text, `null` for one that cannot be read. The last text read is not parsed again;
 * its tree is shared, so it is only for looking at.
 */
export function treeOf(text: string): YamlTree | null {
  if (last?.text !== text) {
    try {
      parseYaml(text);
    } catch {
      return null;
    }
  }
  return last?.tree ?? null;
}

/** Whether the last text read has a comment; `undefined` for any other text. */
export function commentedAsRead(text: string): boolean | undefined {
  return last?.text === text ? last.commented : undefined;
}

/**
 * The value of a YAML or JSON text: JSON is read as YAML 1.2, which contains it, with the same
 * limits and checks (ADR 0005). Every failure is a {@link DiagramFormatError}; one of the syntax or
 * of the keys has its line and column.
 */
export function readYaml(text: string): unknown {
  return parseYaml(text).value;
}

/** Like {@link readYaml}, with the syntax tree and the line counter for finding positions. */
export function parseYaml(text: string): YamlTree & { value: unknown } {
  const read: Read = { text };
  last = read;
  checkSize(text);
  // Only for the messages: JSON and YAML are read the same way.
  const form = /^\s*[{[]/.test(text) ? 'JSON' : 'YAML';
  try {
    const lines = new LineCounter();
    const document = withoutOverhead(() => compose(text, lines, read));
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
    const value = valueOf(document, lines);
    heightOf(value, 0, new Map(), new Set());
    read.tree = { document, lines };
    return { value, document, lines };
  } catch (e) {
    if (e instanceof DiagramFormatError) throw e;
    // Whatever the parser throws, e.g. an alias without an anchor or too many aliases.
    throw new DiagramFormatError(`Not valid ${form}: ${(e as Error).message.split('\n')[0]}`);
  }
}

/**
 * Runs the parser of the library without two of its costs:
 *
 * - It keeps an `Error` for every mistake, millions in a hostile text, and their stack traces
 *   exhaust the memory.
 * - In Node, it asks `process.env` for a debug switch at every word of the text, which takes a
 *   quarter of the time of a large one. A plain object answers meanwhile; nothing else runs.
 */
function withoutOverhead<T>(parse: () => T): T {
  const errors = Error as { stackTraceLimit?: number };
  const limit = errors.stackTraceLimit;
  const host = (globalThis as { process?: { env: object } }).process;
  const env = host?.env;
  errors.stackTraceLimit = 0;
  if (host) host.env = {};
  try {
    return parse();
  } finally {
    errors.stackTraceLimit = limit;
    if (host) host.env = env!;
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

/** The size of a text in bytes. `TextEncoder` is neither in the language nor needed just to count. */
export function utf8Length(text: string): number {
  let bytes = 0;
  for (const character of text) {
    const code = character.codePointAt(0)!;
    bytes += code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4;
  }
  return bytes;
}

/** What the lexer puts before the text of a scalar; `CST.SCALAR` would add 1 kB to the viewer. */
const SCALAR_MARK = '\x1f';

/** Whether a word of the lexer starts a comment; after the mark of a scalar comes its text. */
export function marksComment(previous: string, lexeme: string): boolean {
  return previous !== SCALAR_MARK && lexeme.startsWith('#');
}

/**
 * The first document of a text, in one pass over it: what `parseDocument` of the library does, and
 * on the way the check of the depth and the search for a comment.
 *
 * It stops at the first collection that is too deep, before that is built into a tree: the composer
 * recurses once per level, and millions of open brackets exhaust the memory. It composes a document
 * only after the parser has all of it, so every level is checked before.
 */
function compose(text: string, lines: LineCounter, read: Read): Document {
  const parser = new Parser(lines.addNewLine);
  const composer = new Composer({
    logLevel: 'error',
    resolveKnownTags: false,
    // The library would build a code frame from the whole line for every error: quadratic.
    prettyErrors: false,
    // The check of the library compares each key with all before it; `checkKeys` replaces it.
    uniqueKeys: false,
  });
  let first: Document | undefined;
  let second: Document | undefined;
  const keep = (documents: Iterable<Document>) => {
    for (const document of documents) {
      if (!first) first = document;
      else second ??= document;
    }
  };
  // After a second document the rest is only checked: no more of them are built.
  const take = (tokens: Iterable<CST.Token>) => {
    for (const token of tokens) if (!second) keep(composer.next(token));
  };

  let commented = false;
  let previous = '';
  lines.addNewLine(0);
  for (const lexeme of new Lexer().lex(text)) {
    if (marksComment(previous, lexeme)) commented = true;
    previous = lexeme;
    // The tokens come out of a generator that only runs while it is read.
    take(parser.next(lexeme));
    if (parser.stack.length <= YAML_LIMITS.maxDepth) continue;
    const depth = parser.stack.filter(
      ({ type }) => type === 'block-map' || type === 'block-seq' || type === 'flow-collection',
    ).length;
    if (depth > YAML_LIMITS.maxDepth) throw new DiagramFormatError(TOO_DEEP);
  }
  read.commented = commented;
  take(parser.end());
  if (!second) keep(composer.end(true, text.length));
  // `end` was told to make a document of a text that has none.
  const document = first!;
  if (second) {
    const [from, to] = second.range!;
    document.errors.push(
      new YAMLParseError(
        [from, to],
        'MULTIPLE_DOCS',
        'Source contains multiple documents; please use YAML.parseAllDocuments()',
      ),
    );
  }
  return document;
}

/** Only for a message: finding the position of every key takes long. */
function rangeOfNode(lines: LineCounter, node: unknown): SourceRange | undefined {
  return (isScalar(node) || isAlias(node) || isMap(node) || isSeq(node)) && node.range
    ? rangeOf(lines, node.range[0], node.range[1])
    : undefined;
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
    // Most nodes are plain values, and there is nothing to check in them.
    if (isScalar(node)) continue;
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
        if (!isScalar(key)) {
          const message = `Not valid ${form}: a key must be a plain value`;
          throw new DiagramFormatError(message, [], rangeOfNode(lines, key));
        }
        // The name that `toJS` gives the property: a null key becomes the empty one.
        const plain: unknown = key.value ?? '';
        const name = String(plain);
        if (seen.has(name)) {
          const at = rangeOfNode(lines, key);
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

/** The library names no place for an alias whose anchor does not stand before it. */
function valueOf(document: Document, lines: LineCounter): unknown {
  try {
    return document.toJS({ maxAliasCount: YAML_LIMITS.maxAliases });
  } catch (e) {
    let unknown: unknown;
    visit(document, {
      Alias(_, alias) {
        if (alias.resolve(document)) return undefined;
        unknown = alias;
        return visit.BREAK;
      },
    });
    const range = rangeOfNode(lines, unknown);
    if (!range) throw e;
    const reason = (e as Error).message.split('\n')[0];
    throw new DiagramFormatError(`Not valid YAML: ${reason}`, [], range);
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
