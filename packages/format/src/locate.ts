// Copied and adapted from Ariadne (https://github.com/GravionLabs/ariadne):
// packages/core/src/source-location.ts at commit 58d8016414153d1d95d87b334252690f5e75b6d6.

import { isAlias, isMap, isNode, isScalar, isSeq } from 'yaml';
import type { DocumentPath, SourceRange } from './errors';
import { parseYaml, rangeOf } from './read';

/**
 * Where in a text the value at `path` is. A value that is missing, a required key for one, is
 * placed at the closest enclosing value that exists; an alias on the way, at the alias. `null` for
 * a text that cannot be read (its error carries the position) or has no content.
 */
export function locatePath(text: string, path: DocumentPath): SourceRange | null {
  let parsed: ReturnType<typeof parseYaml>;
  try {
    parsed = parseYaml(text);
  } catch {
    return null;
  }
  let node: unknown = parsed.document.contents;
  let range = isNode(node) ? node.range : undefined;
  for (const step of path) {
    if (isAlias(node)) break;
    if (isMap(node)) {
      node = node.items.find(
        ({ key }) => isScalar(key) && String(key.value) === String(step),
      )?.value;
    } else if (isSeq(node) && typeof step === 'number') {
      node = node.items[step];
    } else {
      break;
    }
    if (!isNode(node) || !node.range) break;
    range = node.range;
  }
  return range ? rangeOf(parsed.lines, range[0], range[1]) : null;
}

/**
 * The path of the innermost value at a place in a text, line and column 1-based; the way back of
 * {@link locatePath}. A key, and what comes before an entry on its line, belongs to the entry. The
 * empty path when the place is in no entry; `null` for a text that cannot be read.
 */
export function pathAt(text: string, line: number, column: number): DocumentPath | null {
  let parsed: ReturnType<typeof parseYaml>;
  try {
    parsed = parseYaml(text);
  } catch {
    return null;
  }
  const start = parsed.lines.lineStarts[line - 1];
  if (start === undefined) return [];
  const offset = start + column - 1;
  const path: (string | number)[] = [];
  let node: unknown = parsed.document.contents;
  while (isMap(node) || isSeq(node)) {
    const entries: { step: string | number; first: unknown; last: unknown }[] = isMap(node)
      ? node.items.map(({ key, value }) => ({
          step: isScalar(key) ? String(key.value) : '',
          first: key,
          last: value ?? key,
        }))
      : node.items.map((item, index) => ({ step: index, first: item, last: item }));
    let entry: (typeof entries)[number] | undefined;
    for (const candidate of entries) {
      const { first } = candidate;
      if (!isNode(first) || !first.range || entryStart(text, first.range[0]) > offset) break;
      entry = candidate;
    }
    if (!entry || !isNode(entry.last) || !entry.last.range || offset > entry.last.range[1]) break;
    path.push(entry.step);
    node = entry.last;
  }
  return path;
}

/** The start of an entry with its indentation and the dash of a list. */
function entryStart(text: string, start: number): number {
  let at = start;
  while (at > 0 && ' \t-'.includes(text[at - 1]!)) at--;
  return at;
}
