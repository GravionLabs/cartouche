// Which elements lie in which boundary. Much like packages/uml/src/nested/nesting.ts, which this
// package may not import (ADR 0001).

import type { C4Element } from './model';

export interface C4Nesting {
  /**
   * The boundary an element lies in. None for a `parent` that does not exist or is no boundary, and
   * for the elements of a circle, which such a diagram may have and still be opened.
   */
  readonly parentOf: ReadonlyMap<string, string>;
  /** The elements right inside each boundary that holds some, in the order of the diagram. */
  readonly childrenOf: ReadonlyMap<string, readonly C4Element[]>;
  /** The elements that lie in no other. */
  readonly roots: readonly C4Element[];
}

export function nestingOf(elements: readonly C4Element[]): C4Nesting {
  const byId = new Map(elements.map((element) => [element.id, element]));
  const parentOf = new Map<string, string>();
  const childrenOf = new Map<string, C4Element[]>();
  const roots: C4Element[] = [];
  for (const element of elements) {
    const { id, parent } = element;
    const seen = new Set<string>();
    let at = parent;
    while (at !== undefined && at !== id && byId.get(at)?.type === 'boundary' && !seen.has(at)) {
      seen.add(at);
      at = byId.get(at)!.parent;
    }
    if (parent !== undefined && byId.get(parent)?.type === 'boundary' && at !== id) {
      parentOf.set(id, parent);
      if (childrenOf.has(parent)) childrenOf.get(parent)!.push(element);
      else childrenOf.set(parent, [element]);
    } else roots.push(element);
  }
  return { parentOf, childrenOf, roots };
}

/** Whether the element lies in the other one, directly or further in. */
export function liesIn({ parentOf }: C4Nesting, id: string, other: string): boolean {
  for (let at = parentOf.get(id); at !== undefined; at = parentOf.get(at)) {
    if (at === other) return true;
  }
  return false;
}
