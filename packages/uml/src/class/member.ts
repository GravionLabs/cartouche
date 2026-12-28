// A member of a class as one line, as a card shows it: `+name: Type` or `+pay(amount: Money): void`.

import { type Attribute, type Method, VISIBILITIES, type Visibility } from './model';

export type MemberLine =
  | { readonly attribute: Attribute }
  | { readonly method: Method }
  /** Why the line cannot be read. */
  | { readonly error: string };

/**
 * `static` or `abstract` before the name. Followed by `:`, `(` or nothing, the word is the name.
 */
const MODIFIER = /^(static|abstract)\s+(?=[^\s:(])/;

/**
 * A member from its line; without a visibility it is public. `static` and `abstract` stand after the
 * visibility, in any order.
 */
export function parseMemberLine(line: string): MemberLine {
  let rest = line.trim();
  let visibility: Visibility = '+';
  const first = VISIBILITIES.find((sign) => rest.startsWith(sign));
  if (first) {
    visibility = first;
    rest = rest.slice(1).trim();
  }
  const words: { static?: true; abstract?: true } = {};
  for (let found = MODIFIER.exec(rest); found; found = MODIFIER.exec(rest)) {
    const word = found[1] as 'static' | 'abstract';
    if (words[word]) break;
    words[word] = true;
    rest = rest.slice(found[0].length);
  }
  const colon = rest.indexOf(':');
  const open = rest.indexOf('(');
  // A `(` after the colon belongs to the type of an attribute, e.g. `() => void`.
  if (open >= 0 && (colon < 0 || open < colon)) {
    const close = closing(rest, open);
    if (close === undefined) return { error: 'The ")" of the parameters is missing.' };
    const name = rest.slice(0, open).trim();
    const problem = nameProblem(name);
    if (problem) return { error: problem };
    const after = rest.slice(close + 1).trim();
    if (after && !after.startsWith(':')) {
      return { error: 'Only ": Type" may follow the parameters.' };
    }
    const returns = after.slice(1).trim();
    if (after && !returns) return { error: 'The return type after ":" is missing.' };
    const params = rest.slice(open + 1, close).trim();
    return { method: { visibility, ...words, name, params, returns } };
  }
  const name = (colon < 0 ? rest : rest.slice(0, colon)).trim();
  const problem = nameProblem(name);
  if (problem) return { error: problem };
  const type = colon < 0 ? '' : rest.slice(colon + 1).trim();
  if (colon >= 0 && !type) return { error: 'The type after ":" is missing.' };
  if (words.abstract) return { error: 'An attribute cannot be abstract, only a method can.' };
  return { attribute: { visibility, ...words, name, type } };
}

export function formatAttribute(attribute: Attribute): string {
  const { visibility, name, type } = attribute;
  return `${visibility}${attribute.static ? 'static ' : ''}${name}${type ? `: ${type}` : ''}`;
}

export function formatMethod(method: Method): string {
  const { visibility, name, params, returns } = method;
  const words = `${method.static ? 'static ' : ''}${method.abstract ? 'abstract ' : ''}`;
  return `${visibility}${words}${name}(${params})${returns ? `: ${returns}` : ''}`;
}

/** Where the `(` at `open` is closed. */
function closing(text: string, open: number): number | undefined {
  let depth = 0;
  for (let at = open; at < text.length; at++) {
    if (text[at] === '(') depth++;
    else if (text[at] === ')' && --depth === 0) return at;
  }
  return undefined;
}

/**
 * The name without what stands from its first `<` to its last `>`, unless that holds a line break:
 * type parameters may hold spaces, `map<K, V>`. Searched by position, so that the time grows linearly
 * with the name; a pattern would start again at each `<`.
 */
function withoutTypeParameters(name: string): string {
  const open = name.indexOf('<');
  const close = name.lastIndexOf('>');
  if (open < 0 || close < open || /[\n\r\u2028\u2029]/.test(name.slice(open, close))) return name;
  return name.slice(0, open) + name.slice(close + 1);
}

function nameProblem(name: string): string | undefined {
  if (!name) return 'The name is missing.';
  const bare = withoutTypeParameters(name);
  if (/\s/.test(bare)) return 'A name has no spaces; is a ":" or "(" missing?';
  if (bare.includes(')')) return 'The "(" of the parameters is missing.';
  return undefined;
}
