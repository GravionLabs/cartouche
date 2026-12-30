// What PlantUML text of every kind of diagram shares: the escaping of names and texts, the frame and
// the comments.

import type { Annotation } from '@gravionlabs/cartouche-format';
import { annotationRemark, type NameOf } from './annotations/remark';

/** Read by PlantUML as markup, as the start of a command or of the preprocessor, or as a quote. */
const ALWAYS = '<>"\'\\~[]{}%$@#&|«»';
/** Two in a row are markup: bold, italics, underline, strike and a rule. */
const DOUBLED = '*/_-=';
/** At the start of a text these begin a list, a heading, a visibility, a spot or a command. */
const AT_START = '*/_-=+!:;(';

/**
 * A name or text on one line that PlantUML shows as it is, within quotes, after a colon or after a
 * keyword. A character that could be read as syntax is written as `<U+XXXX>`. Line breaks and other
 * white space become a space, control and private-use characters, which PlantUML uses for its own,
 * too. A text of nothing is a space that does not break.
 */
export function text(value: string): string {
  const line = value.replace(/[\s\p{Cc}\p{Co}]+/gu, ' ').trim();
  if (!line) return code('\u00a0');
  return line.replace(/[^\p{L}\p{N} ]/gu, (c: string, i: number) => {
    const special =
      ALWAYS.includes(c) ||
      (DOUBLED.includes(c) && (line[i - 1] === c || line[i + 1] === c)) ||
      (i === 0 && (AT_START.includes(c) || (c === '.' && line[1] === '.')));
    return special ? code(c) : c;
  });
}

/**
 * A comment line. PlantUML shows none of it, so the value is written as it is, on one line, with two
 * exceptions: PlantUML reads `@start…` as the start of a diagram also in a comment, so a space
 * follows its `@`; and a backslash at the end would join the next line to the comment, so a dot
 * follows it.
 */
export function comment(value: string): string {
  const line = value
    .replace(/[\s\p{Cc}]+/gu, ' ')
    .trim()
    .replace(/@(?=start)/gi, '@ ');
  return `' ${line}${line.endsWith('\\') ? ' .' : ''}`;
}

/** The notes and frames as comment lines, which PlantUML does not show. */
export function plantUmlAnnotations(
  annotations: readonly Annotation[] = [],
  nameOf: NameOf,
): string[] {
  return annotations.map((annotation) =>
    comment(annotationRemark(annotation, nameOf, (value) => value)),
  );
}

/**
 * A stereotype between `<<` and `>>`. PlantUML skips one that starts with `<<<`, as one with a code at
 * its start would, and shows nothing. A space before the code prevents that.
 */
export function stereotype(value: string): string {
  const written = text(value);
  return `<<${written.startsWith('<') ? ' ' : ''}${written}>>`;
}

/**
 * The text of a diagram: the title, which is its name, and the lines between the two marks. `type`
 * is what follows `@start` and `@end` in them.
 */
export function frame(name: string, body: readonly string[], type = 'uml'): string {
  return `${[`@start${type}`, `title ${title(name)}`, ...body, `@end${type}`].join('\n')}\n`;
}

/**
 * PlantUML refuses a title without a letter, a digit, `_` or `.`, such as `€` or `?`. A space that
 * does not break, written as a code, has them and is not seen. Only ASCII ones are looked for: which
 * other signs are letters depends on the version of Unicode that the Java of PlantUML knows.
 */
function title(name: string): string {
  const written = text(name);
  return /[A-Za-z0-9_.]/.test(written) ? written : `${written}${code('\u00a0')}`;
}

/** The character as `<U+XXXX>`, which PlantUML shows and never reads as syntax. */
export function code(c: string): string {
  return `<U+${c.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')}>`;
}
