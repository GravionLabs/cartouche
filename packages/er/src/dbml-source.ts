// The text of a DBML file cut into words, and a cursor that reads them. It reads foreign text: it
// walks through the text once, all patterns are sticky and cannot backtrack, and all it throws is a
// `DiagramFormatError` with a position.

import { DiagramFormatError, type SourceRange } from '@gravionlabs/cartouche-format';

export interface DbmlWord {
  /**
   * A `name` is a word without quotes, which may be a keyword or a number; a `quoted` one stands in
   * `"…"`, a `string` in `'…'` or `'''…'''`, an `expression` in backticks.
   */
  readonly kind: 'name' | 'quoted' | 'string' | 'expression' | 'sign';
  /** As written. */
  readonly raw: string;
  /** Without quotes and escapes. */
  readonly value: string;
  /** Whether space or a comment stands before it. */
  readonly spaced: boolean;
  readonly line: number;
  readonly column: number;
  /** The line it ends on; a multiline string ends below its start. */
  readonly endLine: number;
  readonly endColumn: number;
}

const BLANK = /[^\S\r\n]+/y;
const BREAK = /\r\n|\r|\n/y;
const BREAKS = /\r\n|\r|\n/g;
const LINE_COMMENT = /\/\/[^\r\n]*/y;
const NAME = /[\p{L}\p{M}\p{N}_]+/uy;
/** The block of settings that may start a file. */
const FRONT_MATTER_START = /---[ \t]*(?=\r|\n)/y;
const FRONT_MATTER_END = /^---[ \t]*$/gm;

/**
 * The words of `text`, without spaces and comments.
 *
 * @throws DiagramFormatError when a string, a name, an expression or a comment is not closed
 */
export function dbmlWords(text: string): DbmlReader {
  const source = text.replace(/^\ufeff/, '');
  const words: DbmlWord[] = [];
  let at = 0;
  let line = 1;
  let lineStart = 0;
  let spaced = false;
  let frontMatter = false;

  const match = (pattern: RegExp): string | undefined => {
    pattern.lastIndex = at;
    return pattern.exec(source)?.[0];
  };
  /** Goes to `to` and counts the lines on the way. */
  const advance = (to: number): void => {
    const passed = source.slice(at, to);
    BREAKS.lastIndex = 0;
    for (let found = BREAKS.exec(passed); found; found = BREAKS.exec(passed)) {
      line++;
      lineStart = at + found.index + found[0].length;
    }
    at = to;
  };
  const fail = (problem: string): never => {
    const column = at - lineStart + 1;
    throw new DiagramFormatError(problem, [], {
      line,
      column,
      endLine: line,
      endColumn: column + 1,
    });
  };
  const skip = (to: number): void => {
    advance(to);
    spaced = true;
  };
  const push = (kind: DbmlWord['kind'], to: number, value = source.slice(at, to)): void => {
    const start = { raw: source.slice(at, to), line, column: at - lineStart + 1 };
    advance(to);
    words.push({ kind, value, spaced, ...start, endLine: line, endColumn: at - lineStart + 1 });
    spaced = false;
  };

  /**
   * The position behind the closing `quote` from `from` on. A `\` takes the next character with it,
   * and only a multiline string or an expression may go over several lines.
   */
  const closing = (quote: string, from: number, lines: boolean): number => {
    for (let i = from; i < source.length; i++) {
      const c = source[i];
      if (c === '\\') i++;
      else if (source.startsWith(quote, i)) return i + quote.length;
      else if (!lines && (c === '\n' || c === '\r')) break;
    }
    return fail(
      quote === '`'
        ? 'The end of this expression is missing'
        : quote === '"'
          ? 'The closing quote of this name is missing'
          : 'The end of this string is missing',
    );
  };

  if (match(FRONT_MATTER_START) !== undefined) {
    FRONT_MATTER_END.lastIndex = 3;
    if (FRONT_MATTER_END.exec(source)) {
      frontMatter = true;
      skip(FRONT_MATTER_END.lastIndex);
    }
  }

  while (at < source.length) {
    const c = source[at]!;
    const space = match(BLANK) ?? match(BREAK) ?? match(LINE_COMMENT);
    if (space !== undefined) skip(at + space.length);
    else if (source.startsWith('/*', at)) {
      const end = source.indexOf('*/', at + 2);
      if (end < 0) fail('The end of this comment is missing');
      skip(end + 2);
    } else if (source.startsWith("'''", at)) {
      const to = closing("'''", at + 3, true);
      push('string', to, multiline(source.slice(at + 3, to - 3)));
    } else if (c === "'" || c === '"') {
      const to = closing(c, at + 1, false);
      push(c === '"' ? 'quoted' : 'string', to, unescaped(source.slice(at + 1, to - 1)));
    } else if (c === '`') {
      const to = closing(c, at + 1, true);
      push('expression', to, source.slice(at + 1, to - 1));
    } else if (source.startsWith('<>', at)) push('sign', at + 2);
    else {
      const name = match(NAME);
      if (name !== undefined) push('name', at + name.length);
      else push('sign', at + 1);
    }
  }
  const column = at - lineStart + 1;
  return new DbmlReader(words, { line, column, endLine: line, endColumn: column + 1 }, frontMatter);
}

const unescaped = (text: string): string => text.replace(/\\(['"\\])/g, '$1');

/**
 * The text of a `'''` string: without the indentation that all its lines have, without empty lines
 * around it, and with lines joined that end in a `\`.
 */
function multiline(text: string): string {
  const lines = text.split(/\r\n|\r|\n/);
  let from = 0;
  let to = lines.length;
  while (from < to && !lines[from]!.trim()) from++;
  while (to > from && !lines[to - 1]!.trim()) to--;
  const kept = lines.slice(from, to);
  const indent = kept.reduce(
    (least, line) => (line.trim() ? Math.min(least, line.length - line.trimStart().length) : least),
    Infinity,
  );
  return unescaped(
    kept
      .map((line) => line.slice(indent))
      .join('\n')
      .replace(/(?<!\\)\\\n/g, ''),
  );
}

/** The words of a file, read from left to right. */
export class DbmlReader {
  private at = 0;

  constructor(
    private readonly words: readonly DbmlWord[],
    /** Where the text ends. */
    private readonly end: SourceRange,
    /** Whether settings stood at the start of the file, which are left out. */
    readonly frontMatter: boolean,
  ) {}

  peek(ahead = 0): DbmlWord | undefined {
    return this.words[this.at + ahead];
  }

  done(): boolean {
    return this.at >= this.words.length;
  }

  /** The word ahead in small letters, when it is one without quotes. */
  keyword(ahead = 0): string | undefined {
    const word = this.peek(ahead);
    return word?.kind === 'name' ? word.value.toLowerCase() : undefined;
  }

  is(sign: string, ahead = 0): boolean {
    const word = this.peek(ahead);
    return word?.kind === 'sign' && word.raw === sign;
  }

  /** Whether the word ahead stands on the line on which the word before it ends. */
  sameLine(ahead = 0): boolean {
    const word = this.peek(ahead);
    return word !== undefined && word.line === this.words[this.at + ahead - 1]?.endLine;
  }

  next(): DbmlWord {
    const word = this.words[this.at];
    if (!word) this.fail('The file ends too early');
    this.at++;
    return word;
  }

  takeSign(sign: string): boolean {
    if (!this.is(sign)) return false;
    this.at++;
    return true;
  }

  expect(sign: string): void {
    if (!this.takeSign(sign)) this.fail(`A "${sign}" is expected here`);
  }

  /** A name, with or without quotes. */
  name(): DbmlWord {
    const word = this.peek();
    if ((word?.kind !== 'name' && word?.kind !== 'quoted') || word.value === '') {
      this.fail('A name is expected here');
    }
    this.at++;
    return word;
  }

  string(): string {
    if (this.peek()?.kind !== 'string') this.fail('A text in quotes is expected here');
    return this.next().value;
  }

  /** Skips one word, or all from a `(`, `[` or `{` to the sign that closes it. */
  skip(): void {
    let depth = 0;
    do {
      const word = this.words[this.at];
      if (!word) this.fail('A closing bracket is missing');
      if (word.kind === 'sign') {
        if (word.raw === '(' || word.raw === '[' || word.raw === '{') depth++;
        else if (word.raw === ')' || word.raw === ']' || word.raw === '}') depth--;
      }
      this.at++;
    } while (depth > 0);
  }

  /** Skips a block to its closing brace, with what stands before its opening one. */
  skipBlock(): void {
    while (!this.done() && !this.is('{')) this.skip();
    if (this.done()) this.fail('A "{" is expected here');
    this.skip();
  }

  /** Fails at `word`, or at the word ahead. */
  fail(problem: string, word = this.peek()): never {
    const range = word
      ? {
          line: word.line,
          column: word.column,
          endLine: word.endLine,
          endColumn: word.endColumn,
        }
      : this.end;
    throw new DiagramFormatError(problem, [], range);
  }
}
