import { Parser } from 'yaml';

/** Whether a YAML text, valid or not, holds a comment; a `#` inside a value is none. */
export function hasYamlComments(text: string): boolean {
  // Every token of the syntax tree, without recursion: a text can nest deeper than the stack.
  const open: unknown[] = [...new Parser().parse(text)];
  while (open.length > 0) {
    const value = open.pop();
    if (typeof value !== 'object' || value === null) continue;
    if ((value as { type?: unknown }).type === 'comment') return true;
    for (const child of Object.values(value)) open.push(child);
  }
  return false;
}
