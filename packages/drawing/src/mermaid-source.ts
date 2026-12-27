// What the readers of Mermaid of every kind of diagram share: the lines of a text without their
// comments and directives, a position within one of them, and Mermaid's entity codes. It reads
// foreign text: every step goes forward, so that the time grows linearly with the input.

import { DiagramFormatError } from '@gravionlabs/cartouche-format';

// All patterns are sticky and cannot backtrack: each character fits one branch only.
const SPACE = /[ \t\f\v\u00a0\ufeff]*/y;

/** A position in one line of the source. */
export class Cursor {
  at = 0;

  constructor(
    readonly text: string,
    readonly line: number,
  ) {
    this.space();
  }

  space(): void {
    this.match(SPACE);
  }

  match(pattern: RegExp): RegExpExecArray | null {
    pattern.lastIndex = this.at;
    const found = pattern.exec(this.text);
    if (found) this.at = pattern.lastIndex;
    return found;
  }

  take(token: string): boolean {
    if (!this.text.startsWith(token, this.at)) return false;
    this.at += token.length;
    return true;
  }

  /** The word at the cursor if it is this one and no more of a name; spaces after it are skipped. */
  keyword(word: string): boolean {
    const end = this.at + word.length;
    if (!this.text.startsWith(word, this.at)) return false;
    if (end < this.text.length && !' \t\u00a0{"'.includes(this.text[end]!)) return false;
    this.at = end;
    this.space();
    return true;
  }

  rest(): string {
    const rest = this.text.slice(this.at).trim();
    this.at = this.text.length;
    return rest;
  }

  done(): boolean {
    this.space();
    return this.at >= this.text.length;
  }

  fail(problem: string, at = this.at): never {
    const column = at + 1;
    throw new DiagramFormatError(problem, [], {
      line: this.line,
      column,
      endLine: this.line,
      endColumn: column + 1,
    });
  }
}

/** Mermaid's entity codes, `#60;` and `#lt;`, back to their characters. */
export function decode(value: string): string {
  return value.replace(/#(\d{1,7}|amp|lt|gt|quot|apos|nbsp|colon|semi);/g, (all, code: string) => {
    const named: Record<string, string> = {
      amp: '&',
      lt: '<',
      gt: '>',
      quot: '"',
      apos: "'",
      nbsp: '\u00a0',
      colon: ':',
      semi: ';',
    };
    if (Object.hasOwn(named, code)) return named[code]!;
    const point = Number(code);
    return point <= 0x10ffff ? String.fromCodePoint(point) : all;
  });
}

export const clean = (raw: string): string => decode(raw.trim());

/** `List~List~int~~` → `List<List<int>>`: a `~` before a name opens, any other closes. */
export function generics(value: string): string {
  let depth = 0;
  return value.replace(/~/g, (tilde, at: number) => {
    const next = value[at + 1] ?? '';
    if (/[\p{L}\p{N}_]/u.test(next) && !(depth > 0 && value[at - 1] === '~')) {
      depth++;
      return '<';
    }
    if (depth === 0) return tilde;
    depth--;
    return '>';
  });
}

/** Ids that no element has yet; a number is added to one that is taken. */
export function ids(): (wanted: string) => string {
  const used = new Set<string>();
  const counts = new Map<string, number>();
  return (wanted) => {
    let result = wanted;
    let n = counts.get(wanted) ?? 1;
    while (used.has(result)) result = `${wanted}-${++n}`;
    counts.set(wanted, n);
    used.add(result);
    return result;
  };
}

/** The lines of a Mermaid text, read one after the other. */
export abstract class MermaidSource {
  protected readonly lines: string[];
  protected next = 0;
  /** No `}%%` is left in the lines to come. */
  private unclosed = false;
  /** The title of the diagram, as far as it is read. */
  protected title = '';

  constructor(text: string) {
    this.lines = text.replace(/^\ufeff/, '').split(/\r\n|\r|\n/);
  }

  /** Some setting of Mermaid was met, which is left out. */
  protected abstract settings(): void;

  /** The end of a statement, after which only a comment may stand on the line. */
  protected end(cursor: Cursor): void {
    if (!cursor.done() && !cursor.take('%%')) cursor.fail('Unexpected text');
  }

  /** The next line that says something; comments and empty lines are skipped. */
  protected line(): Cursor | undefined {
    while (this.next < this.lines.length) {
      const cursor = this.load();
      if (!cursor.done() && !cursor.take('%%')) return cursor;
    }
    return undefined;
  }

  /** The next line, which has to exist, without its directives. */
  protected load(): Cursor {
    this.blankDirectives(this.next);
    return new Cursor(this.lines[this.next]!, ++this.next);
  }

  /**
   * Mermaid takes `%%{init: …}%%` out of the text before it reads it, wherever it stands. Spaces in
   * its place keep the columns; what follows one of several lines is read as a line of its own.
   */
  private blankDirectives(index: number): void {
    const text = this.lines[index]!;
    let start = text.indexOf('%%{');
    if (start < 0) return;
    const parts: string[] = [];
    let from = 0;
    while (start >= 0) {
      parts.push(text.slice(from, start));
      const close = text.indexOf('}%%', start);
      if (close < 0) {
        const last = this.directiveEnd(index + 1);
        if (last === undefined) {
          // In a comment it is only text.
          if (/^\s*%%(?!\{)/.test(text)) return;
          return new Cursor(text, index + 1).fail('The "}%%" of the directive is missing', 0);
        }
        this.lines.fill('', index + 1, last);
        const end = this.lines[last]!.indexOf('}%%') + 3;
        this.lines[last] = ' '.repeat(end) + this.lines[last]!.slice(end);
        from = text.length;
        break;
      }
      from = close + 3;
      parts.push(' '.repeat(from - start));
      start = text.indexOf('%%{', from);
    }
    parts.push(text.slice(from));
    this.lines[index] = parts.join('');
    this.settings();
  }

  /** The first line from `index` on with a `}%%`. That there is none is searched for only once. */
  private directiveEnd(index: number): number | undefined {
    if (this.unclosed) return undefined;
    for (let at = index; at < this.lines.length; at++) {
      if (this.lines[at]!.includes('}%%')) return at;
    }
    this.unclosed = true;
    return undefined;
  }

  protected failAtEnd(problem: string): never {
    const last = this.lines.at(-1) ?? '';
    return new Cursor(last, this.lines.length).fail(problem, last.length);
  }

  /** Of the settings before the diagram only the title is kept; the others are noted. */
  protected frontmatter(first: Cursor): void {
    while (this.next < this.lines.length) {
      const line = this.lines[this.next++]!;
      if (line.trim() === '---') return;
      if (line.startsWith('title:')) {
        const title = line.slice('title:'.length).trim();
        const quoted = title.length > 1 && /^["']/.test(title) && title.endsWith(title[0]!);
        this.title = quoted ? title.slice(1, -1) : title;
      } else if (line.trim() && !line.trim().startsWith('#')) {
        this.settings();
      }
    }
    first.fail('The closing "---" is missing');
  }

  /** The text between `accDescr {` and `}`, on as many lines as it takes. */
  protected block(first: Cursor): string {
    const parts: string[] = [];
    let cursor = first;
    while (true) {
      const close = cursor.text.indexOf('}', cursor.at);
      if (close >= 0) {
        parts.push(cursor.text.slice(cursor.at, close));
        cursor.at = close + 1;
        this.end(cursor);
        return clean(parts.join('\n'));
      }
      parts.push(cursor.rest());
      if (this.next >= this.lines.length) this.failAtEnd('The "}" of "accDescr" is missing');
      cursor = this.load();
    }
  }
}

/**
 * The first word of a Mermaid text, which names the kind of diagram; empty when there is none or the
 * text cannot be read.
 */
export function mermaidKeyword(text: string): string {
  try {
    return new Keyword(text).read();
  } catch (error) {
    if (error instanceof DiagramFormatError) return '';
    throw error;
  }
}

class Keyword extends MermaidSource {
  protected settings(): void {}

  read(): string {
    let cursor = this.line();
    if (cursor && cursor.text.trim() === '---') {
      this.frontmatter(cursor);
      cursor = this.line();
    }
    // A comment of a sequence diagram.
    while (cursor?.text.startsWith('#', cursor.at)) cursor = this.line();
    return cursor?.match(/[\w-]+/y)?.[0] ?? '';
  }
}
