// Elements that lie in others, in whatever diagram has them.

/** What can lie in another element. */
export interface Nestable {
  readonly id: string;
  /** The id of the element this one lies in. */
  readonly parent?: string;
}

/** Which elements lie in which. */
export interface Nesting<T extends Nestable = Nestable> {
  /**
   * The element an element lies in. None for a `parent` that does not exist or cannot hold
   * others, and for the elements of a circle, which such a diagram may have and still be opened.
   */
  readonly parentOf: ReadonlyMap<string, string>;
  /** The elements right inside each element that holds some, in the order of the diagram. */
  readonly childrenOf: ReadonlyMap<string, readonly T[]>;
  /** The elements that lie in no other. */
  readonly roots: readonly T[];
}

export function nestingOf<T extends Nestable>(
  elements: readonly T[],
  canHold: (element: T) => boolean = () => true,
): Nesting<T> {
  const byId = new Map(elements.map((element) => [element.id, element]));
  const parentOf = new Map<string, string>();
  const holds = (id: string) => byId.has(id) && canHold(byId.get(id)!);
  for (const { id, parent } of elements) {
    const seen = new Set<string>();
    let at = parent;
    while (at !== undefined && at !== id && holds(at) && !seen.has(at)) {
      seen.add(at);
      at = byId.get(at)!.parent;
    }
    if (parent !== undefined && holds(parent) && at !== id) parentOf.set(id, parent);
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

/** The elements an element lies in, the nearest first. */
export function ancestorsOf({ parentOf }: Nesting, id: string): string[] {
  const ancestors: string[] = [];
  for (let at = parentOf.get(id); at !== undefined; at = parentOf.get(at)) ancestors.push(at);
  return ancestors;
}
