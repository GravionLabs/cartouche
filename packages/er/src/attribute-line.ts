// A new attribute typed as one line, such as `id: uuid key` or `email: text unique optional`: the
// name, after a ":" the type, then the flags.

import type { Attribute } from './model';

export type AttributeLine =
  | { readonly attribute: Attribute }
  /** Why the line cannot be read. */
  | { readonly error: string };

const FLAGS = ['key', 'foreign', 'unique', 'optional'] as const;
type Flag = (typeof FLAGS)[number];

const isFlag = (word: string): word is Flag => (FLAGS as readonly string[]).includes(word);
const FLAG_LIST = 'key, foreign, unique or optional';

/**
 * An attribute from its line. The type is one word, so that a mistyped flag is not read as a part of
 * it; spaces within brackets belong to it, as in `decimal(10, 2)`.
 */
export function parseAttributeLine(line: string): AttributeLine {
  const colon = line.indexOf(':');
  let name: string;
  let type = '';
  let flags: string[];
  if (colon < 0) {
    [name = '', ...flags] = line.trim().split(/\s+/);
  } else {
    name = line.slice(0, colon).trim();
    const words = typeAndFlags(line.slice(colon + 1));
    if (!words) return { error: 'A bracket of the type is not closed.' };
    [type = '', ...flags] = words;
    if (!type || isFlag(type)) return { error: 'The type after ":" is missing.' };
  }
  if (!name) return { error: 'The name is missing.' };
  if (/\s/.test(name)) return { error: 'A name has no spaces.' };

  const set: Partial<Record<Flag, boolean>> = {};
  for (const word of flags) {
    if (!isFlag(word)) {
      const hint =
        colon < 0
          ? 'Is the ":" before the type missing?'
          : 'A type with spaces goes into the type field of the added attribute.';
      return { error: `"${word}" is not ${FLAG_LIST}. ${hint}` };
    }
    set[word] = true;
  }
  return { attribute: { name, type, ...set } };
}

/** The words of the text, but for those in brackets; none when a bracket is not closed. */
function typeAndFlags(text: string): string[] | undefined {
  const words: string[] = [];
  let word = '';
  let depth = 0;
  for (const char of text) {
    if ('([<'.includes(char)) {
      // `numeric (10, 2)` is one type.
      if (depth === 0 && !word && words.length === 1) word = `${words.pop()!} `;
      depth++;
    } else if (')]>'.includes(char) && depth > 0) depth--;
    if (depth === 0 && /\s/.test(char)) {
      if (word) words.push(word);
      word = '';
    } else word += char;
  }
  if (depth > 0) return undefined;
  if (word) words.push(word);
  return words;
}
