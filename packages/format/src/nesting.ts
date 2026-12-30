// Elements that lie in others, in whatever diagram has them.

import type { Point } from './point';

/** What can lie in another element. */
export interface Nestable {
  readonly id: string;
  /** The id of the element this one lies in. */
  readonly parent?: string;
}

/** What can lie in another element and have a place of its own. */
export interface Placeable extends Nestable {
  /** Of the whole diagram, not relative to the parent. That of one that others lie in is ignored. */
  readonly position?: Point;
}

/** Which elements lie in which. */
export interface Nesting<T extends Nestable = Nestable> {
  /**
   * The element an element lies in. None for a `parent` that does not exist, and for the elements
   * of a circle, which such a diagram may have and still be opened.
   */
  readonly parentOf: ReadonlyMap<string, string>;
  /** The elements right inside each element that holds some, in the order of the diagram. */
  readonly childrenOf: ReadonlyMap<string, readonly T[]>;
  /** The elements that lie in no other. */
  readonly roots: readonly T[];
}

export function nestingOf<T extends Nestable>(elements: readonly T[]): Nesting<T> {
  const byId = new Map(elements.map((element) => [element.id, element]));
  const parentOf = new Map<string, string>();
  for (const { id, parent } of elements) {
    const seen = new Set<string>();
    let at = parent;
    while (at !== undefined && at !== id && byId.has(at) && !seen.has(at)) {
      seen.add(at);
      at = byId.get(at)!.parent;
    }
    if (parent !== undefined && byId.has(parent) && at !== id) parentOf.set(id, parent);
  }

  const childrenOf = new Map<string, T[]>();
  const roots: T[] = [];
  for (const element of elements) {
    const parent = parentOf.get(element.id);
    if (parent === undefined) roots.push(element);
    else if (childrenOf.has(parent)) childrenOf.get(parent)!.push(element);
    else childrenOf.set(parent, [element]);
  }
  return { parentOf, childrenOf, roots };
}

/**
 * The elements for a kind in which only some hold others: a `parent` that names one that does not is
 * left out, as if it named nothing.
 */
export function onlyInHolders<T extends Nestable>(
  elements: readonly T[],
  holds: (element: T) => boolean,
): T[] {
  const holders = new Set(elements.filter(holds).map(({ id }) => id));
  return elements.map((element) => {
    const { parent, ...outside } = element;
    // Only the optional `parent` is missing.
    return parent === undefined || holders.has(parent) ? element : (outside as T);
  });
}

/** The elements an element lies in, the nearest first. */
export function ancestorsOf({ parentOf }: Nesting, id: string): string[] {
  const ancestors: string[] = [];
  for (let at = parentOf.get(id); at !== undefined; at = parentOf.get(at)) ancestors.push(at);
  return ancestors;
}

/**
 * Each circle of parents, by its element that comes first in the diagram, as the names along it from
 * that element back to it.
 */
export function parentCyclesOf(
  list: readonly (Nestable & { readonly name: string })[],
): ReadonlyMap<string, readonly string[]> {
  const elements = new Map(list.map((e) => [e.id, e]));
  const result = new Map<string, string[]>();
  const done = new Set<string>();
  const order = new Map(list.map((e, i) => [e.id, i]));
  for (const start of list) {
    const way = new Set<(typeof list)[number]>();
    let at: (typeof list)[number] | undefined = start;
    while (at && !done.has(at.id) && !way.has(at)) {
      way.add(at);
      at = at.parent === undefined ? undefined : elements.get(at.parent);
    }
    if (at && way.has(at)) {
      const circle = [...way].slice([...way].indexOf(at));
      const first = circle.reduce((a, b) => (order.get(b.id)! < order.get(a.id)! ? b : a));
      const from = circle.indexOf(first);
      const turned = [...circle.slice(from), ...circle.slice(0, from), first];
      result.set(
        first.id,
        turned.map((e) => e.name),
      );
    }
    for (const e of way) done.add(e.id);
  }
  return result;
}
