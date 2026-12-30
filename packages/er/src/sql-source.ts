// The text of an SQL file cut into words. It reads foreign text: it walks through the text once, all
// patterns are sticky and cannot backtrack, and all it throws is a `DiagramFormatError` with a
// position.

import { DiagramFormatError, type SourceRange } from '@gravionlabs/cartouche-format';

export interface SqlWord {
  /** A `name` is a word without quotes, which may be a keyword; a `quoted` one is always a name. */
  readonly kind: 'name' | 'quoted' | 'string' | 'number' | 'sign';
  /** As written. */
  readonly raw: string;
  /** Without the quotes of a quoted name. */
  readonly value: string;
  /** Whether space or a comment stands before it. */
  readonly spaced: boolean;
  readonly line: number;
  readonly column: number;
}

export interface SqlSource {
  readonly words: readonly SqlWord[];
  /** Where the text ends. */
  readonly end: SourceRange;
}

const SPACE = /\s+/y;
const LINE_COMMENT = /--[^\r\n]*/y;
const COMMENT_MARK = /\/\*|\*\//g;
const NAME = /[\p{L}_][\p{L}\p{M}\p{N}_$]*/uy;
const NUMBER = /\d[\p{L}\p{N}_.]*/uy;
const DOLLAR_QUOTE = /\$(?:[\p{L}_][\p{L}\p{M}\p{N}_]*)?\$/uy;
/** What makes a `[` a sign of an array and not the start of a name. */
const ARRAY_AHEAD = /\[\s*[\]['"]/y;
const SUBSCRIPT_AHEAD = /\[\s*\d+\s*\]/y;
const BREAK = /\r\n|\r|\n/g;
const LINE = /[^\r\n]*/y;
/** The line that ends the rows of a `COPY … FROM stdin`. */
const END_OF_DATA = /^\\\.[ \t]*$/gm;

const range = (line: number, column: number): SourceRange => ({
  line,
  column,
  endLine: line,
  endColumn: column + 1,
});

/** Whether these words ask for the rows that follow in the same text. */
function asksForData(words: readonly string[]): boolean {
  return words.some(
    (word, i) => word.toUpperCase() === 'FROM' && words[i + 1]?.toUpperCase() === 'STDIN',
  );
}

/**
 * The words of `text`, without spaces and comments, the rows of a
 * `COPY … FROM stdin` and the lines of `psql` that start with a `\`.
 *
 * @throws DiagramFormatError when a string, a quoted name or a comment is not closed
 */
export function sqlWords(text: string): SqlSource {
  const source = text.replace(/^\ufeff/, '');
  const words: SqlWord[] = [];
  let at = 0;
  let spaced = false;
  let line = 1;
  let lineStart = 0;
  /** As PostgreSQL has it; SQLite does not nest comments. */
  let nested = true;
  /** How many words the statements before this one have. */
  let statementStart = 0;

  const match = (pattern: RegExp): string | undefined => {
    pattern.lastIndex = at;
    return pattern.exec(source)?.[0];
  };
  /** Goes to `to` and counts the lines on the way. */
  const advance = (to: number): void => {
    const passed = source.slice(at, to);
    BREAK.lastIndex = 0;
    for (let found = BREAK.exec(passed); found; found = BREAK.exec(passed)) {
      // A `\r\n` that is cut in two counts once.
      if (found[0] === '\r' && source[at + found.index + 1] === '\n') continue;
      line++;
      lineStart = at + found.index + found[0].length;
    }
    at = to;
  };
  const fail = (problem: string): never => {
    throw new DiagramFormatError(problem, [], range(line, at - lineStart + 1));
  };
  const skip = (to: number): void => {
    advance(to);
    spaced = true;
  };
  const push = (kind: SqlWord['kind'], to: number, value = source.slice(at, to)): void => {
    const column = at - lineStart + 1;
    words.push({ kind, raw: source.slice(at, to), value, spaced, line, column });
    spaced = false;
    advance(to);
  };

  /** Where the comment at the position ends. */
  const commentEnd = (): number => {
    let depth = 0;
    let first: number | undefined;
    COMMENT_MARK.lastIndex = at;
    for (let found = COMMENT_MARK.exec(source); found; found = COMMENT_MARK.exec(source)) {
      if (found[0] === '/*') {
        if (depth === 0 || nested) depth++;
      } else {
        first ??= COMMENT_MARK.lastIndex;
        if (--depth === 0) return COMMENT_MARK.lastIndex;
      }
    }
    if (first === undefined) return fail('The end of this comment is missing');
    // Not nested after all, here and in the rest of the text, which is so read only once more.
    nested = false;
    return first;
  };

  /** The position behind the closing quote; a doubled quote stands for itself. */
  const closing = (quote: string, from: number, escapes: boolean): number => {
    for (let i = from; i < source.length; i++) {
      const c = source[i];
      if (escapes && c === '\\') i++;
      else if (c === quote) {
        if (source[i + 1] !== quote) return i + 1;
        i++;
      }
    }
    return fail(
      quote === "'"
        ? 'The end of this string is missing'
        : 'The closing quote of this name is missing',
    );
  };

  const arraySign = (): boolean => {
    const before = words.at(-1);
    if (match(ARRAY_AHEAD) !== undefined) return true;
    if (before?.kind === 'name' && before.value.toUpperCase() === 'ARRAY') return true;
    if (spaced || !before || match(SUBSCRIPT_AHEAD) === undefined) return false;
    return before.kind === 'name' || before.raw === ']';
  };

  /** Skips all up to the line `\.`, or to the end of the text. */
  const skipData = (): void => {
    END_OF_DATA.lastIndex = at;
    skip(END_OF_DATA.exec(source) ? END_OF_DATA.lastIndex : source.length);
  };

  /** Skips a command of `psql`, with the rows that its `\copy … from stdin` asks for. */
  const psql = (): void => {
    const command = match(LINE)!;
    skip(at + command.length);
    // `psql` also takes `stdin;` and `stdin(format csv)`.
    const [first, ...rest] = command.split(/[\s;(]+/);
    if (first!.toLowerCase() === '\\copy' && asksForData(rest)) {
      skipData();
    }
  };

  /** A `;` ends a statement; the rows after a `COPY … FROM stdin` are no SQL. */
  const semicolon = (): void => {
    push('sign', at + 1);
    const first = words[statementStart];
    const copies = first?.kind === 'name' && first.value.toUpperCase() === 'COPY';
    if (copies && asksForData(words.slice(statementStart).map(({ value }) => value))) skipData();
    statementStart = words.length;
  };

  while (at < source.length) {
    const c = source[at]!;
    const space = match(SPACE) ?? match(LINE_COMMENT);
    if (space !== undefined) skip(at + space.length);
    else if (source.startsWith('/*', at)) skip(commentEnd());
    else if (c === '\\' && words.at(-1)?.line !== line) psql();
    else if (c === ';') semicolon();
    else if (c === "'") {
      const before = words.at(-1);
      const escapes = !spaced && before?.kind === 'name' && before.value.toUpperCase() === 'E';
      push('string', closing(c, at + 1, escapes));
    } else if (c === '"' || c === '`' || (c === '[' && !arraySign())) {
      const quote = c === '[' ? ']' : c;
      const to = closing(quote, at + 1, false);
      push('quoted', to, source.slice(at + 1, to - 1).replaceAll(quote + quote, quote));
    } else if (c === '$') {
      const tag = match(DOLLAR_QUOTE);
      if (tag === undefined) push('sign', at + 1);
      else {
        const close = source.indexOf(tag, at + tag.length);
        if (close < 0) fail('The end of this dollar quote is missing');
        push('string', close + tag.length);
      }
    } else {
      const name = match(NAME);
      const number = name === undefined ? match(NUMBER) : undefined;
      if (name !== undefined) push('name', at + name.length);
      else if (number !== undefined) push('number', at + number.length);
      else push('sign', at + 1);
    }
  }
  return { words, end: range(line, at - lineStart + 1) };
}
