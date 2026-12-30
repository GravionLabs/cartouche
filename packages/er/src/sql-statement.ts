// One statement of an SQL file, read word by word, and how the words of a file make statements.

import { DiagramFormatError, type SourceRange } from '@gravionlabs/cartouche-format';
import type { SqlSource, SqlWord } from './sql-source';

export interface Name {
  readonly value: string;
  readonly quoted: boolean;
}

export interface TableName {
  readonly schema?: Name | undefined;
  readonly name: Name;
}

/** A name as SQL tells two apart: a plain one without regard to case. */
export const comparedAs = ({ value, quoted }: Name): string =>
  quoted ? value : value.toLowerCase();

/** The words of one statement, without its `;`, read from left to right. */
export class Statement {
  private at = 0;

  constructor(
    private readonly words: readonly SqlWord[],
    /** Where the statement ends. */
    private readonly end: SourceRange,
  ) {}

  peek(ahead = 0): SqlWord | undefined {
    return this.words[this.at + ahead];
  }

  done(): boolean {
    return this.at >= this.words.length;
  }

  /** The word ahead in capitals, when it is one without quotes. */
  keyword(ahead = 0): string | undefined {
    const word = this.peek(ahead);
    return word?.kind === 'name' ? word.value.toUpperCase() : undefined;
  }

  is(sign: string, ahead = 0): boolean {
    const word = this.peek(ahead);
    return word?.kind === 'sign' && word.raw === sign;
  }

  next(): SqlWord {
    const word = this.words[this.at];
    if (!word) this.fail('The statement ends too early');
    this.at++;
    return word;
  }

  /** Takes these keywords, when all of them come next. */
  take(...keywords: string[]): boolean {
    if (!keywords.every((keyword, i) => this.keyword(i) === keyword)) return false;
    this.at += keywords.length;
    return true;
  }

  takeSign(sign: string): boolean {
    if (!this.is(sign)) return false;
    this.at++;
    return true;
  }

  expect(sign: string): void {
    if (!this.takeSign(sign)) this.fail(`A "${sign}" is expected here`);
  }

  /** Skips one word, or all from a `(` to its `)`. */
  skip(): void {
    if (!this.is('(')) {
      this.next();
      return;
    }
    let depth = 0;
    do {
      if (this.done()) this.fail('A ")" is missing');
      if (this.is('(')) depth++;
      else if (this.is(')')) depth--;
      this.at++;
    } while (depth > 0);
  }

  /** Skips a group in parentheses, which has to be there. */
  group(): void {
    if (!this.is('(')) this.fail('A "(" is expected here');
    this.skip();
  }

  name(): Name {
    const word = this.peek();
    if ((word?.kind !== 'name' && word?.kind !== 'quoted') || word.value === '') {
      this.fail('A name is expected here');
    }
    this.at++;
    return { value: word.value, quoted: word.kind === 'quoted' };
  }

  tableName(): TableName {
    let name = this.name();
    let schema: Name | undefined;
    while (this.takeSign('.')) {
      schema = name;
      name = this.name();
    }
    return { schema, name };
  }

  fail(problem: string): never {
    const word = this.peek();
    const range = word
      ? {
          line: word.line,
          column: word.column,
          endLine: word.line,
          endColumn: word.column + word.raw.length,
        }
      : this.end;
    throw new DiagramFormatError(problem, [], range);
  }
}

/** A `,` or `)` ends a column or a constraint of a table, as the end of the statement does. */
export const atElementEnd = (statement: Statement): boolean =>
  statement.done() || statement.is(',') || statement.is(')');

/**
 * The statements of the text, each ends at a `;` outside of parentheses and of a body, or at what
 * `DELIMITER` says.
 */
export function* statements({ words, end }: SqlSource): Generator<Statement> {
  let from = 0;
  let depth = 0;
  /** What the statement defines that may have a body with `;` in it. */
  let body: 'trigger' | 'routine' | undefined;
  /** How many `BEGIN` and `CASE` of a body are open. */
  let blocks = 0;
  for (let at = 0; at < words.length; at++) {
    const word = words[at]!;
    const keyword = word.kind === 'name' ? word.value.toUpperCase() : undefined;
    if (word.kind === 'end') {
      // Ends the statement whatever is open, such as the body of a trigger.
      yield new Statement(words.slice(from, at), {
        line: word.line,
        column: word.column,
        endLine: word.line,
        endColumn: word.column + word.raw.length,
      });
      from = at + 1;
      depth = 0;
      blocks = 0;
      body = undefined;
    } else if (word.raw === '(') depth++;
    else if (word.raw === ')') depth = Math.max(0, depth - 1);
    else if (word.raw === ';' && depth === 0 && blocks === 0) {
      yield new Statement(words.slice(from, at), {
        line: word.line,
        column: word.column,
        endLine: word.line,
        endColumn: word.column + 1,
      });
      from = at + 1;
      body = undefined;
    } else if (keyword !== undefined && words[from]!.value.toUpperCase() === 'CREATE') {
      // `CREATE OR REPLACE CONSTRAINT TRIGGER` is the longest way to the word that says what it is.
      if (at - from <= 4 && keyword === 'TRIGGER') body = 'trigger';
      else if (at - from <= 3 && (keyword === 'FUNCTION' || keyword === 'PROCEDURE')) {
        body = 'routine';
      } else if (
        keyword === 'BEGIN' &&
        (body === 'trigger' ||
          (body === 'routine' && words[at + 1]?.value.toUpperCase() === 'ATOMIC'))
      ) {
        blocks++;
      } else if (blocks > 0 && keyword === 'CASE') blocks++;
      else if (blocks > 0 && keyword === 'END') blocks--;
    }
  }
  if (from < words.length) yield new Statement(words.slice(from), end);
}
