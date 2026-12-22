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
