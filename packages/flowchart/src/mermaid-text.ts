// The Mermaid text of a flowchart as one cursor: a text, a line and a chain of nodes may each run
// over several lines. Comment lines are taken out before, as Mermaid does, and an error still has
// its place in the source. And the texts in it: with or without quotes, or as Markdown.

import { withoutEmphasis } from '@gravionlabs/cartouche-drawing/mermaid-emphasis';
import { clean, Cursor } from '@gravionlabs/cartouche-drawing/mermaid-source';

/** One line that is read, with its number in the source. */
export interface SourceLine {
  readonly text: string;
  readonly line: number;
}

/** All white space, line breaks too. */
export const BLANK = /\s*/y;
/** White space within a line. */
export const SPACES = /[^\S\n]*/y;

export class TextCursor extends Cursor {
  constructor(private readonly source: readonly SourceLine[]) {
    super(singleQuoted(source.map(({ text }) => text).join('\n')), source[0]?.line ?? 1);
  }

  get atEnd(): boolean {
    return this.at >= this.text.length;
  }

  override fail(problem: string, at = this.at): never {
    let from = 0;
    for (const { text, line } of this.source) {
      if (at <= from + text.length) return new Cursor(text, line).fail(problem, at - from);
      from += text.length + 1;
    }
    return super.fail(problem, 0);
  }
}

/** Mermaid turns the double quotes of HTML attributes into single ones, so that they end no text. */
function singleQuoted(text: string): string {
  const parts: string[] = [];
  let done = 0;
  for (const open = /<\w/g; ;) {
    const found = open.exec(text);
    const end = found ? text.indexOf('>', found.index) : -1;
    if (!found || end < 0) break;
    parts.push(
      text.slice(done, found.index),
      text.slice(found.index, end).replace(/="([^"]*)"/g, "='$1'"),
    );
    done = end;
    open.lastIndex = end;
  }
  return parts.join('') + text.slice(done);
}

/** A text as it is written, without its quotes. */
export interface RawText {
  readonly raw: string;
  /** It is in ``"`…`"``. */
  readonly markdown?: boolean;
}

/** The text in quotes at the cursor, or else what `plain` matches. It is never empty. */
export function readText(cursor: TextCursor, plain: RegExp): RawText {
  const start = cursor.at;
  if (!cursor.take('"')) {
    const raw = cursor.match(plain)?.[0] ?? '';
    if (!raw) cursor.fail('A text is expected here', start);
    return { raw };
  }
  const markdown = cursor.take('`');
  const from = cursor.at;
  const end = cursor.text.indexOf('"', from);
  if (end < 0) cursor.fail('The closing quote is missing', start);
  if (end === from) cursor.fail('A text is expected here', from);
  const raw = cursor.text.slice(from, end);
  cursor.at = end + 1;
  if (!markdown) return { raw };
  const close = raw.indexOf('`');
  if (close < 1 || close !== raw.length - 1) {
    cursor.fail('The closing `" is expected', close < 0 ? end : from + close);
  }
  return { raw: raw.slice(0, -1), markdown };
}

/** The icons of Font Awesome in a text, `fa:fa-car`. */
const ICONS = /fa[bklrs]?:fa-[\w-]+/g;

/** The text as it is shown, and what was left out of it. */
export function shownText({ raw, markdown = false }: RawText): {
  readonly text: string;
  readonly icons: boolean;
  readonly emphasis: boolean;
} {
  const plain = markdown ? withoutEmphasis(raw) : raw.replace(/\\n/g, '\n');
  const bare = plain.replace(ICONS, '');
  const text = clean(
    bare
      .replace(/<br\s?\/?>/gi, '\n')
      .split('\n')
      .map((line) => line.trim())
      .join('\n'),
  );
  return { text, icons: bare !== plain, emphasis: markdown && plain !== raw };
}
