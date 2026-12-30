// What the readers of PlantUML of every kind of diagram share: the lines of a text without their
// comments, the frame between `@start…` and `@end…`, the title and PlantUML's character codes. It
// reads foreign text: every step goes forward, so that the time grows linearly with the input.

import { Cursor } from './mermaid-source';

export interface PlantUmlDiagram {
  /** What follows `@start`: `uml`, `mindmap`, …. */
  readonly type: string;
  /** The line with `@start…`. */
  readonly start: Cursor;
  /** The lines between the two marks, without comments; empty ones included. */
  readonly body: readonly Cursor[];
  /** The line with `@end…`. */
  readonly end: Cursor;
}

const START = /@start([a-z]*)/y;

/**
 * The one diagram of a text. Only comments and empty lines may stand around it.
 *
 * @throws DiagramFormatError with a position
 */
export function plantUmlDiagram(text: string): PlantUmlDiagram {
  const lines = withoutComments(text.replace(/^\ufeff/, '').split(/\r\n|\r|\n/));
  let at = 0;
  const next = (): Cursor | undefined => {
    const line = lines[at];
    return line === undefined ? undefined : new Cursor(line, ++at);
  };
  let start = next();
  while (start?.done()) start = next();
  const type = start?.match(START)?.[1];
  if (!start || type === undefined) {
    const where = start ?? new Cursor(lines.at(-1) ?? '', lines.length);
    return where.fail('A PlantUML text starts with "@startuml"');
  }
  const body: Cursor[] = [];
  for (let cursor = next(); cursor; cursor = next()) {
    if (cursor.text.startsWith('@start', cursor.at)) {
      cursor.fail('The file has more than one diagram; a file with exactly one is read');
    }
    if (!cursor.take(`@end${type}`)) {
      body.push(cursor);
      continue;
    }
    if (!cursor.done()) cursor.fail('Unexpected text');
    for (let after = next(); after; after = next()) {
      if (after.done()) continue;
      after.fail(
        after.text.startsWith('@start', after.at)
          ? 'The file has more than one diagram; a file with exactly one is read'
          : `Nothing is expected after "@end${type}"`,
      );
    }
    return { type, start, body, end: cursor };
  }
  const last = lines.at(-1) ?? '';
  return new Cursor(last, lines.length).fail(`The "@end${type}" is missing`, last.length);
}

/**
 * The lines with spaces in place of their comments, so that columns stay: a line that starts with
 * `'`, and what stands between `/'` and `'/`, on as many lines as it takes. Within quotes `/'` is
 * text.
 */
function withoutComments(lines: readonly string[]): string[] {
  let open: { line: number; at: number } | undefined;
  const result = lines.map((text, line) => {
    if (!open && /^\s*'/.test(text)) return '';
    if (!open && !text.includes("/'")) return text;
    const parts: string[] = [];
    let from = 0;
    let at = 0;
    let quoted = false;
    while (at < text.length) {
      if (open) {
        const close = text.indexOf("'/", at);
        at = close < 0 ? text.length : close + 2;
        parts.push(' '.repeat(at - from));
        from = at;
        if (close >= 0) open = undefined;
      } else if (!quoted && text.startsWith("/'", at)) {
        parts.push(text.slice(from, at));
        open = { line, at };
        from = at;
        at += 2;
      } else {
        if (text[at] === '"') quoted = !quoted;
        at++;
      }
    }
    parts.push(open ? ' '.repeat(text.length - from) : text.slice(from));
    return parts.join('');
  });
  if (open) new Cursor(lines[open.line]!, open.line + 1).fail('The "\'/" is missing', open.at);
  return result;
}

/**
 * `<U+XXXX>` back into its character, without the space around the text. A text is decoded only after
 * its syntax is read: a code is never syntax.
 */
export function decodePlantUml(raw: string): string {
  return raw.trim().replace(/<U\+([0-9A-Fa-f]{4,6})>/g, (all, hex: string) => {
    const point = Number.parseInt(hex, 16);
    return point <= 0x10ffff ? String.fromCodePoint(point) : all;
  });
}

/** The name in what follows `title`. */
export function plantUmlTitle(raw: string): string {
  // The writer of a title without a letter or digit adds a code, so that PlantUML takes it.
  const added = '<U+00A0>';
  const value = raw.trim();
  const rest = value.slice(0, -added.length);
  return decodePlantUml(
    value.endsWith(added) && rest !== '' && !/[A-Za-z0-9_.]/.test(rest) ? rest : value,
  );
}
